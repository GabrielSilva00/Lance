-- Só gravar (vídeo no celular + cortes) ou gravar e transmitir ao vivo.
ALTER TABLE games ADD COLUMN IF NOT EXISTS mode TEXT NOT NULL DEFAULT 'record'
  CHECK (mode IN ('record', 'live'));
