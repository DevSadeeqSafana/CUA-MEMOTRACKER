-- Vendors move from the memo to each requisition item, and to each payment voucher.
-- A memo can now pay several vendors: each line item names who supplies it, and the
-- Accountant records a payee on every payment voucher.
-- memos.vendor_id stays (read-only) for older memos; nothing writes it any more.
-- Safe to run more than once.

SET @db := DATABASE();

-- 1. Vendor on each requisition item
SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.columns
    WHERE table_schema = @db AND table_name = 'memo_budget_items' AND column_name = 'vendor_id') = 0,
  'ALTER TABLE memo_budget_items ADD COLUMN vendor_id INT NULL, ADD KEY idx_budget_items_vendor (vendor_id), ADD CONSTRAINT fk_budget_items_vendor FOREIGN KEY (vendor_id) REFERENCES inventory_vendor(vendor_id) ON DELETE SET NULL',
  'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- 2. Payee on each payment voucher
SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.columns
    WHERE table_schema = @db AND table_name = 'memo_finance_payments' AND column_name = 'vendor_id') = 0,
  'ALTER TABLE memo_finance_payments ADD COLUMN vendor_id INT NULL AFTER processing_id, ADD KEY idx_finance_payments_vendor (vendor_id), ADD CONSTRAINT fk_finance_payments_vendor FOREIGN KEY (vendor_id) REFERENCES inventory_vendor(vendor_id) ON DELETE SET NULL',
  'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.columns
    WHERE table_schema = @db AND table_name = 'memo_finance_payments' AND column_name = 'payee_name') = 0,
  'ALTER TABLE memo_finance_payments ADD COLUMN payee_name VARCHAR(200) NULL AFTER vendor_id',
  'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- 3. Backfill: items take the memo's vendor
UPDATE memo_budget_items bi
  JOIN memos m ON m.id = bi.memo_id
   SET bi.vendor_id = m.vendor_id
 WHERE bi.vendor_id IS NULL AND m.vendor_id IS NOT NULL;

-- 4. Backfill: existing payments take the memo's payee
UPDATE memo_finance_payments p
  JOIN memo_finance_processing fp ON fp.id = p.processing_id
  JOIN memos m ON m.id = fp.memo_id
   SET p.vendor_id = COALESCE(fp.vendor_id, m.vendor_id),
       p.payee_name = COALESCE(p.payee_name, fp.payee_name)
 WHERE p.vendor_id IS NULL AND p.payee_name IS NULL;
