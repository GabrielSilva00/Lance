package app.lance.camera

import android.content.Context
import android.database.ContentObserver
import android.media.AudioManager
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.provider.Settings

/**
 * Botão de volume (ou controle Bluetooth de selfie, que envia "volume +")
 * funcionando como CORTAR. Não precisa mexer na Activity: observa a mudança
 * de volume de mídia, avisa o JS e devolve o volume ao valor de antes.
 */
internal class VolumeCutWatcher(
  private val context: Context,
  private val onPress: (String) -> Unit,
) {
  private val audio = context.getSystemService(Context.AUDIO_SERVICE) as AudioManager
  private val stream = AudioManager.STREAM_MUSIC
  private val main = Handler(Looper.getMainLooper())
  private var original = -1
  private var baseline = -1
  private var lastFire = 0L

  private val observer = object : ContentObserver(main) {
    override fun onChange(selfChange: Boolean) = check()
  }

  fun start() {
    val max = audio.getStreamMaxVolume(stream)
    original = audio.getStreamVolume(stream)
    // Fica no meio para o "+" e o "−" sempre mudarem o volume.
    baseline = original.coerceIn(1, (max - 1).coerceAtLeast(1))
    setVolume(baseline)
    context.contentResolver.registerContentObserver(Settings.System.CONTENT_URI, true, observer)
  }

  fun stop() {
    context.contentResolver.unregisterContentObserver(observer)
    if (original >= 0) setVolume(original)
    baseline = -1
  }

  private fun check() {
    if (baseline < 0) return
    val cur = audio.getStreamVolume(stream)
    if (cur == baseline) return
    val button = if (cur > baseline) "up" else "down"
    setVolume(baseline)
    val now = SystemClock.elapsedRealtime()
    if (now - lastFire < 700) return // um aperto gera mais de uma mudança
    lastFire = now
    onPress(button)
  }

  private fun setVolume(v: Int) {
    try {
      audio.setStreamVolume(stream, v, 0)
    } catch (_: SecurityException) {
      // "Não perturbe" pode bloquear; o botão continua cortando.
    }
  }
}
