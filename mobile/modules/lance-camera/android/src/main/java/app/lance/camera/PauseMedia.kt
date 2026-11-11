package app.lance.camera

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.Shader
import android.graphics.Typeface
import android.media.MediaCodec
import android.media.MediaExtractor
import android.media.MediaFormat
import android.net.Uri
import java.io.ByteArrayOutputStream
import java.nio.ByteOrder

/** Tela de pausa: imagem escolhida (ou fundo do Lance) + título, do tamanho do vídeo. */
internal object PauseScreen {
  private val title = Paint(Paint.ANTI_ALIAS_FLAG).apply {
    color = Color.WHITE
    typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD_ITALIC)
    textAlign = Paint.Align.CENTER
  }
  private val sub = Paint(Paint.ANTI_ALIAS_FLAG).apply {
    color = Color.argb(220, 255, 255, 255)
    typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
    textAlign = Paint.Align.CENTER
  }
  private val accent = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.rgb(0xF5, 0xD0, 0x00) }

  fun draw(w: Int, h: Int, imagePath: String?, titleText: String, subtitle: String?): Bitmap {
    val bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
    val c = Canvas(bmp)
    c.drawColor(Color.rgb(13, 14, 16))
    val img = imagePath?.let { image(it, maxOf(w, h)) }
    if (img != null) {
      // preenche a tela (corta as sobras), como "capa" de live
      val scale = maxOf(w.toFloat() / img.width, h.toFloat() / img.height)
      val dw = img.width * scale
      val dh = img.height * scale
      c.drawBitmap(img, null, RectF((w - dw) / 2, (h - dh) / 2, (w + dw) / 2, (h + dh) / 2), Paint(Paint.FILTER_BITMAP_FLAG))
    } else {
      // sem imagem: faixas diagonais amarelas da marca
      c.save()
      c.rotate(-24f, w * 0.85f, h * 0.5f)
      c.drawRect(w * 0.78f, -h.toFloat(), w * 0.92f, h * 2f, accent)
      c.restore()
    }
    if (titleText.isNotBlank() || !subtitle.isNullOrBlank()) {
      val shade = Paint().apply {
        shader = LinearGradient(0f, h * 0.55f, 0f, h.toFloat(), Color.TRANSPARENT, Color.argb(210, 0, 0, 0), Shader.TileMode.CLAMP)
      }
      c.drawRect(0f, h * 0.55f, w.toFloat(), h.toFloat(), shade)
      val base = minOf(w, h)
      title.textSize = base / 9f
      sub.textSize = base / 24f
      val y = h * 0.84f
      c.drawText(titleText.uppercase(), w / 2f, y, title)
      c.drawRect(w / 2f - base * 0.08f, y + base * 0.025f, w / 2f + base * 0.08f, y + base * 0.035f, accent)
      if (!subtitle.isNullOrBlank()) c.drawText(subtitle, w / 2f, y + base * 0.1f, sub)
    }
    return bmp
  }

  // última imagem decodificada (a mesma imagem serve para todas as pausas)
  private var cachedPath: String? = null
  private var cachedImg: Bitmap? = null

  @Synchronized
  private fun image(path: String, max: Int): Bitmap? {
    if (path == cachedPath && cachedImg?.isRecycled == false) return cachedImg
    val img = decode(path, max)
    cachedImg?.recycle()
    cachedPath = path
    cachedImg = img
    return img
  }

  /** Decodifica antes, para a pausa sair na hora. */
  fun warm(path: String?) {
    if (path != null) image(path, 1920)
  }

  private fun decode(path: String, max: Int): Bitmap? = runCatching {
    val file = path.removePrefix("file://")
    val o = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    BitmapFactory.decodeFile(file, o)
    var sample = 1
    while (maxOf(o.outWidth, o.outHeight) / (sample * 2) >= max) sample *= 2
    BitmapFactory.decodeFile(file, BitmapFactory.Options().apply { inSampleSize = sample })
  }.getOrNull()
}

/**
 * Som da pausa: decodifica a música escolhida para PCM 16 bits no formato do
 * microfone (taxa e canais) e entrega em loop no lugar do áudio do microfone.
 */
internal class PauseAudio private constructor(private val pcm: ShortArray) {
  private var pos = 0

  /** Substitui o buffer do microfone pela música (em loop). */
  fun fill(buf: ByteArray): ByteArray {
    val out = ByteArray(buf.size)
    var i = 0
    while (i + 1 < out.size) {
      val s = pcm[pos].toInt()
      out[i] = (s and 0xff).toByte()
      out[i + 1] = ((s shr 8) and 0xff).toByte()
      pos = (pos + 1) % pcm.size
      i += 2
    }
    return out
  }

  companion object {
    /** Até 3 minutos de música (repete em loop). */
    private const val MAX_SECONDS = 180

    fun load(context: Context, uri: String, sampleRate: Int, stereo: Boolean): PauseAudio? = runCatching {
      val ex = MediaExtractor()
      ex.setDataSource(context, Uri.parse(uri), null)
      val track = (0 until ex.trackCount).first { ex.getTrackFormat(it).getString(MediaFormat.KEY_MIME)?.startsWith("audio/") == true }
      ex.selectTrack(track)
      val fmt = ex.getTrackFormat(track)
      val codec = MediaCodec.createDecoderByType(fmt.getString(MediaFormat.KEY_MIME)!!)
      codec.configure(fmt, null, null, 0)
      codec.start()
      var srcRate = fmt.getInteger(MediaFormat.KEY_SAMPLE_RATE)
      var srcCh = fmt.getInteger(MediaFormat.KEY_CHANNEL_COUNT)
      val raw = ByteArrayOutputStream()
      val info = MediaCodec.BufferInfo()
      var inputDone = false
      var outputDone = false
      val limit = MAX_SECONDS.toLong() * srcRate * srcCh * 2
      while (!outputDone && raw.size() < limit) {
        if (!inputDone) {
          val i = codec.dequeueInputBuffer(10_000)
          if (i >= 0) {
            val n = ex.readSampleData(codec.getInputBuffer(i)!!, 0)
            if (n < 0) {
              codec.queueInputBuffer(i, 0, 0, 0, MediaCodec.BUFFER_FLAG_END_OF_STREAM)
              inputDone = true
            } else {
              codec.queueInputBuffer(i, 0, n, ex.sampleTime, 0)
              ex.advance()
            }
          }
        }
        val o = codec.dequeueOutputBuffer(info, 10_000)
        if (o == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
          val f = codec.outputFormat
          srcRate = f.getInteger(MediaFormat.KEY_SAMPLE_RATE)
          srcCh = f.getInteger(MediaFormat.KEY_CHANNEL_COUNT)
        } else if (o >= 0) {
          val b = codec.getOutputBuffer(o)!!
          val chunk = ByteArray(info.size)
          b.position(info.offset)
          b.get(chunk)
          raw.write(chunk)
          codec.releaseOutputBuffer(o, false)
          if (info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0) outputDone = true
        }
      }
      codec.stop()
      codec.release()
      ex.release()
      val src = java.nio.ByteBuffer.wrap(raw.toByteArray()).order(ByteOrder.LITTLE_ENDIAN).asShortBuffer()
      val srcShorts = ShortArray(src.remaining()).also { src.get(it) }
      val pcm = convert(srcShorts, srcRate, srcCh, sampleRate, if (stereo) 2 else 1)
      if (pcm.isEmpty()) null else PauseAudio(pcm)
    }.getOrNull()

    /** Reamostra (linear) e ajusta canais para o formato do microfone. */
    fun convert(src: ShortArray, srcRate: Int, srcCh: Int, dstRate: Int, dstCh: Int): ShortArray {
      if (srcCh <= 0 || srcRate <= 0) return ShortArray(0)
      val frames = src.size / srcCh
      val outFrames = (frames.toLong() * dstRate / srcRate).toInt()
      val out = ShortArray(outFrames * dstCh)
      val step = srcRate.toDouble() / dstRate
      for (f in 0 until outFrames) {
        val p = f * step
        val i0 = p.toInt().coerceAtMost(frames - 1)
        val i1 = (i0 + 1).coerceAtMost(frames - 1)
        val t = p - i0
        for (ch in 0 until dstCh) {
          val sc = if (srcCh == 1) 0 else minOf(ch, srcCh - 1)
          val a = src[i0 * srcCh + sc]
          val b = src[i1 * srcCh + sc]
          out[f * dstCh + ch] = (a + (b - a) * t).toInt().toShort()
        }
      }
      return out
    }
  }
}
