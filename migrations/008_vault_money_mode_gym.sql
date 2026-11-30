-- Vault (encryption for money and health), Telegram /money mode, and the Gym exercise library.
-- Run ONCE on the remote database, BEFORE deploying the bot and the dashboard:
--   npx wrangler d1 execute ryuk --remote --file=migrations/008_vault_money_mode_gym.sql
-- The CREATE/INSERT part is safe to repeat. The three ALTERs at the end are not: on a second run they fail with
-- "duplicate column", which is harmless (everything before them has already been applied).

-- ================= Vault: encryption keys for money and health (src/vault.ts, docs/SECURITY.md) =================
-- Only the PUBLIC key is usable by the Workers. The private key is stored wrapped twice: with a key derived from
-- the owner's passphrase (PBKDF2-SHA256, 600k) and with the one-time recovery key. Neither secret is ever sent here.
CREATE TABLE IF NOT EXISTS vault (
  id                INTEGER PRIMARY KEY CHECK (id = 1),
  public_key        TEXT NOT NULL,            -- P-256 public key, raw, base64url
  wrapped_pass      TEXT NOT NULL,            -- JSON {kdf, iter, salt, iv, ct}: private key under the passphrase
  wrapped_recovery  TEXT NOT NULL,            -- JSON {kdf, salt, iv, ct}: private key under the recovery key
  created_at        TEXT DEFAULT (datetime('now')),
  updated_at        TEXT
);

-- ================= Telegram modes (/money) =================
CREATE TABLE IF NOT EXISTS chat_mode (
  id       INTEGER PRIMARY KEY CHECK (id = 1),
  mode     TEXT NOT NULL,                     -- money
  since    TEXT NOT NULL,
  last_at  TEXT NOT NULL                      -- idle 15 min → the mode ends by itself
);

-- ================= Gym: your exercise library for one-tap logging (sets land in `strength`) =================
CREATE TABLE IF NOT EXISTS exercises (
  id                 INTEGER PRIMARY KEY,
  name               TEXT NOT NULL UNIQUE COLLATE NOCASE,
  muscle_group       TEXT NOT NULL,           -- back | legs | shoulders | chest | arms | core | full_body
  equipment          TEXT,                    -- barbell | dumbbell | machine | cable | bodyweight | kettlebell | band | other
  default_weight_kg  REAL,
  default_reps       INTEGER,
  goal_weight_kg     REAL,                    -- your target top set
  goal_reps          INTEGER,
  position           INTEGER,
  archived           INTEGER NOT NULL DEFAULT 0,
  created_at         TEXT DEFAULT (datetime('now'))
);
INSERT OR IGNORE INTO exercises (name, muscle_group, equipment, default_weight_kg, default_reps, position) VALUES
  ('Lat pulldown', 'back', 'cable', 45, 10, 10), ('Pull-up', 'back', 'bodyweight', NULL, 8, 11),
  ('Seated cable row', 'back', 'cable', 45, 10, 12), ('Barbell row', 'back', 'barbell', 50, 8, 13),
  ('One-arm dumbbell row', 'back', 'dumbbell', 20, 10, 14), ('T-bar row', 'back', 'machine', 40, 8, 15),
  ('Straight-arm pulldown', 'back', 'cable', 25, 12, 16), ('Deadlift', 'back', 'barbell', 80, 5, 17),
  ('Back extension', 'back', 'bodyweight', NULL, 12, 18),
  ('Barbell squat', 'legs', 'barbell', 70, 8, 20), ('Leg press', 'legs', 'machine', 120, 10, 21),
  ('Romanian deadlift', 'legs', 'barbell', 60, 8, 22), ('Leg extension', 'legs', 'machine', 35, 12, 23),
  ('Lying leg curl', 'legs', 'machine', 30, 12, 24), ('Bulgarian split squat', 'legs', 'dumbbell', 12, 10, 25),
  ('Walking lunge', 'legs', 'dumbbell', 12, 12, 26), ('Hip thrust', 'legs', 'barbell', 60, 10, 27),
  ('Standing calf raise', 'legs', 'machine', 40, 15, 28),
  ('Overhead press', 'shoulders', 'barbell', 35, 8, 30), ('Seated dumbbell press', 'shoulders', 'dumbbell', 16, 10, 31),
  ('Lateral raise', 'shoulders', 'dumbbell', 8, 15, 32), ('Cable lateral raise', 'shoulders', 'cable', 7.5, 15, 33),
  ('Rear delt fly', 'shoulders', 'dumbbell', 6, 15, 34), ('Face pull', 'shoulders', 'cable', 20, 15, 35),
  ('Arnold press', 'shoulders', 'dumbbell', 14, 10, 36), ('Front raise', 'shoulders', 'dumbbell', 8, 12, 37),
  ('Dumbbell shrug', 'shoulders', 'dumbbell', 24, 12, 38);

ALTER TABLE finance_log ADD COLUMN enc TEXT;
ALTER TABLE card_attempts ADD COLUMN enc TEXT;
ALTER TABLE health_log ADD COLUMN enc TEXT;
