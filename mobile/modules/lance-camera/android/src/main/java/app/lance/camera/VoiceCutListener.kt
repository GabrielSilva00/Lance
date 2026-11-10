package app.lance.camera

import android.content.Context
import android.content.Intent
import android.media.AudioFormat
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.ParcelFileDescriptor
import android.os.SystemClock
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import java.io.OutputStream
import java.text.Normalizer
import java.util.concurrent.ArrayBlockingQueue
import java.util.concurrent.TimeUnit

/**
 * Comandos de voz "Corta!" (salva o lance) e "Replay" (mostra o lance de novo).
 *
 * O microfone já está gravando o jogo, e o Android não deixa dois apps
 * ouvirem ao mesmo tempo. Por isso o áudio da própria gravação é repassado
 * ao reconhecedor de fala do Android (Android 13+: EXTRA_AUDIO_SOURCE), em
 * PCM mono 16 kHz. Nada sai do celular quando há reconhecimento offline.
 */
internal class VoiceCutListener(
  private val context: Context,
  private val onCut: (String) -> Unit,
  private val onReplay: (String) -> Unit,
  private val onState: (String, String?) -> Unit,
) {
  private val main = Handler(Looper.getMainLooper())
  private var recognizer: SpeechRecognizer? = null
  private var output: OutputStream? = null
  private val queue = ArrayBlockingQueue<ByteArray>(64)
  private var writer: Thread? = null
  @Volatile private var running = false
  private var lastFire = 0L
  private var useOnDevice = true
  private var failures = 0

  // reamostragem para 16 kHz mono
  private var pos = 0.0

  fun start() {
    if (Build.VERSION.SDK_INT < 33) {
      onState("unavailable", "O comando de voz precisa de Android 13 ou mais novo.")
      return
    }
    if (!SpeechRecognizer.isRecognitionAvailable(context)) {
      onState("unavailable", "Este celular não tem reconhecimento de voz (instale o app Google).")
      return
    }
    running = true
    useOnDevice = SpeechRecognizer.isOnDeviceRecognitionAvailable(context)
    main.post { begin() }
  }

  fun stop() {
    running = false
    main.post {
      endSession()
      onState("off", null)
    }
  }

  /** Recebe o PCM 16 bits da gravação (chamado pela thread do microfone). */
  fun feed(pcm: ByteArray, sampleRate: Int, stereo: Boolean) {
    if (!running || output == null) return
    val inFrames = pcm.size / (if (stereo) 4 else 2)
    if (inFrames == 0 || sampleRate <= 0) return
    val step = sampleRate / 16000.0
    val outCount = ((inFrames - pos) / step).toInt().coerceAtLeast(0)
    val out = ByteArray(outCount * 2)
    var i = 0
    while (i < outCount) {
      val f = (pos + i * step).toInt().coerceAtMost(inFrames - 1)
      val s = if (stereo) {
        val l = sample(pcm, f * 4)
        val r = sample(pcm, f * 4 + 2)
        (l + r) / 2
      } else {
        sample(pcm, f * 2)
      }
      out[i * 2] = (s and 0xff).toByte()
      out[i * 2 + 1] = ((s shr 8) and 0xff).toByte()
      i++
    }
    pos = (pos + outCount * step) - inFrames
    if (pos < 0) pos = 0.0
    queue.offer(out) // se encher, descarta (melhor perder fala do que travar a gravação)
  }

  private fun sample(b: ByteArray, i: Int): Int = (b[i].toInt() and 0xff) or (b[i + 1].toInt() shl 8)

  private fun begin() {
    if (!running || Build.VERSION.SDK_INT < 33) return
    endSession()
    val pipe = ParcelFileDescriptor.createPipe()
    output = ParcelFileDescriptor.AutoCloseOutputStream(pipe[1])
    queue.clear()
    pos = 0.0
    val out = output!!
    writer = Thread({
      try {
        while (running && output === out) {
          val chunk = queue.poll(500, TimeUnit.MILLISECONDS) ?: continue
          out.write(chunk)
        }
      } catch (_: Exception) {
        // o reconhecedor fechou o pipe; begin() abre outro
      }
    }, "lance-voz").also { it.start() }

    val r = if (useOnDevice) SpeechRecognizer.createOnDeviceSpeechRecognizer(context) else SpeechRecognizer.createSpeechRecognizer(context)
    recognizer = r
    r.setRecognitionListener(listener)
    val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
      putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
      putExtra(RecognizerIntent.EXTRA_LANGUAGE, "pt-BR")
      putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
      putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true)
      putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE, pipe[0])
      putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_CHANNEL_COUNT, 1)
      putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_ENCODING, AudioFormat.ENCODING_PCM_16BIT)
      putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_SAMPLING_RATE, 16000)
      // sessão contínua: segue ouvindo enquanto o áudio chegar
      putExtra(RecognizerIntent.EXTRA_SEGMENTED_SESSION, RecognizerIntent.EXTRA_AUDIO_SOURCE)
    }
    r.startListening(intent)
  }

  private fun endSession() {
    val o = output
    output = null
    try {
      o?.close()
    } catch (_: Exception) {}
    writer = null
    recognizer?.let {
      try {
        it.cancel()
        it.destroy()
      } catch (_: Exception) {}
    }
    recognizer = null
  }

  private fun restart(delayMs: Long) {
    if (!running) return
    main.postDelayed({ begin() }, delayMs)
  }

  private fun check(results: Bundle?) {
    val texts = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION) ?: return
    val replay = texts.firstOrNull { isReplayCommand(it) }
    val hit = replay ?: texts.firstOrNull { isCutCommand(it) } ?: return
    val now = SystemClock.elapsedRealtime()
    if (now - lastFire < 2500) return // a mesma fala chega em parcial e final
    lastFire = now
    if (replay != null) onReplay(hit) else onCut(hit)
  }

  private val listener = object : RecognitionListener {
    override fun onReadyForSpeech(params: Bundle?) {
      failures = 0
      onState("listening", null)
    }
    override fun onBeginningOfSpeech() {}
    override fun onRmsChanged(rmsdB: Float) {}
    override fun onBufferReceived(buffer: ByteArray?) {}
    override fun onEndOfSpeech() {}
    override fun onPartialResults(partialResults: Bundle?) = check(partialResults)
    override fun onResults(results: Bundle?) {
      check(results)
      restart(200)
    }
    override fun onSegmentResults(segmentResults: Bundle) = check(segmentResults)
    override fun onEndOfSegmentedSession() = restart(200)
    override fun onEvent(eventType: Int, params: Bundle?) {}
    override fun onError(error: Int) {
      if (!running) return
      when (error) {
        SpeechRecognizer.ERROR_LANGUAGE_NOT_SUPPORTED, SpeechRecognizer.ERROR_LANGUAGE_UNAVAILABLE -> {
          if (useOnDevice) {
            useOnDevice = false // sem português offline: usa o reconhecedor do Google
            restart(300)
          } else {
            running = false
            endSession()
            onState("unavailable", "Português não disponível no reconhecimento de voz deste celular.")
          }
        }
        SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS -> {
          running = false
          endSession()
          onState("unavailable", "Permita o microfone para usar o comando de voz.")
        }
        else -> {
          failures++
          if (failures >= 8) {
            running = false
            endSession()
            onState("unavailable", "O reconhecimento de voz parou de responder.")
          } else {
            restart(if (error == SpeechRecognizer.ERROR_NO_MATCH || error == SpeechRecognizer.ERROR_SPEECH_TIMEOUT) 100 else 1500)
          }
        }
      }
    }
  }

  companion object {
    private val WORDS = Regex("\\b(corta|cortar|corte|cortou|corte ai|corta ai)\\b")

    /** "Replay" do jeito que o reconhecedor em português costuma escrever. */
    private val REPLAY = Regex("\\b(replay|replays|replei|riplei|ripley|replai|reprise|re play)\\b")

    private fun norm(text: String) = Normalizer.normalize(text.lowercase(), Normalizer.Form.NFD).replace(Regex("\\p{M}"), "")

    /** "Corta!", "corta aí", "cortar", "corte" — sem acento e em minúsculas. */
    fun isCutCommand(text: String): Boolean = WORDS.containsMatchIn(norm(text))

    /** "Replay!", "mostra o replay". */
    fun isReplayCommand(text: String): Boolean = REPLAY.containsMatchIn(norm(text))
  }
}
