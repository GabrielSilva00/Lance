package app.lance.camera

import android.media.MediaCodec
import android.media.MediaExtractor
import android.media.MediaFormat
import android.media.MediaMetadataRetriever
import android.media.MediaMuxer
import java.io.File
import java.nio.ByteBuffer

/**
 * Junta pedaços MP4 gravados em sequência em um único MP4, sem recodificar:
 * copia as amostras e desloca os tempos de cada pedaço para continuar de
 * onde o anterior terminou.
 */
internal object Mp4Concat {
  private const val DEFAULT_BUFFER = 2 * 1024 * 1024

  /**
   * @param trimStartUs onde o corte começa dentro do primeiro pedaço. O vídeo
   *   começa no quadro-chave anterior mais próximo (CameraX gera um por segundo),
   *   então a precisão é de ~1 s, sem recodificar.
   */
  /**
   * maxDurationUs > 0: para de escrever depois dessa duração (fim do corte;
   * o fim não precisa de quadro-chave, só o começo).
   */
  /** videoOnly = sem a faixa de áudio (replay sem som). */
  fun concat(inputs: List<File>, output: File, trimStartUs: Long = 0L, maxDurationUs: Long = 0L, videoOnly: Boolean = false) {
    val files = inputs.filter { it.exists() && it.length() > 0 }
    require(files.isNotEmpty()) { "nenhum pedaço para juntar" }
    if (output.exists()) output.delete()

    val muxer = MediaMuxer(output.absolutePath, MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4)
    var started = false
    try {
      // Faixas de destino a partir do primeiro pedaço (vídeo e, se houver, áudio).
      val outTrack = mutableMapOf<String, Int>()
      var bufferSize = DEFAULT_BUFFER
      MediaExtractor().run {
        setDataSource(files.first().absolutePath)
        for (i in 0 until trackCount) {
          val f = getTrackFormat(i)
          val kind = kindOf(f) ?: continue
          if (videoOnly && kind != "video") continue
          if (kind in outTrack) continue
          outTrack[kind] = muxer.addTrack(f)
          if (f.containsKey(MediaFormat.KEY_MAX_INPUT_SIZE)) bufferSize = maxOf(bufferSize, f.getInteger(MediaFormat.KEY_MAX_INPUT_SIZE))
        }
        release()
      }
      require("video" in outTrack) { "pedaço sem vídeo" }
      muxer.setOrientationHint(rotationOf(files.first()))
      muxer.start()
      started = true

      val buffer = ByteBuffer.allocate(bufferSize)
      val info = MediaCodec.BufferInfo()
      var offsetUs = 0L
      val firstCutUs = if (trimStartUs > 0) previousKeyframeUs(files.first(), trimStartUs) else -1L
      for ((index, file) in files.withIndex()) {
        val cutUs = if (index == 0) firstCutUs else -1L
        val ex = MediaExtractor()
        ex.setDataSource(file.absolutePath)
        val map = mutableMapOf<Int, Int>()
        for (i in 0 until ex.trackCount) {
          val kind = kindOf(ex.getTrackFormat(i)) ?: continue
          val dst = outTrack[kind] ?: continue
          ex.selectTrack(i)
          map[i] = dst
        }
        var firstUs = -1L
        var lastUs = 0L
        while (true) {
          buffer.clear()
          val size = ex.readSampleData(buffer, 0)
          if (size < 0) break
          val dst = map[ex.sampleTrackIndex]
          val t = ex.sampleTime
          // antes do ponto de corte (só no primeiro pedaço): descarta vídeo e áudio
          if (dst != null && t >= 0 && (cutUs < 0 || t >= cutUs)) {
            if (firstUs < 0) firstUs = if (cutUs >= 0) cutUs else t
            val rel = t - firstUs
            if (maxDurationUs > 0 && offsetUs + rel > maxDurationUs) {
              ex.advance()
              continue
            }
            info.offset = 0
            info.size = size
            info.presentationTimeUs = offsetUs + rel
            info.flags = if (ex.sampleFlags and MediaExtractor.SAMPLE_FLAG_SYNC != 0) MediaCodec.BUFFER_FLAG_KEY_FRAME else 0
            muxer.writeSampleData(dst, buffer, info)
            if (rel > lastUs) lastUs = rel
          }
          ex.advance()
        }
        ex.release()
        // próximo pedaço começa um quadro (~33 ms) depois da última amostra
        offsetUs += lastUs + 33_333L
      }
    } finally {
      if (started) runCatching { muxer.stop() }
      muxer.release()
    }
  }

  /** Tempo do quadro-chave de vídeo em ou antes de `us` (0 se não achar). */
  private fun previousKeyframeUs(file: File, us: Long): Long {
    val ex = MediaExtractor()
    return try {
      ex.setDataSource(file.absolutePath)
      val video = (0 until ex.trackCount).firstOrNull { kindOf(ex.getTrackFormat(it)) == "video" } ?: return 0L
      ex.selectTrack(video)
      ex.seekTo(us, MediaExtractor.SEEK_TO_PREVIOUS_SYNC)
      ex.sampleTime.coerceAtLeast(0L)
    } catch (e: Exception) {
      0L
    } finally {
      ex.release()
    }
  }

  private fun kindOf(f: MediaFormat): String? {
    val mime = f.getString(MediaFormat.KEY_MIME) ?: return null
    return when {
      mime.startsWith("video/") -> "video"
      mime.startsWith("audio/") -> "audio"
      else -> null
    }
  }

  private fun rotationOf(file: File): Int {
    val r = MediaMetadataRetriever()
    return try {
      r.setDataSource(file.absolutePath)
      r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_ROTATION)?.toIntOrNull() ?: 0
    } catch (e: Exception) {
      0
    } finally {
      r.release()
    }
  }
}
