-- Quem grava pode tirar jogos encerrados da própria lista (os cortes continuam).
ALTER TABLE games ADD COLUMN IF NOT EXISTS hidden BOOLEAN NOT NULL DEFAULT FALSE;
