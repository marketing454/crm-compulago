ALTER TABLE oportunidades
  ADD COLUMN IF NOT EXISTS orden_ensamble VARCHAR(80) NULL AFTER orden_compra;
