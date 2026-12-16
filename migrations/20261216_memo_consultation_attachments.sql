-- Attachments on consultation messages (Forward memo for consultation, and responses).
-- Files are stored by the upload server (or public/uploads); this table keeps their
-- metadata. Forwarding to several people creates one consultation row per person, and
-- each row gets its own copy of the attachment rows (the files themselves are stored once).
-- Safe to run more than once.

CREATE TABLE IF NOT EXISTS memo_consultation_attachments (
  id INT AUTO_INCREMENT PRIMARY KEY,
  consultation_id INT NOT NULL,
  file_url VARCHAR(500) NOT NULL,
  file_name VARCHAR(255) NOT NULL,
  file_size INT NULL,
  mime_type VARCHAR(120) NULL,
  uploaded_by INT NULL,
  uploaded_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_memo_consultation_attachments (consultation_id),
  CONSTRAINT fk_memo_consultation_attachment FOREIGN KEY (consultation_id) REFERENCES memo_consultations(id) ON DELETE CASCADE,
  CONSTRAINT fk_memo_consultation_attachment_uploaded_by FOREIGN KEY (uploaded_by) REFERENCES memo_system_users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
