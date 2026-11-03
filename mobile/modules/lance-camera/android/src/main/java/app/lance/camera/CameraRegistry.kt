package app.lance.camera

import androidx.camera.view.PreviewView

/** Liga a sessão ativa ao preview da tela, em qualquer ordem que cheguem. */
internal object CameraRegistry {
  @Volatile var overlay: ScoreOverlay? = null

  var session: CaptureSession? = null
    set(value) {
      field = value
      previewView?.let { value?.attachPreview(it) }
    }

  var previewView: PreviewView? = null
    set(value) {
      field = value
      if (value != null) session?.attachPreview(value)
    }
}
