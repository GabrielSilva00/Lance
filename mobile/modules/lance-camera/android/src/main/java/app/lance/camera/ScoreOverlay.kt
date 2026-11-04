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
    // Peças da esquerda para a direita: [escudo] CASA 2 x 1 VISITANTE [escudo]  |  1ºT 12:30
    var fs = maxOf(width, height) / 34f
    val hLogo = if (showScore) logo(homeLogo) else null
    val aLogo = if (showScore) logo(awayLogo) else null
    fun layout(size: Float): Float {
      textPaint.textSize = size
      val gap = size * 0.45f
      val mark = size * 1.25f // escudo ou faixa de cor
      var w = gap
      if (showScore) {
        w += mark + gap + textPaint.measureText(short(homeName)) + gap + textPaint.measureText("$home x $away") + gap +
          textPaint.measureText(short(awayName)) + gap + mark + gap
      }
      if (showClock) w += (if (showScore) gap else 0f) + textPaint.measureText("${period}ºT $clockText") + gap
      return w
    }
    var boxW = layout(fs)
    val maxW = width * 0.94f
    if (boxW > maxW) {
      fs *= maxW / boxW
      boxW = layout(fs)
    }
    textPaint.textSize = fs
    val gap = fs * 0.45f
    val mark = fs * 1.25f
    val boxH = fs * 1.7f
    val right = width - minOf(fs, (width - boxW) / 2f).coerceAtLeast(0f)
    val top = fs * 0.7f
    val box = RectF(right - boxW, top, right, top + boxH)
    canvas.drawRoundRect(box, fs * 0.3f, fs * 0.3f, bgPaint)
    val baseline = box.centerY() - (textPaint.descent() + textPaint.ascent()) / 2
    var x = box.left + gap

    fun drawMark(logo: Bitmap?, color: Int?) {
      val r = RectF(x, box.centerY() - mark / 2, x + mark, box.centerY() + mark / 2)
      if (logo != null) canvas.drawBitmap(logo, null, fit(logo, r), logoPaint)
      else {
        colorPaint.color = color ?: Color.WHITE
        canvas.drawRect(r.centerX() - fs * 0.22f, r.top + fs * 0.1f, r.centerX() + fs * 0.22f, r.bottom - fs * 0.1f, colorPaint)
      }
      x += mark + gap
    }
    fun drawText(t: String) {
      canvas.drawText(t, x, baseline, textPaint)
      x += textPaint.measureText(t) + gap
    }

    if (showScore) {
      drawMark(hLogo, homeColor) // escudo da casa colado no nome da casa
      drawText(short(homeName))
      drawText("$home x $away")
      drawText(short(awayName))
      drawMark(aLogo, awayColor) // escudo do visitante colado no nome do visitante
    }
    if (showClock) {
      if (showScore) {
        colorPaint.color = Color.argb(90, 255, 255, 255)
        canvas.drawRect(x - gap / 2 - 1f, box.top + fs * 0.3f, x - gap / 2 + 1f, box.bottom - fs * 0.3f, colorPaint)
        x += gap
      }
      drawText("${period}ºT $clockText")
    }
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
