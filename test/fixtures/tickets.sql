-- Extiende el esquema de demostración después de operations.sql.
ALTER TABLE tickets ADD departamento_id INT, ADD evidencia TEXT;
CREATE TABLE ticket_seguimiento_adjuntos (
 id INT AUTO_INCREMENT PRIMARY KEY, seguimiento_id INT NOT NULL,
 filename VARCHAR(255) NOT NULL, original_name VARCHAR(255), mime VARCHAR(100),
 size INT, creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP, INDEX(seguimiento_id)
);
CREATE TABLE respuestas_rapidas (
 id INT AUTO_INCREMENT PRIMARY KEY, user_id INT NOT NULL, nombre VARCHAR(120) NOT NULL,
 contenido TEXT NOT NULL, is_global TINYINT(1) DEFAULT 0
);
CREATE TABLE notificaciones (
 id INT AUTO_INCREMENT PRIMARY KEY,usuario_id INT NOT NULL,mensaje TEXT,leido TINYINT DEFAULT 0,
 creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP, INDEX(usuario_id,leido)
);
