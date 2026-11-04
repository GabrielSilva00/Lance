package app.lance.camera

import android.graphics.Bitmap
import android.media.MediaMetadataRetriever
import java.io.File
import java.io.FileOutputStream

/** Miniatura JPEG de um vídeo do celular (cortes, jogo inteiro, resumo). */
internal object Thumbnails {
  fun make(video: File, out: File, atMs: Long, maxSide: Int = 480): Boolean {
    val r = MediaMetadataRetriever()
    return try {
      r.setDataSource(video.absolutePath)
      val durMs = r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull() ?: 0L
      val at = if (atMs < 0) durMs * 6 / 10 else atMs.coerceAtMost(maxOf(0L, durMs - 100))
      val frame = r.getFrameAtTime(at * 1000, MediaMetadataRetriever.OPTION_CLOSEST_SYNC) ?: return false
      val scale = maxSide.toFloat() / maxOf(frame.width, frame.height)
      val bmp = if (scale < 1f) Bitmap.createScaledBitmap(frame, (frame.width * scale).toInt(), (frame.height * scale).toInt(), true) else frame
      out.parentFile?.mkdirs()
      FileOutputStream(out).use { bmp.compress(Bitmap.CompressFormat.JPEG, 80, it) }
      if (bmp !== frame) bmp.recycle()
      frame.recycle()
      true
    } catch (_: Exception) {
      false
    } finally {
      runCatching { r.release() }
    }
  }
}
