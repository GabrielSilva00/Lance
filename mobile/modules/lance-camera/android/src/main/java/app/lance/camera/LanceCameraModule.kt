package app.lance.camera

import android.content.Context
import android.os.Build
import android.os.PowerManager
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File

/**
 * Ponte JS ↔ câmera. Contrato em src/native/LanceCamera.ts.
 * Android: RootEncoder (preview, placar no vídeo, gravação em pedaços e
 * live RTMP/RTMPS para YouTube, Instagram, Facebook ou outro servidor).
 */
class LanceCameraModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw CodedException("ERR_NO_CONTEXT", "Sem contexto Android", null)
  private var volumeCut: VolumeCutWatcher? = null

  override fun definition() = ModuleDefinition {
    Name("LanceCamera")
    Events("onSegment", "onLiveState", "onThermal", "onError", "onRemoteCut", "onVoiceCut", "onVoiceState", "onNotificationCut", "onVoiceReplay", "onReplayState")

    Constant("supportsLive") { true }

    AsyncFunction("startSession") { opts: Map<String, Any?>, promise: Promise ->
      val activity = appContext.currentActivity
      if (activity == null) {
        promise.reject(CodedException("ERR_NO_ACTIVITY", "Abra a tela da câmera antes de gravar", null))
        return@AsyncFunction
      }
      CameraRegistry.session?.stop()
      val session = CaptureSession(
        context = context,
        activity = activity,
        options = SessionOptions.from(opts),
        emit = { name, body -> sendEvent(name, body) },
      )
      CameraRegistry.session = session
      CameraRegistry.onNotificationCut = { sendEvent("onNotificationCut", mapOf<String, Any?>()) }
      session.start(
        onReady = {
          // segue gravando com o app em segundo plano (notificação com CORTAR)
          RecordingService.start(context, "Gravando o jogo", "Toque para voltar. CORTAR salva o lance.")
          promise.resolve(null)
        },
        onError = { e -> promise.reject(CodedException("ERR_CAMERA", e.message ?: "Falha ao abrir a câmera", e)) },
      )
    }

    // Resolve só depois que o último pedaço foi salvo (o vídeo completo precisa dele).
    AsyncFunction("stopSession") { promise: Promise ->
      val s = CameraRegistry.session
      CameraRegistry.session = null
      RecordingService.stop(context)
      if (s == null) promise.resolve(null) else s.stop { promise.resolve(null) }
    }

    // Fecha o pedaço atual agora (usado no toque do CORTAR) e espera ele ser salvo.
    AsyncFunction("flushSegment") { promise: Promise ->
      val s = CameraRegistry.session
      if (s == null) promise.resolve(null) else s.flushSegment { info -> promise.resolve(info) }
    }

    // url completa (servidor + chave), ex.: rtmp://a.rtmp.youtube.com/live2/CHAVE
    AsyncFunction("startLive") { url: String, bitrateKbps: Int, promise: Promise ->
      val s = CameraRegistry.session
      if (s == null) {
        promise.reject(CodedException("ERR_NO_SESSION", "Abra a câmera antes de iniciar a live", null))
      } else {
        s.startLive(url, bitrateKbps)
        promise.resolve(null)
      }
    }
    AsyncFunction("stopLive") { CameraRegistry.session?.stopLive() }
    Function("setLiveBitrate") { kbps: Int -> CameraRegistry.session?.setLiveBitrate(kbps) }

    Function("setOverlay") { overlay: Map<String, Any?> ->
      val o = ScoreOverlay.from(overlay)
      CameraRegistry.overlay = o
      CameraRegistry.session?.setOverlay(o)
    }

    // trimStartMs: onde o corte começa dentro do primeiro pedaço (0 = desde o início).
    AsyncFunction("concatSegments") { uris: List<String>, outputUri: String, trimStartMs: Double ->
      val out = fileFromUri(outputUri)
      out.parentFile?.mkdirs()
      Mp4Concat.concat(uris.map { fileFromUri(it) }, out, (trimStartMs * 1000).toLong())
      mapOf("uri" to outputUri, "bytes" to out.length())
    }

    // Igual ao concatSegments, mas também corta o fim (durationMs > 0).
    AsyncFunction("concatRange") { uris: List<String>, outputUri: String, trimStartMs: Double, durationMs: Double, videoOnly: Boolean ->
      val out = fileFromUri(outputUri)
      out.parentFile?.mkdirs()
      Mp4Concat.concat(uris.map { fileFromUri(it) }, out, (trimStartMs * 1000).toLong(), (durationMs * 1000).toLong(), videoOnly)
      mapOf("uri" to outputUri, "bytes" to out.length())
    }

    // Miniatura de um vídeo (atMs < 0 = perto do fim, onde costuma estar o lance).
    AsyncFunction("thumbnail") { videoUri: String, outputUri: String, atMs: Double ->
      val ok = Thumbnails.make(fileFromUri(videoUri), fileFromUri(outputUri), atMs.toLong())
      if (ok) outputUri else null
    }

    AsyncFunction("deleteFiles") { uris: List<String> ->
      uris.forEach { fileFromUri(it).delete() }
    }

    Function("getThermalState") {
      if (Build.VERSION.SDK_INT < 29) return@Function "nominal"
      val pm = context.getSystemService(Context.POWER_SERVICE) as PowerManager
      when (pm.currentThermalStatus) {
        PowerManager.THERMAL_STATUS_NONE, PowerManager.THERMAL_STATUS_LIGHT -> "nominal"
        PowerManager.THERMAL_STATUS_MODERATE -> "fair"
        PowerManager.THERMAL_STATUS_SEVERE -> "serious"
        else -> "critical"
      }
    }

    View(LanceCameraView::class) {}

    // Botão de volume / controle Bluetooth = CORTAR (só enquanto a câmera está aberta).
    Function("setVolumeCut") { enabled: Boolean ->
      volumeCut?.stop()
      volumeCut = null
      if (enabled) {
        volumeCut = VolumeCutWatcher(context) { button -> sendEvent("onRemoteCut", mapOf("button" to button)) }.also { it.start() }
      }
    }

    // Pausa da live/gravação: imagem + som (música, microfone ou silêncio).
    AsyncFunction("setPause") { opts: Map<String, Any?>, promise: Promise ->
      val s = CameraRegistry.session
      if (s == null) {
        promise.resolve(null)
        return@AsyncFunction
      }
      s.setPause(
        on = opts["paused"] as? Boolean ?: false,
        imagePath = opts["imageUri"] as? String,
        title = opts["title"] as? String ?: "Intervalo",
        subtitle = opts["subtitle"] as? String,
        audio = opts["audio"] as? String ?: "silence",
        audioUri = opts["audioUri"] as? String,
        record = opts["record"] as? Boolean ?: false,
      ) { warning -> promise.resolve(warning) }
    }

    // Replay: toca o vídeo (últimos segundos) por cima da câmera, na live e na gravação.
    AsyncFunction("playReplay") { uri: String, speed: Double, maxMs: Double, promise: Promise ->
      val s = CameraRegistry.session
      if (s == null) promise.resolve(false) else s.playReplay(fileFromUri(uri).absolutePath, speed.toFloat(), maxMs.toLong()) { ok -> promise.resolve(ok) }
    }
    Function("stopReplay") { CameraRegistry.session?.stopReplay() }

    // Câmera traseira <-> frontal. Devolve "front" ou "back".
    AsyncFunction("switchCamera") { promise: Promise ->
      val s = CameraRegistry.session
      if (s == null) promise.resolve("back") else s.switchCamera { facing -> promise.resolve(facing) }
    }

    // Deixa imagem e música da pausa prontas (o toque em Pausar fica instantâneo).
    Function("preparePause") { opts: Map<String, Any?> ->
      CameraRegistry.session?.preparePause(opts["imageUri"] as? String, if (opts["audio"] == "file") opts["audioUri"] as? String else null)
    }

    Function("setMicMuted") { muted: Boolean ->
      CameraRegistry.micMuted = muted
      CameraRegistry.session?.setMicMuted(muted)
    }

    // Comando de voz "Corta!" (Android 13+).
    Function("setVoiceCut") { enabled: Boolean ->
      CameraRegistry.voiceCut = enabled
      CameraRegistry.session?.setVoice(enabled)
    }

    // Texto da notificação fixa (ex.: "Ao vivo · Time A 2 x 1 Time B").
    Function("setRecordingNotification") { title: String, text: String ->
      if (CameraRegistry.session != null) RecordingService.start(context, title, text)
    }

    // Abre o Story do Instagram com o vídeo (quem grava confirma no Instagram).
    AsyncFunction("shareInstagramStory") { videoUri: String, facebookAppId: String? ->
      val activity = appContext.currentActivity ?: throw CodedException("ERR_NO_ACTIVITY", "Abra o app para postar", null)
      InstagramStory.share(activity, fileFromUri(videoUri), facebookAppId)
    }

    OnDestroy {
      appContext.reactContext?.let { RecordingService.stop(it) }
      CameraRegistry.onNotificationCut = null
      volumeCut?.stop()
      volumeCut = null
      CameraRegistry.session?.stop()
      CameraRegistry.session = null
    }
  }
}

/** Aceita "file:///..." (expo-file-system) ou caminho absoluto. */
internal fun fileFromUri(uri: String): File =
  if (uri.startsWith("file://")) File(android.net.Uri.parse(uri).path!!) else File(uri)
