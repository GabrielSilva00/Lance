-- Planos (grátis/pro/time), jogo avulso, expiração dos cortes do grátis e pagamentos Pix.
ALTER TABLE channels ADD COLUMN IF NOT EXISTS plan TEXT NOT NULL DEFAULT 'free' CHECK (plan IN ('free', 'pro', 'team'));
ALTER TABLE channels ADD COLUMN IF NOT EXISTS plan_expires_at BIGINT;
ALTER TABLE channels ADD COLUMN IF NOT EXISTS game_credits INT NOT NULL DEFAULT 0;

ALTER TABLE games ADD COLUMN IF NOT EXISTS pass BOOLEAN NOT NULL DEFAULT FALSE;
CREATE INDEX IF NOT EXISTS games_channel_created_idx ON games (channel_id, created_at);

ALTER TABLE clips ADD COLUMN IF NOT EXISTS expires_at BIGINT;
CREATE INDEX IF NOT EXISTS clips_expires_idx ON clips (expires_at) WHERE expires_at IS NOT NULL;

CREATE TABLE IF NOT EXISTS payments (
  id               TEXT PRIMARY KEY,
  channel_id       TEXT NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
  user_id          TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  product          TEXT NOT NULL,
  game_id          TEXT REFERENCES games(id) ON DELETE SET NULL,
  amount_cents     INT NOT NULL,
  status           TEXT NOT NULL CHECK (status IN ('pending', 'approved', 'rejected', 'cancelled', 'expired')),
  provider         TEXT NOT NULL,
  provider_id      TEXT,
  pix_copy_paste   TEXT,
  pix_qr_base64    TEXT,
  expires_at       BIGINT NOT NULL,
  approved_at      BIGINT,
  fulfilled        BOOLEAN NOT NULL DEFAULT FALSE,
  created_at       BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS payments_channel_idx ON payments (channel_id, created_at DESC);
