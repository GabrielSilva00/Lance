package app.lance.camera

import android.content.Context
import android.os.Build
import android.os.PowerManager
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File

/**
 * ESQUELETO — ver modules/lance-camera/README.md.
 * O contrato (nomes, argumentos, eventos) é o de src/native/LanceCamera.ts.
 */
class LanceCameraModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw IllegalStateException("sem contexto")

  private var session: CaptureSession? = null

  override fun definition() = ModuleDefinition {
    Name("LanceCamera")
    Events("onSegment", "onLiveState", "onThermal")

    AsyncFunction("startSession") { opts: Map<String, Any?> ->
      val s = CaptureSession(context, opts) { event, payload -> sendEvent(event, payload) }
      session = s
      s.start()
    }
    AsyncFunction("stopSession") { session?.stop(); session = null }
    AsyncFunction("startLive") { url: String, kbps: Int -> session?.startLive(url, kbps) }
    AsyncFunction("stopLive") { session?.stopLive() }
    Function("setLiveBitrate") { kbps: Int -> session?.setBitrate(kbps) }
    Function("setOverlay") { overlay: Map<String, Any?> -> session?.setOverlay(overlay) }

    AsyncFunction("concatSegments") { uris: List<String>, outputUri: String ->
      // MPEG-TS pode ser concatenado byte a byte.
      val out = File(android.net.Uri.parse(outputUri).path!!)
      out.parentFile?.mkdirs()
      out.outputStream().use { o -> uris.forEach { u -> File(android.net.Uri.parse(u).path!!).inputStream().use { it.copyTo(o) } } }
      mapOf("uri" to outputUri, "bytes" to out.length())
    }
    AsyncFunction("deleteFiles") { uris: List<String> -> uris.forEach { File(android.net.Uri.parse(it).path!!).delete() } }

    Function("getThermalState") {
      val pm = context.getSystemService(Context.POWER_SERVICE) as PowerManager
      if (Build.VERSION.SDK_INT < 29) return@Function "nominal"
      when (pm.currentThermalStatus) {
        PowerManager.THERMAL_STATUS_NONE, PowerManager.THERMAL_STATUS_LIGHT -> "nominal"
        PowerManager.THERMAL_STATUS_MODERATE -> "fair"
        PowerManager.THERMAL_STATUS_SEVERE -> "serious"
        else -> "critical"
      }
    }

    View(LanceCameraView::class) {}
  }
}

/** TODO: implementar com RootEncoder (GenericStream + OpenGlView + filtros de overlay). */
class CaptureSession(
  private val context: Context,
  private val opts: Map<String, Any?>,
  private val emit: (String, Map<String, Any?>) -> Unit,
) {
  fun start() {
    // 1. abrir câmera no perfil opts.width x opts.height @ opts.fps
    // 2. iniciar encoder H.264/AAC
    // 3. muxer TS local: a cada opts.segmentMs fechar arquivo em opts.directoryUri e
    //    emit("onSegment", mapOf("uri", "startMs", "durationMs", "bytes"))
    // 4. iniciar foreground service (tipo camera) para sobreviver à tela bloqueada
    TODO("captura nativa")
  }
  fun stop() {}
  fun startLive(url: String, kbps: Int) {
    // RTMP/SRT com reconexão infinita (backoff) — emit("onLiveState", ...)
    TODO("live nativa")
  }
  fun stopLive() {}
  fun setBitrate(kbps: Int) {}
  fun setOverlay(overlay: Map<String, Any?>) {}
}
