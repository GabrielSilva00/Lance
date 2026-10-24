-- Lance — esquema inicial (Fase 1 / MVP)
-- Tempos em BIGINT (ms epoch) para casar com o PDT do HLS sem conversões.

CREATE TABLE IF NOT EXISTS users (
  id            TEXT PRIMARY KEY,
  destination   TEXT NOT NULL UNIQUE,          -- e-mail ou telefone E.164
  display_name  TEXT NOT NULL,
  created_at    BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS otp_codes (
  destination   TEXT PRIMARY KEY,
  code_hash     TEXT NOT NULL,
  expires_at    BIGINT NOT NULL,
  attempts      INT NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS channels (
  id                    TEXT PRIMARY KEY,
  owner_id              TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  handle                TEXT NOT NULL UNIQUE,
  name                  TEXT NOT NULL,
  bio                   TEXT NOT NULL DEFAULT '',
  watermark_enabled     BOOLEAN NOT NULL DEFAULT TRUE,
  default_clip_seconds  INT NOT NULL DEFAULT 30 CHECK (default_clip_seconds IN (15, 30, 45, 60)),
  allow_viewer_clips    BOOLEAN NOT NULL DEFAULT FALSE,
  created_at            BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS games (
  id              TEXT PRIMARY KEY,
  channel_id      TEXT NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
  title           TEXT NOT NULL,
  sport           TEXT NOT NULL,
  home_team       JSONB NOT NULL,
  away_team       JSONB NOT NULL,
  visibility      TEXT NOT NULL CHECK (visibility IN ('public', 'unlisted', 'private')),
  pin_hash        TEXT,
  stream_key      TEXT NOT NULL,
  status          TEXT NOT NULL CHECK (status IN ('scheduled', 'live', 'ended')),
  scheduled_at    BIGINT,
  live_started_at BIGINT,
  ended_at        BIGINT,
  scoreboard      JSONB NOT NULL,
  created_at      BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS games_channel_idx ON games (channel_id, created_at DESC);

CREATE TABLE IF NOT EXISTS clips (
  id               TEXT PRIMARY KEY,
  game_id          TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  channel_id       TEXT NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
  created_by       TEXT REFERENCES users(id) ON DELETE SET NULL,
  client_tap_id    TEXT,                          -- idempotência do toque (reenvios com rede ruim)
  origin           TEXT NOT NULL CHECK (origin IN ('recorder', 'viewer')),
  source           TEXT NOT NULL CHECK (source IN ('live', 'device')),
  status           TEXT NOT NULL CHECK (status IN ('pending', 'processing', 'ready', 'failed')),
  seconds          INT NOT NULL,
  window_start_ms  BIGINT NOT NULL,
  window_end_ms    BIGINT NOT NULL,
  tapped_at_ms     BIGINT NOT NULL,
  title            TEXT NOT NULL,
  tags             TEXT[] NOT NULL DEFAULT '{}',
  score_home       INT NOT NULL DEFAULT 0,
  score_away       INT NOT NULL DEFAULT 0,
  game_minute      INT,
  video_key        TEXT,
  thumb_key        TEXT,
  size_bytes       BIGINT,
  duration_sec     REAL,
  error            TEXT,
  ready_at         BIGINT,
  downloads        INT NOT NULL DEFAULT 0,
  created_at       BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS clips_game_idx ON clips (game_id, tapped_at_ms DESC);
CREATE UNIQUE INDEX IF NOT EXISTS clips_client_tap_idx ON clips (game_id, client_tap_id) WHERE client_tap_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS clips_channel_ready_idx ON clips (channel_id, tapped_at_ms DESC) WHERE status = 'ready';

-- Fila de jobs simples no próprio Postgres (SELECT ... FOR UPDATE SKIP LOCKED).
CREATE TABLE IF NOT EXISTS jobs (
  id          BIGSERIAL PRIMARY KEY,
  name        TEXT NOT NULL,
  payload     JSONB NOT NULL,
  status      TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'running', 'done', 'failed')),
  attempts    INT NOT NULL DEFAULT 0,
  run_after   BIGINT NOT NULL,
  last_error  TEXT,
  created_at  BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS jobs_ready_idx ON jobs (run_after) WHERE status = 'queued';
