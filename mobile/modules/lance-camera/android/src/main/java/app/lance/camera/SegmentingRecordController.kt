package app.lance.camera

import android.media.MediaFormat
import android.media.MediaMuxer
import com.pedro.common.frame.MediaFrame
import com.pedro.common.toMediaCodecBufferInfo
import com.pedro.library.base.recording.AsyncBaseRecordController
import com.pedro.library.base.recording.RecordController
import java.io.File
import java.io.FileDescriptor
import java.io.IOException

/** Pedaço já fechado no disco. */
internal data class SegmentInfo(val file: File, val startMs: Long, val durationMs: Long, val bytes: Long)

/**
 * Gravação contínua dividida em pedaços MP4 de ~segmentUs.
 *
 * Para o RootEncoder é uma gravação só (o mesmo codificador alimenta a live),
 * mas aqui cada pedaço vira um arquivo novo, sempre começando num quadro-chave:
 * não há buraco entre pedaços. O JS mantém o buffer circular com eles.
 */
internal class SegmentingRecordController(
  private val directory: File,
  private val sessionId: Long,
  private val segmentUs: Long,
  private val onSegment: (SegmentInfo) -> Unit,
  private val onFailure: (String) -> Unit,
) : AsyncBaseRecordController() {

  private var videoFormat: MediaFormat? = null
  private var audioFormat: MediaFormat? = null
  private var muxer: MediaMuxer? = null
  private var file: File? = null
  private var videoTrack = -1
  private var audioTrack = -1
  private var seq = 0
  private var segStartUs = 0L
  private var segStartWallMs = 0L
  private var lastVideoUs = 0L
  @Volatile private var forceRotate = false
  /** Pausado: o arquivo do jogo pula o intervalo (a live segue com a tela de pausa). */
  @Volatile var paused = false
  private var keyframeAsked = false
  private val flushWaiters = mutableListOf<(SegmentInfo?) -> Unit>()

  /** Fecha o pedaço atual no próximo quadro-chave (toque do CORTAR). */
  fun flush(done: (SegmentInfo?) -> Unit) {
    synchronized(flushWaiters) { flushWaiters += done }
    forceRotate = true
    myRequestKeyFrame?.onRequestKeyFrame()
  }

  override fun startRecordImp(path: String, listener: RecordController.Listener?, tracks: RecordController.RecordTracks) {
    directory.mkdirs() // o caminho é escolhido aqui, um arquivo por pedaço
  }

  override fun startRecordImp(fd: FileDescriptor, listener: RecordController.Listener?, tracks: RecordController.RecordTracks) {
    throw IOException("Gravação em pedaços só aceita diretório")
  }

  override fun stopRecordImp() {
    val closed = closeSegment()
    releaseWaiters(closed)
  }

  override fun setVideoFormat(videoFormat: MediaFormat) {
    this.videoFormat = videoFormat
  }

  override fun setAudioFormat(audioFormat: MediaFormat) {
    this.audioFormat = audioFormat
  }

  override fun resetFormats() {
    videoFormat = null
    audioFormat = null
  }

  override suspend fun onWriteFrame(frame: MediaFrame) {
    val ts = frame.info.timestamp
    if (paused) {
      if (muxer != null) {
        val closed = closeSegment()
        forceRotate = false
        releaseWaiters(closed)
      } else {
        releaseWaiters(null)
      }
      keyframeAsked = false // ao voltar, o próximo pedaço começa num quadro-chave novo
      return
    }
    when (frame.type) {
      MediaFrame.Type.VIDEO -> {
        val key = frame.info.isKeyFrame || isKeyFrame(frame.data)
        if (muxer == null) {
          val ready = videoFormat != null && (audioFormat != null || tracks == RecordController.RecordTracks.VIDEO)
          if (!ready || !key) {
            if (ready && !keyframeAsked) {
              myRequestKeyFrame?.onRequestKeyFrame()
              keyframeAsked = true
            }
            return
          }
          openSegment(ts)
        } else if (key && (forceRotate || ts - segStartUs >= segmentUs)) {
          val closed = closeSegment()
          if (forceRotate) {
            forceRotate = false
            releaseWaiters(closed)
          }
          openSegment(ts)
        } else if (!keyframeAsked && ts - segStartUs >= segmentUs) {
          // chegou a hora de trocar: pede um quadro-chave para não esperar o próximo natural
          myRequestKeyFrame?.onRequestKeyFrame()
          keyframeAsked = true
        }
        write(videoTrack, frame, ts)
        if (ts > lastVideoUs) lastVideoUs = ts
      }
      MediaFrame.Type.AUDIO -> {
        if (muxer != null && audioTrack >= 0 && ts >= segStartUs) write(audioTrack, frame, ts)
      }
    }
  }

  private fun openSegment(ts: Long) {
    try {
      val f = File(directory, "seg-%d-%05d.mp4".format(sessionId, seq++))
      val m = MediaMuxer(f.absolutePath, MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4)
      videoTrack = m.addTrack(videoFormat!!)
      audioTrack = if (tracks != RecordController.RecordTracks.VIDEO && audioFormat != null) m.addTrack(audioFormat!!) else -1
      m.start()
      muxer = m
      file = f
      segStartUs = ts
      lastVideoUs = ts
      segStartWallMs = System.currentTimeMillis()
      keyframeAsked = false
      if (recordStatus != RecordController.Status.RECORDING) {
        recordStatus = RecordController.Status.RECORDING
        listener?.onStatusChange(recordStatus)
      }
    } catch (e: Exception) {
      muxer = null
      onFailure("Não deu para abrir o arquivo de gravação: ${e.message}")
    }
  }

  private fun closeSegment(): SegmentInfo? {
    val m = muxer ?: return null
    val f = file
    muxer = null
    file = null
    videoTrack = -1
    audioTrack = -1
    try {
      m.stop()
    } catch (_: Exception) {
      // pedaço sem amostras suficientes
    }
    runCatching { m.release() }
    if (f == null || !f.exists() || f.length() == 0L) return null
    val info = SegmentInfo(f, segStartWallMs, (lastVideoUs - segStartUs) / 1000, f.length())
    onSegment(info)
    return info
  }

  private fun releaseWaiters(info: SegmentInfo?) {
    val waiters = synchronized(flushWaiters) { flushWaiters.toList().also { flushWaiters.clear() } }
    waiters.forEach { it(info) }
  }

  private fun write(track: Int, frame: MediaFrame, ts: Long) {
    if (track < 0) return
    val info = frame.info.toMediaCodecBufferInfo()
    info.presentationTimeUs = ts - segStartUs
    try {
      muxer?.writeSampleData(track, frame.data, info)
    } catch (e: Exception) {
      listener?.onError(e)
    }
  }
}
