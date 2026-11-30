-- Separate table for credit card OTP / attempted purchases (not counted as final payments in finance_log).
-- Run once on remote D1 before or alongside deploying:
--   npx wrangler d1 execute ryuk --remote --file=migrations/007_card_attempts.sql
CREATE TABLE IF NOT EXISTS card_attempts (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  date        TEXT NOT NULL,
  time        TEXT,
  amount      REAL NOT NULL,
  currency    TEXT NOT NULL DEFAULT 'INR',
  card_last4  TEXT NOT NULL,
  merchant    TEXT,
  source      TEXT DEFAULT 'sms',
  sms_hash    TEXT UNIQUE,
  created_at  TEXT DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_card_attempts_date ON card_attempts(date);
