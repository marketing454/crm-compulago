ALTER TABLE usuarios
  ADD COLUMN IF NOT EXISTS nombre_empresa VARCHAR(180) NULL,
  ADD COLUMN IF NOT EXISTS tipo_empresa VARCHAR(40) NULL,
  ADD COLUMN IF NOT EXISTS segmento_vertical VARCHAR(40) NULL,
  ADD COLUMN IF NOT EXISTS fuente_contacto VARCHAR(100) NULL,
  ADD COLUMN IF NOT EXISTS tipo_cuenta VARCHAR(40) NULL,
  ADD COLUMN IF NOT EXISTS etiquetas VARCHAR(500) NULL;

CREATE TABLE IF NOT EXISTS cuenta_contactos (
  id INT AUTO_INCREMENT PRIMARY KEY,
  cuenta_id INT NOT NULL,
  nombre VARCHAR(150) NOT NULL,
  telefono VARCHAR(50) NULL,
  correo VARCHAR(254) NULL,
  cargo VARCHAR(80) NULL,
  creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_cc_cuenta (cuenta_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- El correo de ingreso pertenece al usuario. El correo comercial se guarda en cuenta_contactos.
ALTER TABLE usuarios
  MODIFY COLUMN email VARCHAR(254) NULL,
  ADD COLUMN IF NOT EXISTS documento_cuenta VARCHAR(15) GENERATED ALWAYS AS (
    CASE WHEN rol = 'CLIENTE'
      AND REPLACE(REPLACE(tax_id, '.', ''), ' ', '') REGEXP '^[0-9]{1,15}(-[0-9])?$'
    THEN SUBSTRING_INDEX(REPLACE(REPLACE(tax_id, '.', ''), ' ', ''), '-', 1) END
  ) STORED,
  ADD UNIQUE INDEX IF NOT EXISTS uq_cuenta_documento (documento_cuenta);
