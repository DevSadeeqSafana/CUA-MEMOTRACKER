-- Buzzes: reminders anyone on a memo's route (creator, approvers, recipients, people it was
-- forwarded to, the Accountant) sends to the person the memo is waiting on. One row per buzz.
-- seen_at is set when the buzzed person closes the buzz window or opens the memo from it.
-- A sender may buzz the same person on the same memo once every 24 hours (enforced in
-- src/lib/buzz.ts). Safe to run more than once.

CREATE TABLE IF NOT EXISTS memo_buzzes (
  id INT AUTO_INCREMENT PRIMARY KEY,
  memo_id INT NOT NULL,
  from_user_id INT NOT NULL,
  to_user_id INT NOT NULL,
  stage VARCHAR(30) NOT NULL,              -- Approval | Accountant | Acknowledgement | Consultation
  note VARCHAR(280) NULL,                  -- optional short message from the sender
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  seen_at TIMESTAMP NULL DEFAULT NULL,
  KEY idx_buzz_target (to_user_id, seen_at),
  KEY idx_buzz_memo (memo_id, to_user_id, from_user_id, created_at),
  CONSTRAINT fk_buzz_memo FOREIGN KEY (memo_id) REFERENCES memos(id) ON DELETE CASCADE,
  CONSTRAINT fk_buzz_from FOREIGN KEY (from_user_id) REFERENCES memo_system_users(id) ON DELETE CASCADE,
  CONSTRAINT fk_buzz_to FOREIGN KEY (to_user_id) REFERENCES memo_system_users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
