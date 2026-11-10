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

  /**
   * Placar compacto no canto de cima, estilo TV:
   *   [escudo CASA | 2 - 1 | VISIT. escudo][1ºT 12:30]
   * Times em faixa escura, placar em destaque claro e o tempo em amarelo.
   */
  fun draw(canvas: Canvas, width: Float, height: Float) {
    if (!showScore && !showClock) return
    val hName = short(homeName).uppercase()
    val aName = short(awayName).uppercase()
    val scoreText = "$home - $away"
    val clockText = "${period}ºT  ${this.clockText}".trimEnd()
    val hLogo = if (showScore) logo(homeLogo) else null
    val aLogo = if (showScore) logo(awayLogo) else null

    var fs = minOf(width, height) / 26f
    fun sizes(size: Float): FloatArray {
      textPaint.textSize = size
      scorePaint.textSize = size * 1.05f
      val pad = size * 0.5f
      val mark = size * 1.1f
      val teams = if (showScore) {
        pad + mark + pad * 0.6f + textPaint.measureText(hName) + pad +
          (pad + scorePaint.measureText(scoreText) + pad) +
          pad + textPaint.measureText(aName) + pad * 0.6f + mark + pad
      } else 0f
      val clock = if (showClock) pad + textPaint.measureText(clockText) + pad else 0f
      return floatArrayOf(teams, clock)
    }
    var w = sizes(fs)
    val maxW = width * 0.74f
    if (w[0] + w[1] > maxW) {
      fs *= maxW / (w[0] + w[1])
      w = sizes(fs)
    }
    val pad = fs * 0.5f
    val mark = fs * 1.1f
    val boxH = fs * 1.75f
    val left = fs * 0.9f
    val top = fs * 0.9f
    val r = fs * 0.28f
    val cy = top + boxH / 2
    fun baseline(p: Paint) = cy - (p.descent() + p.ascent()) / 2

    var x = left
    if (showScore) {
      val box = RectF(x, top, x + w[0], top + boxH)
      canvas.drawRoundRect(box, r, r, bgPaint)
      x += pad
      fun drawMark(logo: Bitmap?, color: Int?) {
        val rr = RectF(x, cy - mark / 2, x + mark, cy + mark / 2)
        if (logo != null) canvas.drawBitmap(logo, null, fit(logo, rr), logoPaint)
        else {
          colorPaint.color = color ?: Color.WHITE
          canvas.drawRect(rr.centerX() - fs * 0.16f, rr.top + fs * 0.08f, rr.centerX() + fs * 0.16f, rr.bottom - fs * 0.08f, colorPaint)
        }
        x += mark
      }
      drawMark(hLogo, homeColor)
      x += pad * 0.6f
      canvas.drawText(hName, x, baseline(textPaint), textPaint)
      x += textPaint.measureText(hName) + pad
      // placar em destaque
      val sw = pad + scorePaint.measureText(scoreText) + pad
      canvas.drawRect(RectF(x, top, x + sw, top + boxH), scoreBg)
      canvas.drawText(scoreText, x + pad, baseline(scorePaint), scorePaint)
      x += sw + pad
      canvas.drawText(aName, x, baseline(textPaint), textPaint)
      x += textPaint.measureText(aName) + pad * 0.6f
      drawMark(aLogo, awayColor)
      x = box.right
    }
    if (showClock) {
      val box = RectF(x, top, x + w[1], top + boxH)
      canvas.drawRoundRect(box, r, r, clockBg)
      if (showScore) canvas.drawRect(RectF(box.left, box.top, box.left + r, box.bottom), clockBg) // emenda reta com os times
      canvas.drawText(clockText, box.left + pad, baseline(textPaint), clockPaint.apply { textSize = textPaint.textSize })
    }
  }

  companion object {
    private val textPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = Color.WHITE
      typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
    }
    private val bgPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.argb(200, 10, 11, 14) }
    private val scoreBg = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.WHITE }
    private val clockBg = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.rgb(0xF5, 0xC0, 0x00) }
    private val scorePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = Color.rgb(0x11, 0x11, 0x11)
      typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
    }
    private val clockPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = Color.rgb(0x11, 0x11, 0x11)
      typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
    }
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

    private fun short(name: String) = if (name.length > 10) name.take(9) + "." else name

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
