-- Attachments on memo replies.
-- Files are stored by the upload server (or public/uploads); this table keeps their
-- metadata. A reply's attachments are visible to exactly the people who can see the
-- reply (its author and its To / CC / BCC recipients). Forwarding a reply copies the
-- rows for the files the sender chose to keep, so the files are not uploaded twice.
-- Safe to run more than once.

CREATE TABLE IF NOT EXISTS memo_reply_attachments (
  id INT AUTO_INCREMENT PRIMARY KEY,
  reply_id INT NOT NULL,
  file_url VARCHAR(500) NOT NULL,
  file_name VARCHAR(255) NOT NULL,
  file_size INT NULL,
  mime_type VARCHAR(120) NULL,
  uploaded_by INT NULL,
  uploaded_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_memo_reply_attachments_reply (reply_id),
  CONSTRAINT fk_memo_reply_attachment_reply FOREIGN KEY (reply_id) REFERENCES memo_replies(id) ON DELETE CASCADE,
  CONSTRAINT fk_memo_reply_attachment_uploaded_by FOREIGN KEY (uploaded_by) REFERENCES memo_system_users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
