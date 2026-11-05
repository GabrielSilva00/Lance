package app.lance.camera

import android.app.Activity
import android.content.Intent
import androidx.core.content.FileProvider
import java.io.File

/** FileProvider próprio (não conflita com o do expo-sharing). */
class LanceFileProvider : FileProvider()

/**
 * Abre o Story do Instagram já com o vídeo do corte: quem grava só toca em
 * "Seu story". O Instagram não deixa publicar sem esse toque (publicar sozinho
 * exige a API oficial da Meta, conta profissional e o servidor do Lance).
 */
internal object InstagramStory {
  private const val PACKAGE = "com.instagram.android"

  /** "opened" ou "no_instagram". */
  fun share(activity: Activity, video: File, facebookAppId: String?): String {
    val uri = FileProvider.getUriForFile(activity, "${activity.packageName}.lancefiles", video)
    val intent = Intent("com.instagram.share.ADD_TO_STORY").apply {
      setDataAndType(uri, "video/mp4")
      addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
      setPackage(PACKAGE)
      if (!facebookAppId.isNullOrBlank()) putExtra("source_application", facebookAppId)
    }
    activity.grantUriPermission(PACKAGE, uri, Intent.FLAG_GRANT_READ_URI_PERMISSION)
    if (intent.resolveActivity(activity.packageManager) == null) return "no_instagram"
    activity.startActivity(intent)
    return "opened"
  }
}
