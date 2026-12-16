-- Attachments: who uploaded each file, and why it was added after the memo was sent.
-- The application has used these two columns for a while (memo page, memo PDF and every
-- attachment insert), but no migration created them, so databases restored from an older
-- dump fail with "Unknown column 'a.uploaded_by'". Existing rows keep NULL (the page then
-- shows no uploader name).
-- Safe to run more than once: each step is skipped where it already exists.

SET @db := DATABASE();

-- 1. uploaded_by: the user who added the file
SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.columns
    WHERE table_schema = @db AND table_name = 'attachments' AND column_name = 'uploaded_by') = 0,
  'ALTER TABLE attachments ADD COLUMN uploaded_by INT NULL AFTER file_size',
  'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.statistics
    WHERE table_schema = @db AND table_name = 'attachments' AND column_name = 'uploaded_by') = 0,
  'ALTER TABLE attachments ADD KEY idx_attachments_uploaded_by (uploaded_by)',
  'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.key_column_usage
    WHERE table_schema = @db AND table_name = 'attachments' AND column_name = 'uploaded_by'
      AND referenced_table_name IS NOT NULL) = 0,
  'ALTER TABLE attachments ADD CONSTRAINT fk_attachments_uploaded_by FOREIGN KEY (uploaded_by) REFERENCES memo_system_users(id) ON DELETE SET NULL',
  'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- 2. reason: why a file was added to a memo that was already sent
SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.columns
    WHERE table_schema = @db AND table_name = 'attachments' AND column_name = 'reason') = 0,
  'ALTER TABLE attachments ADD COLUMN reason TEXT NULL',
  'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
