-- La meta del equipo se calcula a partir de las metas individuales.
CREATE TABLE IF NOT EXISTS crm_metas_comerciales (
  destinatario_id INT UNSIGNED NOT NULL PRIMARY KEY,
  monto DECIMAL(15,2) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
