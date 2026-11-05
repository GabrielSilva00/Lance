package app.lance.camera

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import android.os.PowerManager
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat

/**
 * Mantém a gravação e a live rodando com o app fechado ou com a tela em outro
 * app. O Android só deixa usar câmera e microfone em segundo plano com um
 * serviço em primeiro plano (tipo camera|microphone) e uma notificação fixa.
 * A notificação tem o botão CORTAR, que salva o lance sem abrir o app.
 */
class RecordingService : Service() {
  private var wakeLock: PowerManager.WakeLock? = null

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    when (intent?.action) {
      ACTION_CUT -> {
        CameraRegistry.onNotificationCut?.invoke()
        return START_NOT_STICKY
      }
      ACTION_STOP -> {
        stopSelf()
        return START_NOT_STICKY
      }
    }
    val title = intent?.getStringExtra(EXTRA_TITLE) ?: "Gravando o jogo"
    val text = intent?.getStringExtra(EXTRA_TEXT) ?: "Toque para voltar. CORTAR salva o lance."
    val notification = build(title, text)
    try {
      if (Build.VERSION.SDK_INT >= 30) {
        startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_CAMERA or ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE)
      } else {
        startForeground(NOTIFICATION_ID, notification)
      }
    } catch (e: Exception) {
      // Sem permissão para serviço de câmera: a gravação segue enquanto o app estiver aberto.
      stopSelf()
      return START_NOT_STICKY
    }
    if (wakeLock == null) {
      val pm = getSystemService(Context.POWER_SERVICE) as PowerManager
      wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "lance:gravacao").apply {
        setReferenceCounted(false)
        acquire(6 * 60 * 60 * 1000L) // no máximo 6 h
      }
    }
    return START_NOT_STICKY
  }

  override fun onDestroy() {
    wakeLock?.let { if (it.isHeld) it.release() }
    wakeLock = null
    super.onDestroy()
  }

  private fun build(title: String, text: String): Notification {
    val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    if (Build.VERSION.SDK_INT >= 26 && nm.getNotificationChannel(CHANNEL) == null) {
      nm.createNotificationChannel(
        NotificationChannel(CHANNEL, "Gravação em andamento", NotificationManager.IMPORTANCE_LOW).apply {
          description = "Mostra que o jogo está sendo gravado ou transmitido"
          setShowBadge(false)
        },
      )
    }
    val flags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    val open = packageManager.getLaunchIntentForPackage(packageName)?.apply {
      addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_REORDER_TO_FRONT)
    }
    val cut = PendingIntent.getService(this, 1, Intent(this, RecordingService::class.java).setAction(ACTION_CUT), flags)
    val icon = resources.getIdentifier("notification_icon", "drawable", packageName).takeIf { it != 0 } ?: android.R.drawable.presence_video_online
    return NotificationCompat.Builder(this, CHANNEL)
      .setContentTitle(title)
      .setContentText(text)
      .setSmallIcon(icon)
      .setColor(0xFFF5C000.toInt())
      .setOngoing(true)
      .setOnlyAlertOnce(true)
      .setCategory(NotificationCompat.CATEGORY_SERVICE)
      .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
      .apply { if (open != null) setContentIntent(PendingIntent.getActivity(this@RecordingService, 0, open, flags)) }
      .addAction(0, "CORTAR", cut)
      .build()
  }

  companion object {
    private const val CHANNEL = "lance-gravacao"
    private const val NOTIFICATION_ID = 7301
    private const val ACTION_CUT = "app.lance.camera.CUT"
    private const val ACTION_STOP = "app.lance.camera.STOP"
    private const val EXTRA_TITLE = "title"
    private const val EXTRA_TEXT = "text"

    /** Liga (ou atualiza o texto). Precisa ser chamado com o app aberto. */
    fun start(context: Context, title: String, text: String) {
      val i = Intent(context, RecordingService::class.java).putExtra(EXTRA_TITLE, title).putExtra(EXTRA_TEXT, text)
      try {
        ContextCompat.startForegroundService(context, i)
      } catch (_: Exception) {
        // Android 12+ não deixa iniciar com o app em segundo plano; tenta de novo quando voltar.
      }
    }

    fun stop(context: Context) {
      context.stopService(Intent(context, RecordingService::class.java))
    }
  }
}
