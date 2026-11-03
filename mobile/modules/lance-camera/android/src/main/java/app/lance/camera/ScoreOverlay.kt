package app.lance.camera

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
    val swatch = if (showScore) fs * 0.45f else 0f
    val boxW = tw + pad * 2 + swatch * 2 + pad
    val right = width - minOf(fs, (width - boxW) / 2f).coerceAtLeast(0f)
    val top = fs * 0.7f
    val box = RectF(right - boxW, top, right, top + fs * 1.6f)
    canvas.drawRoundRect(box, fs * 0.3f, fs * 0.3f, bgPaint)
    if (showScore) {
      // faixas com as cores dos times, se houver
      colorPaint.color = homeColor ?: Color.WHITE
      canvas.drawRect(box.left + pad * 0.5f, box.top + pad * 0.4f, box.left + pad * 0.5f + swatch, box.bottom - pad * 0.4f, colorPaint)
      colorPaint.color = awayColor ?: Color.WHITE
      canvas.drawRect(box.right - pad * 0.5f - swatch, box.top + pad * 0.4f, box.right - pad * 0.5f, box.bottom - pad * 0.4f, colorPaint)
    }
    val baseline = box.centerY() - (textPaint.descent() + textPaint.ascent()) / 2
    canvas.drawText(label, box.left + pad + swatch, baseline, textPaint)
  }

  companion object {
    private val textPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = Color.WHITE
      typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
    }
    private val bgPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.argb(170, 0, 0, 0) }
    private val colorPaint = Paint()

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
    )
  }
}
