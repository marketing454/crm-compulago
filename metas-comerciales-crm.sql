-- El destinatario 0 identifica la meta general del equipo.
CREATE TABLE IF NOT EXISTS crm_metas_comerciales (
  destinatario_id INT UNSIGNED NOT NULL PRIMARY KEY,
  monto DECIMAL(15,2) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
