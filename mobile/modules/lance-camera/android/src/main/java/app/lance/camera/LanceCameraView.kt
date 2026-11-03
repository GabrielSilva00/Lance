package app.lance.camera

import android.content.Context
import android.view.ViewGroup
import androidx.camera.view.PreviewView
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.views.ExpoView

/** Preview da câmera. A sessão (CaptureSession) é quem liga a câmera. */
class LanceCameraView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  private val preview = PreviewView(context).apply {
    layoutParams = ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
    scaleType = PreviewView.ScaleType.FIT_CENTER
    // COMPATIBLE (TextureView) se comporta melhor dentro da hierarquia do React Native.
    implementationMode = PreviewView.ImplementationMode.COMPATIBLE
  }

  init {
    addView(preview)
  }

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    CameraRegistry.previewView = preview
  }

  override fun onDetachedFromWindow() {
    if (CameraRegistry.previewView === preview) CameraRegistry.previewView = null
    super.onDetachedFromWindow()
  }

  // O React Native não faz layout de views nativas filhas; mede manualmente.
  override fun onLayout(changed: Boolean, l: Int, t: Int, r: Int, b: Int) {
    preview.measure(
      MeasureSpec.makeMeasureSpec(r - l, MeasureSpec.EXACTLY),
      MeasureSpec.makeMeasureSpec(b - t, MeasureSpec.EXACTLY),
    )
    preview.layout(0, 0, r - l, b - t)
  }
}
