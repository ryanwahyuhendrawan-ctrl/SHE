-- Akun dashboard (admin & SHE officer). Form lapangan tetap tanpa login.
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  nama TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin', 'officer')),
  password_hash TEXT NOT NULL,      -- pbkdf2$<iterasi>$<salt b64>$<hash b64>
  password_version INTEGER NOT NULL DEFAULT 1,  -- naik saat password diganti -> sesi lama tidak berlaku
  must_change INTEGER NOT NULL DEFAULT 1,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  last_login_at TEXT
);

-- Pembatas percobaan login gagal
CREATE TABLE IF NOT EXISTS login_attempts (
  email TEXT NOT NULL COLLATE NOCASE,
  at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_login_attempts ON login_attempts(email, at);

CREATE INDEX IF NOT EXISTS idx_atrisk_tanggal ON atrisk_reports(tanggal);
CREATE INDEX IF NOT EXISTS idx_nearmiss_tanggal ON nearmiss_reports(tanggal);
CREATE INDEX IF NOT EXISTS idx_cka_tanggal ON cka_reports(tanggal);
