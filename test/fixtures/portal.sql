-- Esquema mínimo para probar el portal con datos ficticios en una base aislada.
CREATE TABLE usuarios (
  id INT PRIMARY KEY,
  nombre VARCHAR(200) NOT NULL,
  email VARCHAR(254) NOT NULL UNIQUE,
  password VARCHAR(255) NOT NULL,
  rol VARCHAR(20) NOT NULL,
  nivel VARCHAR(20),
  ventas_h1 DECIMAL(15,2),
  ventas_h2 DECIMAL(15,2),
  agente_id INT
);

CREATE TABLE tickets (
  id INT PRIMARY KEY,
  usuario_id INT NOT NULL,
  soporte_id INT,
  asunto VARCHAR(255) NOT NULL,
  descripcion TEXT NOT NULL,
  estado VARCHAR(20) NOT NULL,
  creado_en DATETIME NOT NULL,
  actualizado_en DATETIME
);

CREATE TABLE beneficios (
  id INT PRIMARY KEY,
  nombre VARCHAR(200) NOT NULL,
  descripcion TEXT
);

CREATE TABLE beneficios_nivel (
  beneficio_id INT NOT NULL,
  nivel VARCHAR(20) NOT NULL,
  PRIMARY KEY (beneficio_id, nivel)
);

CREATE TABLE usuario_beneficios (
  beneficio_id INT NOT NULL,
  usuario_id INT NOT NULL,
  PRIMARY KEY (beneficio_id, usuario_id)
);

CREATE TABLE audit_logs (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT,
  event_type VARCHAR(30),
  description VARCHAR(255),
  ip_address VARCHAR(45)
);

INSERT INTO tickets VALUES
  (101, 1, 3, 'Consulta de garantía', 'Necesito confirmar la cobertura de un equipo.', 'ABIERTO', '2026-12-10 10:00:00', '2026-12-14 08:00:00'),
  (102, 1, 3, 'Instalación de estación de trabajo', 'El equipo quedó instalado y validado.', 'CERRADO', '2026-12-08 09:00:00', '2026-12-09 14:00:00'),
  (103, 4, NULL, 'Actualización de periféricos', 'Consulta de un segundo cliente de prueba.', 'ABIERTO', '2026-12-12 11:00:00', NULL);

INSERT INTO beneficios VALUES
  (1, 'Soporte prioritario', 'Atención preferente para tus solicitudes.'),
  (2, 'Asesor dedicado', 'Acompañamiento para tus compras y proyectos.');
INSERT INTO beneficios_nivel VALUES (1, 'ORO');
INSERT INTO usuario_beneficios VALUES (2, 1);
