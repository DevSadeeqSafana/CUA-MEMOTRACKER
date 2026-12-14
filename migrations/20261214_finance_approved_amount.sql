-- Send to Accountant: the approver states how much of the requested amount is approved,
-- and may add a remark for the Accountant. Often only part of a request is approved.
-- - requested_amount: the memo's budget total when it was sent (NULL if the memo had none)
-- - approved_amount:  what the approver approved; also becomes the total owed (total_amount)
-- - approval_remark:  the approver's note to the Accountant
-- - sent_by / sent_at: who sent it to the Accountant, and when
-- Safe to run more than once.

SET @db := DATABASE();

SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.columns
    WHERE table_schema = @db AND table_name = 'memo_finance_processing' AND column_name = 'approved_amount') = 0,
  'ALTER TABLE memo_finance_processing
     ADD COLUMN requested_amount DECIMAL(15,2) NULL,
     ADD COLUMN approved_amount DECIMAL(15,2) NULL,
     ADD COLUMN approval_remark TEXT NULL,
     ADD COLUMN sent_by INT NULL,
     ADD COLUMN sent_at TIMESTAMP NULL DEFAULT NULL,
     ADD CONSTRAINT fk_finance_sent_by FOREIGN KEY (sent_by) REFERENCES memo_system_users(id) ON DELETE SET NULL',
  'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
