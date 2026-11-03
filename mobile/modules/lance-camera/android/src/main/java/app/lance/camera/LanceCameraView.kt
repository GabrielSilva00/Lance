package app.lance.camera

import android.content.Context
import android.view.SurfaceHolder
import android.view.SurfaceView
import android.view.ViewGroup
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.views.ExpoView

/** Preview da câmera (SurfaceView do RootEncoder). A sessão é quem liga a câmera. */
class LanceCameraView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  private val surface = SurfaceView(context).apply {
    layoutParams = ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
  }

  init {
    addView(surface)
    surface.holder.addCallback(object : SurfaceHolder.Callback {
      override fun surfaceCreated(holder: SurfaceHolder) {
        CameraRegistry.previewView = surface
      }

      override fun surfaceChanged(holder: SurfaceHolder, format: Int, width: Int, height: Int) {
        CameraRegistry.session?.previewResized(width, height)
      }

      override fun surfaceDestroyed(holder: SurfaceHolder) {
        CameraRegistry.session?.detachPreview(surface)
        if (CameraRegistry.previewView === surface) CameraRegistry.previewView = null
      }
    })
  }

  // O React Native não faz layout de views nativas filhas; mede manualmente.
  override fun onLayout(changed: Boolean, l: Int, t: Int, r: Int, b: Int) {
    surface.measure(
      MeasureSpec.makeMeasureSpec(r - l, MeasureSpec.EXACTLY),
      MeasureSpec.makeMeasureSpec(b - t, MeasureSpec.EXACTLY),
    )
    surface.layout(0, 0, r - l, b - t)
  }
}
