-- Imprest review and evidence.
-- The Imprest Manager (the holder) records each expense with evidence: proof of payment,
-- photos of the items bought and any other supporting document. The Accountant reviews
-- each entry: Approved entries count as spent; Rejected entries carry a reason and the
-- manager can correct and resubmit them (they go back to Pending).
-- Entries recorded before this migration are marked Approved (they were accepted under
-- the old rules, which had no review step).
-- Safe to run more than once.

SET @db := DATABASE();

-- 1. Review status on each expense
SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.columns
    WHERE table_schema = @db AND table_name = 'memo_imprest_expenses' AND column_name = 'status') = 0,
  'ALTER TABLE memo_imprest_expenses
     ADD COLUMN status ENUM(''Pending'',''Approved'',''Rejected'') NOT NULL DEFAULT ''Pending'' AFTER receipt_ref,
     ADD COLUMN reviewed_by INT NULL AFTER status,
     ADD COLUMN reviewed_at TIMESTAMP NULL DEFAULT NULL AFTER reviewed_by,
     ADD COLUMN review_note VARCHAR(500) NULL AFTER reviewed_at,
     ADD COLUMN updated_at TIMESTAMP NULL DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP AFTER recorded_at,
     ADD KEY idx_imprest_expenses_status (status, recorded_at),
     ADD CONSTRAINT fk_imprest_expense_reviewed_by FOREIGN KEY (reviewed_by) REFERENCES memo_system_users(id) ON DELETE SET NULL',
  'SELECT 1');
SET @backfill := IF(
  (SELECT COUNT(*) FROM information_schema.columns
    WHERE table_schema = @db AND table_name = 'memo_imprest_expenses' AND column_name = 'status') = 0,
  1, 0);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- Entries that existed before review was introduced are accepted as they are
-- (only on the run that added the column, so later Pending entries are never touched)
SET @sql := IF(@backfill = 1,
  'UPDATE memo_imprest_expenses SET status = ''Approved'', reviewed_at = recorded_at WHERE status = ''Pending''',
  'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- 2. Evidence files attached to an expense
CREATE TABLE IF NOT EXISTS memo_imprest_expense_files (
  id INT AUTO_INCREMENT PRIMARY KEY,
  expense_id INT NOT NULL,
  kind ENUM('Proof of payment', 'Item photo', 'Other evidence') NOT NULL,
  file_url VARCHAR(500) NOT NULL,
  file_name VARCHAR(255) NOT NULL,
  file_size INT NULL,
  mime_type VARCHAR(120) NULL,
  uploaded_by INT NULL,
  uploaded_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_imprest_expense_files (expense_id, kind),
  CONSTRAINT fk_imprest_file_expense FOREIGN KEY (expense_id) REFERENCES memo_imprest_expenses(id) ON DELETE CASCADE,
  CONSTRAINT fk_imprest_file_uploaded_by FOREIGN KEY (uploaded_by) REFERENCES memo_system_users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
