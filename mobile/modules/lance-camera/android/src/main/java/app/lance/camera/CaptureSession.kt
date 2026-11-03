package app.lance.camera

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.content.Context
import android.content.pm.PackageManager
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.PorterDuff
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.view.Surface
import android.view.WindowManager
import androidx.camera.core.CameraEffect
import androidx.camera.core.CameraSelector
import androidx.camera.core.Preview
import androidx.camera.core.UseCaseGroup
import androidx.camera.effects.Frame
import androidx.camera.effects.OverlayEffect
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.video.FallbackStrategy
import androidx.camera.video.FileOutputOptions
import androidx.camera.video.Quality
import androidx.camera.video.QualitySelector
import androidx.camera.video.Recorder
import androidx.camera.video.Recording
import androidx.camera.video.VideoCapture
import androidx.camera.video.VideoRecordEvent
import androidx.camera.view.PreviewView
import androidx.core.content.ContextCompat
import androidx.lifecycle.LifecycleOwner
import java.io.File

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

/** Pedaço em gravação. */
private class Segment(val file: File) {
  var recording: Recording? = null
  var startMs: Long = System.currentTimeMillis()
  var startNextOnFinalize = false
  val waiters = mutableListOf<(Map<String, Any?>?) -> Unit>()
}

/**
 * Câmera traseira com CameraX: preview na tela, placar desenhado no vídeo
 * (OverlayEffect) e gravação contínua em pedaços de segmentMs. Cada pedaço
 * fechado vira um evento "onSegment"; o JS mantém o buffer circular.
 *
 * Toda chamada ao CameraX acontece na thread principal.
 */
internal class CaptureSession(
  private val context: Context,
  private val activity: Activity,
  private val options: SessionOptions,
  private val emit: (String, Map<String, Any?>) -> Unit,
) {
  private val main = ContextCompat.getMainExecutor(context)
  private val handler = Handler(Looper.getMainLooper())
  private var provider: ProcessCameraProvider? = null
  private var effect: OverlayEffect? = null
  private val preview = Preview.Builder().build()
  private val recorder = Recorder.Builder()
    .setQualitySelector(QualitySelector.from(qualityFor(options.height), FallbackStrategy.lowerQualityOrHigherThan(Quality.SD)))
    .build()
  private val videoCapture = VideoCapture.withOutput(recorder)
  private var current: Segment? = null
  private var stopped = false
  private var seq = 0
  /** Prefixo único por sessão: gravar de novo no mesmo jogo não sobrescreve pedaços. */
  private val sessionId = System.currentTimeMillis()
  private var thermalListener: Any? = null
  private val rotateRunnable = Runnable { rotate(null) }

  fun start(onReady: () -> Unit, onError: (Exception) -> Unit) {
    val owner = activity as? LifecycleOwner
    if (owner == null) {
      onError(IllegalStateException("A activity não é LifecycleOwner"))
      return
    }
    options.directory.mkdirs()
    val future = ProcessCameraProvider.getInstance(context)
    future.addListener({
      try {
        val p = future.get()
        provider = p
        val overlay = OverlayEffect(
          CameraEffect.PREVIEW or CameraEffect.VIDEO_CAPTURE,
          0,
          handler,
        ) { t -> emit("onError", mapOf("message" to (t.message ?: "erro no placar"))) }
        overlay.setOnDrawListener { frame -> drawOverlay(frame); true }
        effect = overlay

        val rotation = displayRotation()
        preview.targetRotation = rotation
        videoCapture.targetRotation = rotation
        val group = UseCaseGroup.Builder()
          .addUseCase(preview)
          .addUseCase(videoCapture)
          .addEffect(overlay)
          .build()
        p.unbindAll()
        p.bindToLifecycle(owner, CameraSelector.DEFAULT_BACK_CAMERA, group)
        CameraRegistry.previewView?.let { preview.setSurfaceProvider(it.surfaceProvider) }
        listenThermal()
        startSegment()
        onReady()
      } catch (e: Exception) {
        onError(e)
      }
    }, main)
  }

  fun attachPreview(view: PreviewView) {
    main.execute { if (!stopped) preview.setSurfaceProvider(view.surfaceProvider) }
  }

  /** Fecha o pedaço atual agora e devolve seus dados quando estiver salvo. */
  fun flushSegment(done: (Map<String, Any?>?) -> Unit) {
    main.execute { rotate(done) }
  }

  /** Para a câmera; done é chamado depois que o último pedaço foi salvo. */
  fun stop(done: (() -> Unit)? = null) {
    main.execute {
      if (stopped) {
        done?.invoke()
        return@execute
      }
      stopped = true
      handler.removeCallbacks(rotateRunnable)
      val last = current
      current = null
      val release = {
        unlistenThermal()
        provider?.unbindAll()
        effect?.close()
        done?.invoke()
      }
      if (last?.recording != null) {
        last.waiters += { _ -> release() }
        last.recording?.stop()
      } else {
        release()
      }
    }
  }

  @SuppressLint("MissingPermission")
  private fun startSegment() {
    if (stopped) return
    // Ordem alfabética = ordem de gravação (o vídeo completo junta nessa ordem).
    val file = File(options.directory, "seg-%d-%05d.mp4".format(sessionId, seq++))
    val seg = Segment(file)
    var pending = recorder.prepareRecording(context, FileOutputOptions.Builder(file).build())
    if (ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
      pending = pending.withAudioEnabled()
    }
    videoCapture.targetRotation = displayRotation()
    seg.recording = pending.start(main) { event -> onEvent(seg, event) }
    current = seg
    handler.postDelayed(rotateRunnable, options.segmentMs)
  }

  private fun rotate(done: ((Map<String, Any?>?) -> Unit)?) {
    handler.removeCallbacks(rotateRunnable)
    val old = current
    if (old == null) {
      done?.invoke(null)
      return
    }
    done?.let { old.waiters += it }
    current = null
    old.recording?.stop()
    // O Recorder aceita um próximo pedaço pendente enquanto o anterior fecha;
    // se recusar, começa assim que o anterior for finalizado.
    try {
      startSegment()
    } catch (e: IllegalStateException) {
      old.startNextOnFinalize = true
    }
  }

  private fun onEvent(seg: Segment, event: VideoRecordEvent) {
    when (event) {
      is VideoRecordEvent.Start -> seg.startMs = System.currentTimeMillis()
      is VideoRecordEvent.Finalize -> {
        val stats = event.recordingStats
        val usable = seg.file.exists() && seg.file.length() > 0 &&
          (!event.hasError() || event.error != VideoRecordEvent.Finalize.ERROR_NO_VALID_DATA)
        val info = if (usable) {
          mapOf(
            "uri" to Uri.fromFile(seg.file).toString(),
            "startMs" to seg.startMs.toDouble(),
            "durationMs" to (stats.recordedDurationNanos / 1_000_000L).toDouble(),
            "bytes" to stats.numBytesRecorded.toDouble(),
          )
        } else {
          seg.file.delete()
          if (event.hasError()) {
            emit("onError", mapOf("message" to "Pedaço descartado (erro ${event.error}): ${event.cause?.message ?: ""}"))
          }
          null
        }
        info?.let { emit("onSegment", it) }
        seg.waiters.forEach { it(info) }
        seg.waiters.clear()
        if (seg.startNextOnFinalize) startSegment()
      }
      else -> Unit
    }
  }

  private fun drawOverlay(frame: Frame) {
    val canvas: Canvas = frame.overlayCanvas
    canvas.drawColor(Color.TRANSPARENT, PorterDuff.Mode.CLEAR)
    val o = CameraRegistry.overlay ?: return
    val w = frame.size.width.toFloat()
    val h = frame.size.height.toFloat()
    // Desenha "em pé" no vídeo final: compensa a rotação que será aplicada ao buffer.
    canvas.save()
    val r = frame.rotationDegrees
    when (r) {
      90 -> { canvas.translate(0f, h); canvas.rotate(-90f) }
      180 -> { canvas.translate(w, h); canvas.rotate(180f) }
      270 -> { canvas.translate(w, 0f); canvas.rotate(90f) }
    }
    val upright = r % 180 == 0
    o.draw(canvas, if (upright) w else h, if (upright) h else w)
    canvas.restore()
  }

  /**
   * Rotação do vídeo. A tela já está travada no formato escolhido; se ainda
   * não girou (ex.: animação), força o formato pedido.
   */
  @Suppress("DEPRECATION")
  private fun displayRotation(): Int {
    val r = (activity.getSystemService(Context.WINDOW_SERVICE) as? WindowManager)?.defaultDisplay?.rotation ?: Surface.ROTATION_0
    val isLandscape = r == Surface.ROTATION_90 || r == Surface.ROTATION_270
    return when {
      options.portrait && isLandscape -> Surface.ROTATION_0
      !options.portrait && !isLandscape -> Surface.ROTATION_90
      else -> r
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
    pm.addThermalStatusListener(main, l)
    thermalListener = l
  }

  private fun unlistenThermal() {
    if (Build.VERSION.SDK_INT < 29) return
    val l = thermalListener as? PowerManager.OnThermalStatusChangedListener ?: return
    (context.getSystemService(Context.POWER_SERVICE) as PowerManager).removeThermalStatusListener(l)
    thermalListener = null
  }

  private companion object {
    fun qualityFor(height: Int): Quality = when {
      height >= 1080 -> Quality.FHD
      height >= 720 -> Quality.HD
      else -> Quality.SD
    }
  }
}
