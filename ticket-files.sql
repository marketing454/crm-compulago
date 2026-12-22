-- Archivos incorporados por PLP 2.0. Los archivos PHP anteriores se leen desde uploads.
CREATE TABLE IF NOT EXISTS ticket_archivos (
 filename VARCHAR(100) PRIMARY KEY,
 ticket_id INT NOT NULL,
 original_name VARCHAR(255) NOT NULL,
 contenido MEDIUMBLOB NOT NULL,
 INDEX(ticket_id),
 FOREIGN KEY (ticket_id) REFERENCES tickets(id) ON DELETE CASCADE
);
