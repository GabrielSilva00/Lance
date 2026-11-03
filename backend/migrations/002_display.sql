-- O que aparece no vídeo (placar, tempo) e o formato da gravação, por jogo.
ALTER TABLE games ADD COLUMN IF NOT EXISTS display JSONB NOT NULL DEFAULT '{"scoreboard": true, "clock": true}';
ALTER TABLE games ADD COLUMN IF NOT EXISTS orientation TEXT NOT NULL DEFAULT 'landscape'
  CHECK (orientation IN ('landscape', 'portrait'));
