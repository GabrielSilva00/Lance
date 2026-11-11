package app.lance.camera

import android.app.Activity
import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.Typeface
import android.media.MediaPlayer
import android.media.PlaybackParams
import android.view.Surface
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.view.SurfaceView
import androidx.core.content.ContextCompat
import com.pedro.common.ConnectChecker
import com.pedro.common.StreamingStatsReport
import com.pedro.encoder.input.audio.CustomAudioEffect
import com.pedro.encoder.input.sources.audio.MicrophoneSource
import com.pedro.encoder.input.sources.video.Camera2Source
import com.pedro.encoder.input.video.CameraHelper
import com.pedro.encoder.input.gl.render.filters.`object`.ImageFilterRender
import com.pedro.encoder.input.gl.render.filters.`object`.SurfaceFilterRender
import com.pedro.encoder.utils.gl.TranslateTo
import com.pedro.library.generic.GenericStream
import com.pedro.library.util.QueueAwareBitrateAdapter
import java.io.File
import java.util.concurrent.atomic.AtomicInteger

internal data class SessionOptions(
  val height: Int,
  val segmentMs: Long,
  val directory: File,
  /** "portrait" (em pé) ou "landscape" (deitado), escolhido por quem grava. */
  val portrait: Boolean,
) {
  companion object {
    fun from(m: Map<String, Any?>): SessionOptions {
      val dir = m["directoryUri"] as? String ?: throw IllegalArgumentException("directoryUri obrigatório")
      return SessionOptions(
        height = (m["height"] as? Number)?.toInt() ?: 720,
        segmentMs = ((m["segmentMs"] as? Number)?.toLong() ?: 4000L).coerceIn(1000L, 30_000L),
        directory = fileFromUri(dir),
        portrait = m["orientation"] == "portrait",
      )
    }
  }
}

/**
 * Câmera traseira + microfone com o RootEncoder (GenericStream): preview na
 * tela, placar desenhado no vídeo (filtro de imagem), gravação contínua em
 * pedaços (SegmentingRecordController) e, quando pedido, live RTMP/RTMPS
 * para YouTube, Instagram, Facebook ou qualquer servidor — com o mesmo
 * codificador, então gravar, cortar e transmitir acontecem juntos.
 *
 * Por que RootEncoder: ele já resolve câmera, filtros, codificador, gravação
 * e RTMP/RTMPS com reconexão; o CameraX não transmite.
 */
internal class CaptureSession(
  private val context: Context,
  @Suppress("unused") private val activity: Activity,
  private val options: SessionOptions,
  private val emit: (String, Map<String, Any?>) -> Unit,
) : ConnectChecker {
  private val main = Handler(Looper.getMainLooper())
  private val stream = GenericStream(context, this).apply {
    getGlInterface().autoHandleOrientation = true
  }
  private val overlayFilter = ImageFilterRender()
  /** Tela de pausa: fica embaixo do placar; transparente fora da pausa. */
  private val pauseFilter = ImageFilterRender()
  private var pauseBitmap: Bitmap? = null
  @Volatile private var paused = false
  /** Ordem dos pedidos de pausa: só o último vale (um pedido lento não desfaz um mais novo). */
  private val pauseSeq = AtomicInteger(0)
  @Volatile private var pauseAudio: PauseAudio? = null
  /** Na pausa: "mic" deixa o som ambiente; senão silêncio ou a música. */
  @Volatile private var pauseKeepsMic = false
  /** Microfone bloqueado por quem grava (o "Corta!" por voz continua ouvindo). */
  @Volatile private var micMuted = false

  fun setMicMuted(muted: Boolean) {
    micMuted = muted
  }
  private var overlayBitmap: Bitmap? = null
  private val recorder: SegmentingRecordController
  private var bitrateAdapter: QueueAwareBitrateAdapter? = null
  private var maxLiveBitrate = 2_500_000
  private var stopped = false
  /** prepareVideo/prepareAudio já rodaram: só então o preview pode ligar. */
  private var prepared = false
  private var userStoppedLive = false
  private var thermalListener: Any? = null
  private var preview: SurfaceView? = null
  private var voice: VoiceCutListener? = null

  // Resolução "deitada"; em pé o RootEncoder gira (rotation = 90).
  private val width = if (options.height >= 1080) 1920 else if (options.height >= 720) 1280 else 854
  private val height = if (options.height >= 1080) 1080 else if (options.height >= 720) 720 else 480

  init {
    recorder = SegmentingRecordController(
      directory = options.directory,
      sessionId = System.currentTimeMillis(),
      segmentUs = options.segmentMs * 1000,
      onSegment = { s ->
        emit(
          "onSegment",
          mapOf(
            "uri" to Uri.fromFile(s.file).toString(),
            "startMs" to s.startMs.toDouble(),
            "durationMs" to s.durationMs.toDouble(),
            "bytes" to s.bytes.toDouble(),
          ),
        )
      },
      onFailure = { msg -> emit("onError", mapOf("message" to msg)) },
    )
  }

  fun start(onReady: () -> Unit, onError: (Exception) -> Unit) {
    main.post {
      try {
        options.directory.mkdirs()
        // O RootEncoder exige preview parado antes do prepareVideo.
        if (stream.isOnPreview) stream.stopPreview()
        val rotation = if (options.portrait) 90 else 0
        val ok = stream.prepareVideo(width, height, bitrateFor(height), fps = 30, iFrameInterval = 1, rotation = rotation) &&
          stream.prepareAudio(44100, true, 128_000)
        if (!ok) throw IllegalStateException("Este celular não aceitou a configuração de vídeo/áudio")
        prepared = true
        stream.setRecordController(recorder)
        stream.getGlInterface().addFilter(pauseFilter)
        pauseFilter.setScale(100f, 100f)
        pauseFilter.setPosition(TranslateTo.TOP_LEFT)
        pauseFilter.setImage(Bitmap.createBitmap(16, 16, Bitmap.Config.ARGB_8888))
        stream.getGlInterface().addFilter(overlayFilter)
        installAudioTap()
        overlayFilter.setScale(100f, 100f)
        overlayFilter.setPosition(TranslateTo.TOP_LEFT)
        CameraRegistry.overlay?.let { drawOverlay(it) }
        // "Gravação" contínua: o controlador escolhe os arquivos dos pedaços.
        stream.startRecord(File(options.directory, "sessao").absolutePath) { }
        preview?.let { attachPreviewNow(it) }
        listenThermal()
        if (CameraRegistry.voiceCut) setVoice(true)
        micMuted = CameraRegistry.micMuted
        onReady()
      } catch (e: Exception) {
        onError(e)
      }
    }
  }

  fun attachPreview(view: SurfaceView) {
    main.post {
      preview = view
      // Antes do start() terminar, só guarda a tela; o start() liga o preview.
      if (!stopped && prepared) attachPreviewNow(view)
    }
  }

  fun detachPreview(view: SurfaceView) {
    main.post {
      if (preview === view) {
        if (stream.isOnPreview) stream.stopPreview()
        preview = null
      }
    }
  }

  private fun attachPreviewNow(view: SurfaceView) {
    if (!prepared || stream.isOnPreview || !view.holder.surface.isValid) return
    stream.startPreview(view)
    stream.getGlInterface().setPreviewResolution(view.width, view.height)
  }

  fun previewResized(w: Int, h: Int) {
    main.post { if (stream.isOnPreview) stream.getGlInterface().setPreviewResolution(w, h) }
  }

  /** Atualiza o placar desenhado no vídeo (chamado pelo JS a cada mudança/segundo). */
  fun setOverlay(o: ScoreOverlay?) {
    main.post { if (!stopped) drawOverlay(o) }
  }

  private var lastOverlay: ScoreOverlay? = null

  private fun drawOverlay(o: ScoreOverlay?) {
    lastOverlay = o
    // Bitmap do tamanho do vídeo final (em pé: invertido), transparente fora do placar.
    val w = if (options.portrait) height else width
    val h = if (options.portrait) width else height
    val bmp = overlayBitmap?.takeIf { it.width == w && it.height == h } ?: Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
    overlayBitmap = bmp
    bmp.eraseColor(Color.TRANSPARENT)
    val canvas = Canvas(bmp)
    o?.draw(canvas, w.toFloat(), h.toFloat())
    if (replayPlayer != null) drawReplayBadge(canvas, w.toFloat(), h.toFloat())
    overlayFilter.setImage(bmp)
  }

  fun flushSegment(done: (Map<String, Any?>?) -> Unit) {
    recorder.flush { s ->
      done(
        s?.let {
          mapOf(
            "uri" to Uri.fromFile(it.file).toString(),
            "startMs" to it.startMs.toDouble(),
            "durationMs" to it.durationMs.toDouble(),
            "bytes" to it.bytes.toDouble(),
          )
        },
      )
    }
  }

  /** Troca entre a câmera traseira e a frontal (a gravação e a live continuam). */
  fun switchCamera(done: (String) -> Unit) {
    main.post {
      val cam = stream.videoSource as? Camera2Source
      if (cam == null || stopped) {
        done("back")
        return@post
      }
      try {
        cam.switchCamera()
      } catch (_: Exception) {
        // celular sem câmera frontal: fica na mesma
      }
      done(if (cam.getCameraFacing() == CameraHelper.Facing.FRONT) "front" else "back")
    }
  }

  // ---------- replay ----------

  private var replayFilter: SurfaceFilterRender? = null
  private var replayPlayer: MediaPlayer? = null
  private var replaySurface: Surface? = null

  /**
   * Replay: o vídeo dos últimos segundos toca por cima da câmera (em câmera
   * lenta), com o selo REPLAY e o placar por cima. Vai para a live e para a
   * gravação, como na TV. A câmera e o microfone (narração) continuam ligados.
   */
  fun playReplay(path: String, speed: Float, maxMs: Long, done: (Boolean) -> Unit) {
    main.post {
      if (stopped || paused) {
        done(false)
        return@post
      }
      endReplay(emitEnd = false)
      val player = MediaPlayer()
      try {
        player.setDataSource(path)
        player.setVolume(0f, 0f) // o som é o da narração ao vivo, sem eco
        player.prepare()
      } catch (e: Exception) {
        player.release()
        done(false)
        return@post
      }
      replayPlayer = player
      val filter = SurfaceFilterRender { st ->
        main.post {
          if (replayPlayer !== player) return@post
          try {
            val surface = Surface(st)
            replaySurface = surface
            player.setSurface(surface)
            if (Build.VERSION.SDK_INT >= 23 && speed in 0.2f..0.99f) {
              runCatching { player.playbackParams = PlaybackParams().setSpeed(speed) }
            }
            player.setOnCompletionListener { main.post { if (replayPlayer === player) fadeOutAndEnd(player) } }
            player.start()
            replayFilter?.let { fade(it, 0f, 1f) } // transição curta, como na TV
            // no ar por no máximo maxMs (8 a 15 s), depois volta ao vivo
            if (maxMs > 0) main.postDelayed({ if (replayPlayer === player) fadeOutAndEnd(player) }, maxMs)
            emit("onReplayState", mapOf("state" to "playing", "durationMs" to (player.duration / speed.coerceIn(0.2f, 1f)).toDouble()))
          } catch (e: Exception) {
            endReplay(emitEnd = true)
          }
        }
      }
      filter.setScale(100f, 100f)
      filter.setPosition(TranslateTo.TOP_LEFT)
      filter.alpha = 0f // entra com fade (até o primeiro quadro, não cobre a câmera com preto)
      replayFilter = filter
      // por cima da câmera e da tela de pausa, por baixo do placar
      stream.getGlInterface().addFilter(1, filter)
      drawOverlay(lastOverlay) // selo REPLAY
      done(true)
    }
  }

  fun stopReplay() {
    main.post { replayPlayer?.let { fadeOutAndEnd(it) } }
  }

  /** Anima a transparência do replay (~300 ms). */
  private fun fade(filter: SurfaceFilterRender, from: Float, to: Float, then: (() -> Unit)? = null) {
    val steps = 10
    for (i in 1..steps) {
      main.postDelayed({
        if (replayFilter === filter) filter.alpha = from + (to - from) * i / steps
        if (i == steps) then?.invoke()
      }, i * 30L)
    }
  }

  private fun fadeOutAndEnd(player: MediaPlayer) {
    val filter = replayFilter ?: return endReplay(emitEnd = true)
    fade(filter, filter.alpha, 0f) { if (replayPlayer === player) endReplay(emitEnd = true) }
  }

  private fun endReplay(emitEnd: Boolean) {
    val player = replayPlayer ?: return
    replayPlayer = null
    runCatching { player.stop() }
    player.release()
    replayFilter?.let { runCatching { stream.getGlInterface().removeFilter(it) } }
    replayFilter = null
    replaySurface?.release()
    replaySurface = null
    if (!stopped) drawOverlay(lastOverlay)
    if (emitEnd) emit("onReplayState", mapOf("state" to "ended"))
  }

  private val replayPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
    color = Color.rgb(0x11, 0x11, 0x11)
    typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD_ITALIC)
    textAlign = Paint.Align.CENTER
  }
  private val replayBg = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.rgb(0xF5, 0xC0, 0x00) }

  /** Selo "REPLAY" no canto de baixo (o placar fica no topo). */
  private fun drawReplayBadge(c: Canvas, w: Float, h: Float) {
    val fs = maxOf(w, h) / 30f
    replayPaint.textSize = fs
    val tw = replayPaint.measureText("REPLAY")
    val padX = fs * 0.7f
    val boxH = fs * 1.6f
    val left = fs * 0.8f
    val bottom = h - fs * 0.9f
    val box = RectF(left, bottom - boxH, left + tw + padX * 2, bottom)
    c.drawRoundRect(box, fs * 0.25f, fs * 0.25f, replayBg)
    val base = box.centerY() - (replayPaint.descent() + replayPaint.ascent()) / 2
    c.drawText("REPLAY", box.centerX(), base, replayPaint)
  }

  // ---------- live ----------

  fun startLive(url: String, bitrateKbps: Int) {
    main.post {
      if (stopped || stream.isStreaming) return@post
      userStoppedLive = false
      maxLiveBitrate = (bitrateKbps * 1000).coerceIn(500_000, bitrateFor(height))
      stream.setVideoBitrateOnFly(maxLiveBitrate)
      bitrateAdapter = QueueAwareBitrateAdapter(maxLiveBitrate + 128_000) { b ->
        stream.setVideoBitrateOnFly((b - 128_000).coerceAtLeast(300_000))
      }
      stream.getStreamClient().setReTries(1000)
      emitLive("connecting")
      stream.startStream(url)
    }
  }

  fun stopLive() {
    main.post {
      userStoppedLive = true
      if (stream.isStreaming) stream.stopStream()
      emitLive("stopped")
    }
  }

  /** Teto de bitrate (calor/bateria). A adaptação à internet é automática. */
  fun setLiveBitrate(kbps: Int) {
    main.post {
      maxLiveBitrate = (kbps * 1000).coerceIn(500_000, bitrateFor(height))
      if (stream.isStreaming) stream.setVideoBitrateOnFly(maxLiveBitrate)
    }
  }

  private var uplinkKbps: Double? = null

  private fun emitLive(state: String, message: String? = null) {
    emit("onLiveState", mapOf("state" to state, "uplinkKbps" to uplinkKbps, "message" to message))
  }

  override fun onConnectionStarted(url: String) {
    bitrateAdapter?.reset()
  }

  override fun onConnectionSuccess() {
    emitLive("live")
  }

  override fun onConnectionFailed(reason: String) {
    main.post {
      if (userStoppedLive || stopped) return@post
      // Internet caiu: tenta de novo a cada 3 s; a gravação local continua.
      if (stream.getStreamClient().reTry(3000, reason, null)) {
        emitLive("reconnecting", reason)
      } else {
        if (stream.isStreaming) stream.stopStream()
        emitLive("stopped", "A live caiu: $reason")
      }
    }
  }

  override fun onDisconnect() {
    if (userStoppedLive) emitLive("stopped")
  }

  override fun onAuthError() {
    main.post {
      if (stream.isStreaming) stream.stopStream()
      emitLive("stopped", "A plataforma recusou a chave de transmissão. Confira a chave e tente de novo.")
    }
  }

  override fun onAuthSuccess() {}

  override fun onNewBitrate(bitrate: Long) {
    uplinkKbps = bitrate / 1000.0
  }

  override fun onStreamingStats(report: StreamingStatsReport) {
    main.post { bitrateAdapter?.onStreamingStats(report) }
  }

  // ---------- áudio: voz e pausa ----------

  /**
   * Um único "efeito" no microfone: entrega o som ao comando de voz e, na
   * pausa, troca o som do jogo pela música escolhida (ou silêncio).
   */
  private fun installAudioTap() {
    val mic = stream.audioSource as? MicrophoneSource ?: return
    mic.setAudioEffect(object : CustomAudioEffect() {
      override fun process(pcmBuffer: ByteArray): ByteArray {
        voice?.feed(pcmBuffer, mic.sampleRate, mic.isStereo)
        if (!paused) return if (micMuted) ByteArray(pcmBuffer.size) else pcmBuffer
        if (pauseKeepsMic) return if (micMuted) ByteArray(pcmBuffer.size) else pcmBuffer
        return pauseAudio?.fill(pcmBuffer) ?: ByteArray(pcmBuffer.size)
      }
    })
  }

  /** Liga/desliga o "Corta!" por voz, ouvindo o mesmo microfone da gravação. */
  fun setVoice(enabled: Boolean) {
    main.post {
      voice?.stop()
      voice = null
      if (!enabled || stopped) return@post
      val v = VoiceCutListener(
        context,
        onCut = { text -> emit("onVoiceCut", mapOf("text" to text)) },
        onReplay = { text -> emit("onVoiceReplay", mapOf("text" to text)) },
        onState = { state, msg -> emit("onVoiceState", mapOf("state" to state, "message" to msg)) },
      )
      voice = v
      v.start()
    }
  }

  // ---------- pausa ----------

  /**
   * Pausa: a live mostra a imagem escolhida (com título) e toca a música, o
   * microfone (narração) ou fica em silêncio. Com record = true (intervalo) o
   * vídeo do jogo grava essa tela; com false (abertura) o vídeo pula o trecho.
   */
  fun setPause(
    on: Boolean,
    imagePath: String?,
    title: String,
    subtitle: String?,
    audio: String,
    audioUri: String?,
    record: Boolean,
    done: (String?) -> Unit,
  ) {
    val seq = pauseSeq.incrementAndGet()
    Thread({
      // decodificar a música pode levar alguns segundos: fora da thread principal
      val mic = stream.audioSource as? MicrophoneSource
      val music = if (on && audio == "file" && audioUri != null && mic != null) PauseAudio.load(context, audioUri, mic.sampleRate, mic.isStereo) else null
      val vw = if (options.portrait) height else width
      val vh = if (options.portrait) width else height
      val screen = if (on) PauseScreen.draw(vw, vh, imagePath, title, subtitle) else null
      main.post {
        if (stopped || seq != pauseSeq.get()) {
          // sessão encerrada ou já chegou um pedido mais novo: este fica sem efeito
          screen?.recycle()
          done(null)
          return@post
        }
        val old = pauseBitmap
        if (on) {
          endReplay(emitEnd = true) // intervalo encerra o replay
          pauseAudio = music
          pauseKeepsMic = audio == "mic"
          pauseFilter.setImage(screen!!)
          pauseBitmap = screen
          recorder.paused = !record
          paused = true
        } else {
          paused = false
          recorder.paused = false
          pauseAudio = null
          pauseFilter.setImage(Bitmap.createBitmap(16, 16, Bitmap.Config.ARGB_8888))
          pauseBitmap = null
        }
        old?.recycle()
        done(if (on && audio == "file" && music == null) "Não deu para tocar essa música; a pausa fica em silêncio." else null)
      }
    }, "lance-pausa").start()
  }

  // ---------- fim ----------

  /** Para tudo; done é chamado depois que o último pedaço foi salvo. */
  fun stop(done: (() -> Unit)? = null) {
    main.post {
      if (stopped) {
        done?.invoke()
        return@post
      }
      endReplay(emitEnd = false)
      stopped = true
      userStoppedLive = true
      voice?.stop()
      voice = null
      try {
        if (stream.isStreaming) stream.stopStream()
        if (stream.isRecording) stream.stopRecord() // fecha e emite o último pedaço
        if (stream.isOnPreview) stream.stopPreview()
        stream.release()
      } catch (_: Exception) {
        // já liberado
      }
      unlistenThermal()
      overlayBitmap?.recycle()
      overlayBitmap = null
      done?.invoke()
    }
  }

  private fun listenThermal() {
    if (Build.VERSION.SDK_INT < 29) return
    val pm = context.getSystemService(Context.POWER_SERVICE) as PowerManager
    val l = PowerManager.OnThermalStatusChangedListener { status ->
      val state = when (status) {
        PowerManager.THERMAL_STATUS_NONE, PowerManager.THERMAL_STATUS_LIGHT -> "nominal"
        PowerManager.THERMAL_STATUS_MODERATE -> "fair"
        PowerManager.THERMAL_STATUS_SEVERE -> "serious"
        else -> "critical"
      }
      emit("onThermal", mapOf("state" to state))
    }
    pm.addThermalStatusListener(ContextCompat.getMainExecutor(context), l)
    thermalListener = l
  }

  private fun unlistenThermal() {
    if (Build.VERSION.SDK_INT < 29) return
    val l = thermalListener as? PowerManager.OnThermalStatusChangedListener ?: return
    (context.getSystemService(Context.POWER_SERVICE) as PowerManager).removeThermalStatusListener(l)
    thermalListener = null
  }

  private companion object {
    fun bitrateFor(height: Int): Int = when {
      height >= 1080 -> 6_000_000
      height >= 720 -> 3_500_000
      else -> 1_800_000
    }
  }
}
