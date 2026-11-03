# lance-camera (módulo nativo local)

Contrato JS: `src/native/LanceCamera.ts`.

**Status**
- **Android (CameraX):** preview, placar desenhado no vídeo (`OverlayEffect`), gravação em
  pedaços MP4 de 4 s (`CaptureSession.kt`), `flushSegment` para o CORTAR, junção dos pedaços
  sem recodificar (`Mp4Concat.kt`) e estado térmico. Ainda não compilado nem testado em
  aparelho; `Mp4Concat.kt` e `ScoreOverlay.kt` foram checados com o compilador Kotlin contra
  o framework Android. Live: **não implementada** (`supportsLive = false`).
- **iOS:** esqueleto.

## Responsabilidades

1. **Captura** câmera + microfone (CameraX/Camera2 no Android, AVCaptureSession no iOS).
2. **Composição do placar** (`setOverlay`) na textura antes do encoder: o placar sai
   na live e, por consequência, em todos os cortes.
3. **Um encoder, duas saídas**:
   - gravação local em segmentos MPEG-TS de 2 s (`onSegment` a cada segmento fechado);
   - RTMP/SRT para o servidor de mídia, com `setLiveBitrate` (ABR) e reconexão automática.
   A gravação local **nunca** depende da rede.
4. **Estado térmico** (`PowerManager.getCurrentThermalStatus` / `ProcessInfo.thermalState`).
5. **`concatSegments`**: concatenação binária dos .ts (sem recodificar), para o corte offline.
6. Serviço em primeiro plano (Android) para não ser morto com a tela bloqueada.

## Bibliotecas sugeridas

- Android: [RootEncoder](https://github.com/pedroSG94/RootEncoder) (RTMP/SRT, filtros de
  overlay em OpenGL, gravação simultânea).
- iOS: [HaishinKit](https://github.com/shogo4405/HaishinKit.swift) (RTMP/SRT, `ScreenObject`
  para overlay, gravação via `IOStreamRecorder`).

Ambas suportam gravar e transmitir ao mesmo tempo; a segmentação local em 2 s pode exigir
um muxer TS próprio alimentado pelos mesmos `MediaCodec`/`VTCompressionSession` buffers.
