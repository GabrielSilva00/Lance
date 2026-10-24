# 1. Arquitetura

## Visão geral

```mermaid
flowchart LR
  subgraph Celular do gravador
    CAM[Câmera + mic] --> MIX[Overlay do placar<br/>GPU]
    MIX --> ENC[Encoder H.264/AAC]
    ENC --> SEG[Segmentos .ts de 2 s<br/>gravação local]
    ENC --> PUSH[RTMP/SRT<br/>bitrate adaptativo]
    APP[App React Native<br/>buffer, fila de toques, placar]
    SEG -. índice .-> APP
  end

  PUSH --> MTX[MediaMTX<br/>HLS 1 s + PDT]
  MTX -- auth/ready webhooks --> API
  MTX --> CDN[CDN]
  CDN --> WEB[Página web / player<br/>espectador sem login]

  APP -- REST --> API[API Node.js<br/>Fastify]
  API --> PG[(PostgreSQL<br/>dados + fila de jobs)]
  WORKER[Worker de cortes<br/>FFmpeg] --> PG
  WORKER -- lê playlist e segmentos --> MTX
  WORKER --> S3[(S3 compatível<br/>MP4 + miniaturas)]
  S3 --> CDN
  APP -- upload do corte offline --> S3
```

| Componente | Tecnologia | Por quê |
|---|---|---|
| App | React Native + Expo SDK 58 (expo-router) | Um código para Android e iOS; módulos nativos onde precisa (câmera) |
| Módulo de câmera | Expo Module local: Kotlin (RootEncoder) e Swift (HaishinKit) | Gravar e transmitir ao mesmo tempo, com overlay e segmentação |
| API + páginas web | Node.js 22, TypeScript, Fastify, Zod | Mesmo idioma do app; páginas renderizadas no servidor para abrir rápido no 4G |
| Fila de jobs | Postgres (`FOR UPDATE SKIP LOCKED`) | Um serviço a menos no MVP; troca por SQS ou BullMQ quando o volume pedir |
| Mídia | MediaMTX (RTMP/SRT de entrada, HLS MPEG-TS de 1 s) | Gratuito, leve, com auth e webhooks por HTTP |
| Cortes | FFmpeg no worker | Corte preciso e recodificação rápida (`veryfast`) |
| Armazenamento | S3 compatível (R2, S3, MinIO) + CDN | Download direto por URL assinada, sem passar pela API |

Redis não entra no MVP. Ele chega na fase 2, com chat, reações e contadores ao vivo (pub/sub).

## Fluxo do corte de 30 s

### Com live no ar (caminho principal)

```mermaid
sequenceDiagram
  participant G as Gravador (app)
  participant A as API
  participant Q as Fila (Postgres)
  participant W as Worker
  participant M as MediaMTX (HLS)
  participant S as S3/CDN

  Note over G: toque em t_dev
  G->>G: salva toque na fila local (clientTapId)
  G->>A: POST /v1/games/:id/clips {clientTapId, tapAtDeviceMs, clockOffsetMs}
  A->>A: t_pdt = t_dev + offset + atraso_ingestão<br/>janela = [t_pdt + pós - 30 s, t_pdt + pós]
  A->>Q: job clip.cut_live
  A-->>G: 202 {clip: pending, título automático}
  W->>Q: pega job (SKIP LOCKED)
  loop até o fim da janela estar publicado
    W->>M: GET index.m3u8 (PDT de cada segmento)
  end
  W->>M: baixa os ~31 segmentos de 1 s
  W->>W: concatena, corta no offset exato,<br/>marca d'água, faststart, miniatura
  W->>S: PUT clip.mp4 + thumb.jpg
  W->>A: status = ready
  G->>A: GET /v1/clips/:id → ready
```

**Orçamento de tempo** (meta: menos de 10 s do toque ao corte no canal):

| Etapa | Tempo típico |
|---|---|
| Atraso de ingestão + pós-rolagem (1 s + 1 s) | 2 s |
| Último segmento de 1 s fechar e entrar na playlist | 1 a 2 s |
| Baixar segmentos (rede interna) | menos de 0,5 s |
| FFmpeg: recodificar 30 s em `veryfast` (720p/1080p) | 2 a 4 s (medido no teste: **cerca de 3,2 s**, incluindo baixar, cortar, gerar miniatura e salvar) |
| Upload para o S3 | menos de 1 s |
| **Total** | **cerca de 6 a 9 s** |

Se ficar apertado, dá para cortar com `-c copy` alinhado ao keyframe (menos de 1 s, com até 1 s de imprecisão) e recodificar depois.

### Sem live (sem internet, ou gravando sem transmitir)

1. O app calcula no buffer local quais segmentos de 2 s cobrem os últimos `N + 2` segundos (`SegmentRing.coverLast`) e trava esses segmentos para que não sejam apagados (`pin`).
2. O módulo nativo concatena os segmentos `.ts` sem recodificar.
3. O toque e o arquivo vão para a **fila durável** (`pending-taps.json`), que resiste a queda de rede e a reinício do app.
4. Quando a rede volta: `POST /clips` com `source=device` gera uma URL de upload assinada e o arquivo vai direto para o S3. Depois, `POST /clips/:id/uploaded` dispara o job `clip.finalize_device`, que corta os últimos N segundos exatos, aplica a marca d'água e gera a miniatura.
5. O `clientTapId` deixa todo o processo idempotente: reenviar não duplica o corte.

### Corte pelo espectador (fase 2)

Já previsto no domínio (`computeClipWindow` com `kind: 'viewer'`). O player sabe o PDT do quadro que está na tela (`hls.js: playingDate`, `AVPlayerItem.currentDate()`, `ExoPlayer: windowStartTimeMs + posição`). O app envia `playheadPdtMs` e o servidor corta exatamente o que aquele espectador viu, com o atraso real dele incluído e sem precisar estimar. Cortes com janelas sobrepostas são agrupados em um "lance popular" (`groupOverlappingClips`).

## Confiabilidade

- **A gravação local não depende da rede.** O mesmo encoder alimenta o arquivo e a live; se a live cair, o arquivo continua.
- **Queda de sinal não encerra o jogo.** O webhook `notready` só registra o evento; só o gravador encerra a partida.
- **Toques nunca se perdem**, graças à fila durável com backoff e à idempotência no servidor.
- **Jobs duráveis:** se o worker reiniciar, o job volta para a fila (até 3 tentativas com backoff).
- **A live caiu no meio da janela?** O worker espera até `WAIT_FOR_SEGMENTS_MS` e entrega o que existe, desde que tenha pelo menos 3 s.

## Privacidade e segurança

- O caminho da mídia (`g/<gameId>`) é público e não contém a chave. Para publicar é preciso `user=lance&pass=<streamKey>`, validado pelo webhook de auth.
- Em jogo privado, o HLS só é servido com `?pin=` correto. O PIN fica guardado como hash ligado ao `gameId`. API, página web e download respeitam a mesma regra.
- A chave de transmissão e o hash do PIN nunca aparecem na API pública.
- Tokens HMAC com validade de 90 dias. O código de acesso tem 6 dígitos, vale 10 minutos e aceita no máximo 5 tentativas.
