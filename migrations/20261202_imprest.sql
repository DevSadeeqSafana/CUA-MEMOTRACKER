-- Imprest: money advanced to a staff member (e.g. hostel staff) for small expenses.
-- The Accountant marks a finance memo as imprest while processing it. The holder
-- (the staff member who raised the memo) then records each expense against the money
-- released to them ("retirement entries"). The amount given is what the Accountant
-- paid on the memo (memo_finance_payments), so it is not stored twice.
-- Safe to run more than once.

-- 1. One row per memo marked as imprest
CREATE TABLE IF NOT EXISTS memo_imprests (
  id INT AUTO_INCREMENT PRIMARY KEY,
  memo_id INT NOT NULL,
  processing_id INT NOT NULL,
  holder_id INT NOT NULL,
  marked_by INT NOT NULL,
  marked_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_imprest_memo (memo_id),
  UNIQUE KEY uq_imprest_processing (processing_id),
  KEY idx_imprest_holder (holder_id),
  CONSTRAINT fk_imprest_memo FOREIGN KEY (memo_id) REFERENCES memos(id) ON DELETE CASCADE,
  CONSTRAINT fk_imprest_processing FOREIGN KEY (processing_id) REFERENCES memo_finance_processing(id) ON DELETE CASCADE,
  CONSTRAINT fk_imprest_holder FOREIGN KEY (holder_id) REFERENCES memo_system_users(id),
  CONSTRAINT fk_imprest_marked_by FOREIGN KEY (marked_by) REFERENCES memo_system_users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- 2. Retirement entries: each expense the holder pays out of the imprest
CREATE TABLE IF NOT EXISTS memo_imprest_expenses (
  id INT AUTO_INCREMENT PRIMARY KEY,
  imprest_id INT NOT NULL,
  expense_date DATE NOT NULL,
  category VARCHAR(60) NOT NULL,
  description VARCHAR(500) NOT NULL,
  amount DECIMAL(15,2) NOT NULL,
  receipt_ref VARCHAR(100) NULL,
  recorded_by INT NOT NULL,
  recorded_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_imprest_expenses (imprest_id, expense_date),
  CONSTRAINT fk_imprest_expense_imprest FOREIGN KEY (imprest_id) REFERENCES memo_imprests(id) ON DELETE CASCADE,
  CONSTRAINT fk_imprest_expense_recorded_by FOREIGN KEY (recorded_by) REFERENCES memo_system_users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
