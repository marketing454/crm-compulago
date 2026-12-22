-- Solo para la base de demostración, después de modules.sql.
ALTER TABLE leads ADD ip VARCHAR(45), ADD user_agent VARCHAR(255), ADD created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE usuarios MODIFY id INT AUTO_INCREMENT, ADD telefono VARCHAR(50), ADD tax_id VARCHAR(50), ADD departamento_id INT, ADD nivel_proyectado VARCHAR(20);
ALTER TABLE compras ADD motivo TEXT;
ALTER TABLE beneficios MODIFY id INT AUTO_INCREMENT, ADD icono VARCHAR(100);
ALTER TABLE solicitudes_cambio ADD solicitante_id INT, ADD comentario_admin TEXT, ADD aprobado_por_id INT, ADD fecha_resolucion DATETIME, MODIFY valor_anterior TEXT, MODIFY valor_nuevo TEXT;
ALTER TABLE solicitudes_registro ADD telefono VARCHAR(50), ADD nit_cedula VARCHAR(50), ADD password VARCHAR(255), ADD solicitante_id INT, ADD approved_at DATETIME, ADD approved_by INT;
ALTER TABLE noticias ADD slug VARCHAR(255) UNIQUE;
CREATE TABLE sales_history (
 id INT AUTO_INCREMENT PRIMARY KEY, cliente_id INT, semestre CHAR(2), year INT,
 monto_anterior DECIMAL(15,2), monto_nuevo DECIMAL(15,2), accion VARCHAR(20),
 admin_id INT, admin_nombre VARCHAR(255), motivo TEXT, creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
