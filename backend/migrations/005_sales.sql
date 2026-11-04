-- Venda de cortes (Pro): prévia protegida e compra por Pix de quem assiste.
ALTER TABLE channels ADD COLUMN IF NOT EXISTS sell_clips BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE channels ADD COLUMN IF NOT EXISTS clip_price_cents INT NOT NULL DEFAULT 500;

ALTER TABLE clips ADD COLUMN IF NOT EXISTS preview_key TEXT;
ALTER TABLE clips ADD COLUMN IF NOT EXISTS price_cents INT;

CREATE TABLE IF NOT EXISTS clip_sales (
  id                TEXT PRIMARY KEY,
  clip_id           TEXT REFERENCES clips(id) ON DELETE SET NULL,
  channel_id        TEXT NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
  amount_cents      INT NOT NULL,
  fee_cents         INT NOT NULL,
  status            TEXT NOT NULL CHECK (status IN ('pending', 'approved', 'rejected', 'cancelled', 'expired')),
  provider          TEXT NOT NULL,
  provider_id       TEXT,
  pix_copy_paste    TEXT,
  pix_qr_base64     TEXT,
  buyer_token_hash  TEXT NOT NULL,
  expires_at        BIGINT NOT NULL,
  approved_at       BIGINT,
  created_at        BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS clip_sales_channel_idx ON clip_sales (channel_id, created_at DESC);
