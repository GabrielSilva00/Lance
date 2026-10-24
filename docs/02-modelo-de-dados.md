# 2. Modelo de dados

O SQL executável está em [`backend/migrations/001_init.sql`](../backend/migrations/001_init.sql). Os tempos ficam em `BIGINT` (milissegundos desde a epoch) para casar com o PDT do HLS sem conversões.

```mermaid
erDiagram
  users ||--|| channels : "é dono de"
  channels ||--o{ games : tem
  games ||--o{ clips : tem
  users ||--o{ clips : "criou"
  users {
    text id PK
    text destination UK "e-mail ou +55..."
    text display_name
  }
  channels {
    text id PK
    text owner_id FK
    text handle UK
    bool watermark_enabled
    int default_clip_seconds "15|30|45|60"
    bool allow_viewer_clips "fase 2"
  }
  games {
    text id PK
    text channel_id FK
    text sport
    jsonb home_team
    jsonb away_team
    text visibility "public|unlisted|private"
    text pin_hash
    text stream_key
    text status "scheduled|live|ended"
    bigint live_started_at
    jsonb scoreboard
  }
  clips {
    text id PK
    text game_id FK
    text client_tap_id "único por jogo"
    text origin "recorder|viewer"
    text source "live|device"
    text status "pending|processing|ready|failed"
    bigint window_start_ms
    bigint window_end_ms
    bigint tapped_at_ms
    text title
    text_arr tags
    text video_key
    int downloads
  }
  jobs {
    bigserial id PK
    text name
    jsonb payload
    text status
    int attempts
    bigint run_after
  }
```

## Fase 1 (implementado)

| Tabela | Observações |
|---|---|
| `users` | `destination` é o login (sem senha) |
| `otp_codes` | código guardado só como hash, com expiração e contador de tentativas |
| `channels` | criado automaticamente no primeiro login; `handle` gerado a partir do nome |
| `games` | `scoreboard` em JSONB: `{home, away, period, clockRunning, clockElapsedMs, clockUpdatedAtMs}` |
| `clips` | índice único `(game_id, client_tap_id)` garante a idempotência do toque |
| `jobs` | fila de trabalho com `SKIP LOCKED` |

## Próximas fases (planejado)

| Tabela | Fase | Para quê |
|---|---|---|
| `game_events` | 2 | marcações (gol, falta, cartão) com tempo do jogo e PDT; sugerem cortes e montam o resumo |
| `library_items` | 2 | biblioteca pessoal do espectador (cortes salvos) |
| `follows` | 2 | seguir canal ou time; alvo das notificações |
| `push_tokens` | 2 | tokens de notificação por aparelho |
| `chat_messages`, `reactions`, `polls` | 2 | live interativa (com Redis para tempo real) |
| `recordings`, `recording_parts` | 2 | upload multipart da gravação completa e preenchimento de buracos da live |
| `camera_angles` | 3 | vários celulares no mesmo jogo |
| `leagues`, `teams`, `players`, `rosters`, `fixtures` | 3 | ligas, tabela, artilharia, escalações |
| `sponsors`, `sponsor_impressions` | 3 | banners e relatório de exibições |
| `subscriptions`, `payments` | 3 | Pix, assinatura de canal, doações |
| `reports`, `consents`, `takedowns` | 2–3 | LGPD: denúncia, consentimento de responsáveis, remoção a pedido |
