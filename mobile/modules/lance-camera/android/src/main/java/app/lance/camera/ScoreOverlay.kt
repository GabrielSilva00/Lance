package app.lance.camera

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.Typeface

/** Placar desenhado no vídeo (sai na gravação e, portanto, em todos os cortes). */
internal data class ScoreOverlay(
  val homeName: String,
  val awayName: String,
  val home: Int,
  val away: Int,
  val period: Int,
  val clockText: String,
  val homeColor: Int?,
  val awayColor: Int?,
  /** Quem grava escolhe: nomes + placar e/ou tempo de jogo. */
  val showScore: Boolean,
  val showClock: Boolean,
  /** Escudos dos times (arquivo no celular), opcionais. */
  val homeLogo: String? = null,
  val awayLogo: String? = null,
) {
  fun text(): String {
    val score = "${short(homeName)}  $home x $away  ${short(awayName)}"
    val clock = "${period}ºT $clockText"
    return when {
      showScore && showClock -> "$score   $clock"
      showScore -> score
      else -> clock
    }
  }

  fun draw(canvas: Canvas, width: Float, height: Float) {
    if (!showScore && !showClock) return
    var fs = maxOf(width, height) / 34f
    textPaint.textSize = fs
    val label = text()
    // Em pé o vídeo é estreito: diminui a fonte até caber com margem.
    val maxW = width * 0.92f
    val natural = textPaint.measureText(label) + fs * 2.4f
    if (natural > maxW) {
      fs *= maxW / natural
      textPaint.textSize = fs
    }
    val tw = textPaint.measureText(label)
    val pad = fs * 0.5f
    val boxH = fs * 1.6f
    val hLogo = if (showScore) logo(homeLogo) else null
    val aLogo = if (showScore) logo(awayLogo) else null
    // com escudo, o espaço da faixa de cor vira um quadrado do escudo
    val hW = if (!showScore) 0f else if (hLogo != null) boxH - pad * 0.4f else fs * 0.45f
    val aW = if (!showScore) 0f else if (aLogo != null) boxH - pad * 0.4f else fs * 0.45f
    val boxW = tw + pad * 2 + hW + aW + pad
    val right = width - minOf(fs, (width - boxW) / 2f).coerceAtLeast(0f)
    val top = fs * 0.7f
    val box = RectF(right - boxW, top, right, top + boxH)
    canvas.drawRoundRect(box, fs * 0.3f, fs * 0.3f, bgPaint)
    if (showScore) {
      // faixas com as cores dos times, se houver
      val hRect = RectF(box.left + pad * 0.5f, box.top + pad * 0.2f, box.left + pad * 0.5f + hW, box.bottom - pad * 0.2f)
      val aRect = RectF(box.right - pad * 0.5f - aW, box.top + pad * 0.2f, box.right - pad * 0.5f, box.bottom - pad * 0.2f)
      if (hLogo != null) canvas.drawBitmap(hLogo, null, fit(hLogo, hRect), logoPaint)
      else {
        colorPaint.color = homeColor ?: Color.WHITE
        canvas.drawRect(hRect.left, box.top + pad * 0.4f, hRect.right, box.bottom - pad * 0.4f, colorPaint)
      }
      if (aLogo != null) canvas.drawBitmap(aLogo, null, fit(aLogo, aRect), logoPaint)
      else {
        colorPaint.color = awayColor ?: Color.WHITE
        canvas.drawRect(aRect.left, box.top + pad * 0.4f, aRect.right, box.bottom - pad * 0.4f, colorPaint)
      }
    }
    val baseline = box.centerY() - (textPaint.descent() + textPaint.ascent()) / 2
    canvas.drawText(label, box.left + pad + hW, baseline, textPaint)
  }

  companion object {
    private val textPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = Color.WHITE
      typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
    }
    private val bgPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.argb(170, 0, 0, 0) }
    private val colorPaint = Paint()
    private val logoPaint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
    private val logos = HashMap<String, Bitmap?>()

    /** Escudo reduzido (até 160 px), lido uma vez por arquivo. */
    private fun logo(path: String?): Bitmap? {
      if (path.isNullOrBlank()) return null
      return logos.getOrPut(path) {
        runCatching {
          val file = path.removePrefix("file://")
          val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
          BitmapFactory.decodeFile(file, bounds)
          var sample = 1
          while (maxOf(bounds.outWidth, bounds.outHeight) / (sample * 2) >= 160) sample *= 2
          BitmapFactory.decodeFile(file, BitmapFactory.Options().apply { inSampleSize = sample })
        }.getOrNull()
      }
    }

    /** Mantém a proporção do escudo dentro do quadrado. */
    private fun fit(b: Bitmap, r: RectF): RectF {
      val scale = minOf(r.width() / b.width, r.height() / b.height)
      val w = b.width * scale
      val h = b.height * scale
      return RectF(r.centerX() - w / 2, r.centerY() - h / 2, r.centerX() + w / 2, r.centerY() + h / 2)
    }

    private fun short(name: String) = if (name.length > 12) name.take(11) + "." else name

    private fun parseColor(v: Any?): Int? = (v as? String)?.let { runCatching { Color.parseColor(it) }.getOrNull() }

    fun from(m: Map<String, Any?>) = ScoreOverlay(
      homeName = m["homeName"] as? String ?: "Casa",
      awayName = m["awayName"] as? String ?: "Visitante",
      home = (m["home"] as? Number)?.toInt() ?: 0,
      away = (m["away"] as? Number)?.toInt() ?: 0,
      period = (m["period"] as? Number)?.toInt() ?: 1,
      clockText = m["clockText"] as? String ?: "",
      homeColor = parseColor(m["homeColor"]),
      awayColor = parseColor(m["awayColor"]),
      showScore = m["showScore"] as? Boolean ?: true,
      showClock = m["showClock"] as? Boolean ?: true,
      homeLogo = m["homeLogo"] as? String,
      awayLogo = m["awayLogo"] as? String,
    )
  }
}
