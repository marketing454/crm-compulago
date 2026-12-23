CREATE TABLE IF NOT EXISTS oportunidades (
  id INT AUTO_INCREMENT PRIMARY KEY,
  asesor_id INT NULL,
  asesor_nombre VARCHAR(150) NULL,
  tienda VARCHAR(120) NULL,
  cliente_id INT NULL,
  nit_cc VARCHAR(50) NOT NULL,
  razon_social VARCHAR(180) NOT NULL,
  contacto VARCHAR(150) NOT NULL,
  telefono VARCHAR(50) NOT NULL,
  correo VARCHAR(254) NOT NULL,
  perfil VARCHAR(40) NULL,
  lineas_solucion VARCHAR(500) NOT NULL,
  descripcion TEXT NOT NULL,
  fecha_cierre DATE NULL,
  estado VARCHAR(30) NOT NULL DEFAULT 'NUEVA',
  creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  actualizado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_op_asesor (asesor_id),
  INDEX idx_op_cliente (cliente_id),
  INDEX idx_op_cierre (fecha_cierre),
  INDEX idx_op_estado (estado)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

ALTER TABLE oportunidades
  MODIFY COLUMN asesor_id INT NULL,
  ADD COLUMN IF NOT EXISTS asesor_nombre VARCHAR(150) NULL AFTER asesor_id,
  ADD COLUMN IF NOT EXISTS tienda VARCHAR(120) NULL AFTER asesor_nombre;

ALTER TABLE oportunidades
  ADD COLUMN IF NOT EXISTS valor_estimado DECIMAL(15,2) NOT NULL DEFAULT 0 AFTER descripcion,
  ADD COLUMN IF NOT EXISTS probabilidad VARCHAR(20) NULL AFTER valor_estimado,
  ADD COLUMN IF NOT EXISTS orden_compra VARCHAR(80) NULL,
  ADD COLUMN IF NOT EXISTS orden_ensamble VARCHAR(80) NULL,
  ADD COLUMN IF NOT EXISTS fecha_facturacion DATE NULL,
  ADD COLUMN IF NOT EXISTS numero_factura VARCHAR(80) NULL;
