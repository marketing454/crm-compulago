-- Extensión de la base local de demostración, después de portal.sql.
ALTER TABLE tickets MODIFY id INT AUTO_INCREMENT, ADD COLUMN categoria VARCHAR(100) DEFAULT 'OTROS';
ALTER TABLE audit_logs ADD COLUMN created_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP;
CREATE TABLE ticket_seguimiento (id INT AUTO_INCREMENT PRIMARY KEY, ticket_id INT, usuario_id INT, contenido TEXT, creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE departamentos (id INT AUTO_INCREMENT PRIMARY KEY, nombre VARCHAR(120));
CREATE TABLE leads (id INT AUTO_INCREMENT PRIMARY KEY, empresa VARCHAR(180), nit VARCHAR(30), email VARCHAR(254), telefono VARCHAR(40), mensaje TEXT);
CREATE TABLE solicitudes_registro (id INT AUTO_INCREMENT PRIMARY KEY, nombre_empresa VARCHAR(180), email VARCHAR(254), rol_solicitado VARCHAR(20), estado VARCHAR(20));
CREATE TABLE solicitudes_cambio (id INT AUTO_INCREMENT PRIMARY KEY, usuario_id INT, tipo_cambio VARCHAR(80), valor_anterior VARCHAR(120), valor_nuevo VARCHAR(120), estado VARCHAR(20));
CREATE TABLE noticias (id INT AUTO_INCREMENT PRIMARY KEY, titulo VARCHAR(180), categoria VARCHAR(80), resumen TEXT, contenido TEXT, estado VARCHAR(20));
CREATE TABLE compras (id INT AUTO_INCREMENT PRIMARY KEY, cliente_id INT, agente_id INT, semestre CHAR(2), year INT, tipo_linea VARCHAR(100), fecha_compra DATE, numero_factura VARCHAR(100), monto DECIMAL(15,2), estado VARCHAR(20) DEFAULT 'COMPLETADA');
INSERT INTO departamentos(nombre) VALUES ('Soporte técnico'),('Servicio al cliente');
INSERT INTO noticias(titulo,categoria,resumen,contenido,estado) VALUES ('Consulta tu avance semestral','Programa VIP','El panel muestra las compras de cada semestre.','Selecciona el semestre en tu panel para consultar tus compras y la meta de tu siguiente nivel.','publicado');
INSERT INTO compras(cliente_id,agente_id,semestre,year,tipo_linea,fecha_compra,numero_factura,monto)
SELECT 1,3,IF(m<=6,'H1','H2'),YEAR(CURDATE()),'Tecnología',DATE_ADD(MAKEDATE(YEAR(CURDATE()),1),INTERVAL (m-1) MONTH),CONCAT('DEMO-',m),total*1000000
FROM (SELECT 1 m,12 total UNION SELECT 2,18 UNION SELECT 3,14 UNION SELECT 4,32 UNION SELECT 5,24 UNION SELECT 6,35 UNION SELECT 7,15 UNION SELECT 8,24 UNION SELECT 9,17 UNION SELECT 10,30 UNION SELECT 11,26 UNION SELECT 12,38) entries;
