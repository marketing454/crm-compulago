-- La autoría se registra al crear y se conserva aunque cambie el asesor.
ALTER TABLE usuarios
  ADD COLUMN IF NOT EXISTS cuenta_creada_por INT NULL,
  ADD INDEX IF NOT EXISTS idx_usuarios_cuenta_autor (cuenta_creada_por, rol);

ALTER TABLE oportunidades
  ADD COLUMN IF NOT EXISTS creada_por INT NULL,
  ADD INDEX IF NOT EXISTS idx_oportunidades_autor (creada_por);
