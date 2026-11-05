package app.lance.camera

import android.view.SurfaceView

/** Liga a sessão ativa ao preview da tela, em qualquer ordem que cheguem. */
internal object CameraRegistry {
  @Volatile var overlay: ScoreOverlay? = null
  /** Comando de voz pedido pelo JS (vale para a próxima sessão também). */
  @Volatile var voiceCut = false
  @Volatile var micMuted = false
  /** Botão CORTAR da notificação (gravação em segundo plano). */
  @Volatile var onNotificationCut: (() -> Unit)? = null

  var session: CaptureSession? = null
    set(value) {
      field = value
      previewView?.let { value?.attachPreview(it) }
    }

  var previewView: SurfaceView? = null
    set(value) {
      field = value
      if (value != null) session?.attachPreview(value)
    }
}
