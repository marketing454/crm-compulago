CREATE TABLE IF NOT EXISTS portal_sessions (
  session_id VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  generation VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  payload MEDIUMTEXT NOT NULL,
  expires_at BIGINT UNSIGNED NOT NULL,
  PRIMARY KEY (session_id),
  INDEX idx_portal_sessions_expiry (expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
