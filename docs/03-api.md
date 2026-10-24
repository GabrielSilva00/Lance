# 3. Endpoints da API

Base: `PUBLIC_BASE_URL`. A API usa JSON, e a autenticação vai no cabeçalho `Authorization: Bearer <token>`. Jogo privado: PIN no cabeçalho `x-game-pin` ou em `?pin=`. Erros vêm no formato `{ "error": "mensagem em português" }`, e erros de validação também trazem `issues`.

Legenda: 🟢 implementado na fase 1 · 🔵 planejado.

## Utilitários

| | Método e rota | Descrição |
|---|---|---|
| 🟢 | `GET /health` | verificação de saúde |
| 🟢 | `GET /v1/time` | `{serverTimeMs}`, usado para sincronizar o relógio |

## Conta e canal

| | Método e rota | Corpo / resposta |
|---|---|---|
| 🟢 | `POST /v1/auth/otp/request` | `{destination}` (celular ou e-mail) → `202 {destination, devCode?}` |
| 🟢 | `POST /v1/auth/otp/verify` | `{destination, code, displayName?}` → `{token, user, channel}` (cria o canal) |
| 🟢 | `GET /v1/me` | `{user, channel}` |
| 🟢 | `PATCH /v1/me/channel` | `{name?, bio?, handle?, watermarkEnabled?, defaultClipSeconds?}` |
| 🟢 | `GET /v1/channels/:handle` | canal público + jogos públicos + cortes prontos |

## Jogos

| | Método e rota | Descrição |
|---|---|---|
| 🟢 | `POST /v1/games` | `{sport, homeTeam, awayTeam, visibility, pin?, title?, scheduledAt?}` → jogo + `ingest {rtmpUrl, srtUrl, streamKey}` |
| 🟢 | `GET /v1/me/games` | jogos do gravador, com dados de ingestão |
| 🟢 | `GET /v1/games/:id` | jogo público (sem chave), com `playbackUrl` e `shareUrl` |
| 🟢 | `PUT /v1/games/:id/scoreboard` | `{home, away, period, clockRunning, clockElapsedMs}` |
| 🟢 | `POST /v1/games/:id/start` / `finish` | inicia e encerra o jogo |
| 🔵 | `POST /v1/games/:id/events` | marcação rápida (gol, falta, cartão) → marcador na linha do tempo |
| 🔵 | `POST /v1/games/:id/destinations` | multistream para YouTube, Facebook e Instagram |
| 🔵 | `POST /v1/games/:id/recordings` | upload multipart da gravação completa |

## Cortes

| | Método e rota | Descrição |
|---|---|---|
| 🟢 | `POST /v1/games/:id/clips` | **o botão.** `{clientTapId, tapAtDeviceMs, clockOffsetMs, seconds?, source: live\|device, tag?}` → `202 {clip, upload?}`. Idempotente pelo `clientTapId` (reenvio responde `200` com o mesmo corte) |
| 🟢 | `POST /v1/clips/:id/uploaded` | o aparelho terminou o upload (`source=device`) |
| 🟢 | `GET /v1/games/:id/clips` | cortes prontos do jogo |
| 🟢 | `GET /v1/clips/:id` | status (`pending → processing → ready \| failed`), URLs de vídeo e miniatura |
| 🟢 | `PATCH /v1/clips/:id` | `{title?, tags?}` |
| 🟢 | `DELETE /v1/clips/:id` | apaga o corte e os arquivos |
| 🟢 | `GET /v1/clips/:id/download` | `302` para o MP4 com `Content-Disposition: attachment`; conta o download |
| 🔵 | `POST /v1/games/:id/viewer-clips` | corte do espectador: `{clientTapId, playheadPdtMs, seconds}` |
| 🔵 | `GET /v1/clips/:id/download?format=vertical` | versão 9:16 (o worker já suporta `vertical: true`) |

## Servidor de mídia (interno)

| | Método e rota | Quem chama |
|---|---|---|
| 🟢 | `POST /internal/media/auth?secret=` | MediaMTX (`authHTTPAddress`): publicar exige a chave; ler um jogo privado exige o PIN |
| 🟢 | `POST /internal/media/ready?secret=&path=` | MediaMTX `runOnReady` → jogo fica `live` |
| 🟢 | `POST /internal/media/notready?secret=&path=` | MediaMTX `runOnNotReady` → só registra (não encerra o jogo) |

## Páginas web (espectador sem login)

| | Rota | Conteúdo |
|---|---|---|
| 🟢 | `/j/:gameId` | live (hls.js), placar atualizado a cada 5 s, cortes, botão do WhatsApp |
| 🟢 | `/k/:clipId` | vídeo + **Baixar vídeo (MP4)** + WhatsApp; tags Open Graph para a prévia no WhatsApp |
| 🟢 | `/c/:handle` | canal: live atual + cortes |

**3 toques até o download:** (1) abrir o link do jogo, (2) tocar no corte, (3) tocar em *Baixar*. Pelo link direto de um corte, são 2 toques.

## Exemplo: o toque

```http
POST /v1/games/Xk2p9aQ1bC3d/clips
Authorization: Bearer eyJ...
Content-Type: application/json

{ "clientTapId": "tap-lz3k9a-8f2kd0x1qa", "tapAtDeviceMs": 1792951234567,
  "clockOffsetMs": -184, "tag": "gol" }
```

```json
{
  "clip": {
    "id": "aB3dE5fG7hJ9",
    "status": "pending",
    "seconds": 30,
    "title": "Gol • Tigres 2 x 1 Leões • 2ºT 23'",
    "pageUrl": "https://lance.app/k/aB3dE5fG7hJ9",
    "downloadUrl": "https://lance.app/v1/clips/aB3dE5fG7hJ9/download"
  },
  "upload": null
}
```
