CREATE TABLE IF NOT EXISTS crm_perfil_visibilidad (
  perfil VARCHAR(20) NOT NULL PRIMARY KEY,
  secciones_ocultas JSON NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
