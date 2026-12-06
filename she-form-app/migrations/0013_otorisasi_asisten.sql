-- Otorisasi Asisten: akun dashboard per Askep (dipakai bersama asisten di bawahnya).
-- Alur laporan baru: UPLOADED -> AUTHORIZED (oleh asisten lewat akun askep) -> VERIFIED (SHE Officer).
-- Laporan lama (sebelum fitur ini) butuh_otorisasi = 0: SHE boleh langsung verifikasi.

-- 1) users: tambah peran 'askep' + askep_npk (CHECK di SQLite tidak bisa diubah -> tabel dibuat ulang)
CREATE TABLE users_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  nama TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin', 'officer', 'askep')),
  askep_npk TEXT,
  password_hash TEXT NOT NULL,
  password_version INTEGER NOT NULL DEFAULT 1,
  must_change INTEGER NOT NULL DEFAULT 1,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  last_login_at TEXT
);
INSERT INTO users_new (id, email, nama, role, password_hash, password_version, must_change, active, created_at, last_login_at)
  SELECT id, email, nama, role, password_hash, password_version, must_change, active, created_at, last_login_at FROM users;
DROP TABLE users;
ALTER TABLE users_new RENAME TO users;

-- 2) kolom otorisasi di setiap tabel laporan
ALTER TABLE atrisk_reports ADD COLUMN butuh_otorisasi INTEGER NOT NULL DEFAULT 1;
UPDATE atrisk_reports SET butuh_otorisasi = 0;
ALTER TABLE atrisk_reports ADD COLUMN authorized_at TEXT;
ALTER TABLE atrisk_reports ADD COLUMN authorized_by TEXT;
ALTER TABLE atrisk_reports ADD COLUMN authorized_npk TEXT;
CREATE INDEX IF NOT EXISTS idx_atrisk_askep ON atrisk_reports(askep_npk, tanggal);
ALTER TABLE nearmiss_reports ADD COLUMN butuh_otorisasi INTEGER NOT NULL DEFAULT 1;
UPDATE nearmiss_reports SET butuh_otorisasi = 0;
ALTER TABLE nearmiss_reports ADD COLUMN authorized_at TEXT;
ALTER TABLE nearmiss_reports ADD COLUMN authorized_by TEXT;
ALTER TABLE nearmiss_reports ADD COLUMN authorized_npk TEXT;
CREATE INDEX IF NOT EXISTS idx_nearmiss_askep ON nearmiss_reports(askep_npk, tanggal);
ALTER TABLE cka_reports ADD COLUMN butuh_otorisasi INTEGER NOT NULL DEFAULT 1;
UPDATE cka_reports SET butuh_otorisasi = 0;
ALTER TABLE cka_reports ADD COLUMN authorized_at TEXT;
ALTER TABLE cka_reports ADD COLUMN authorized_by TEXT;
ALTER TABLE cka_reports ADD COLUMN authorized_npk TEXT;
CREATE INDEX IF NOT EXISTS idx_cka_askep ON cka_reports(askep_npk, tanggal);
ALTER TABLE kesehatan_reports ADD COLUMN butuh_otorisasi INTEGER NOT NULL DEFAULT 1;
UPDATE kesehatan_reports SET butuh_otorisasi = 0;
ALTER TABLE kesehatan_reports ADD COLUMN authorized_at TEXT;
ALTER TABLE kesehatan_reports ADD COLUMN authorized_by TEXT;
ALTER TABLE kesehatan_reports ADD COLUMN authorized_npk TEXT;
CREATE INDEX IF NOT EXISTS idx_kesehatan_askep ON kesehatan_reports(askep_npk, tanggal);
ALTER TABLE apd_reports ADD COLUMN butuh_otorisasi INTEGER NOT NULL DEFAULT 1;
UPDATE apd_reports SET butuh_otorisasi = 0;
ALTER TABLE apd_reports ADD COLUMN authorized_at TEXT;
ALTER TABLE apd_reports ADD COLUMN authorized_by TEXT;
ALTER TABLE apd_reports ADD COLUMN authorized_npk TEXT;
CREATE INDEX IF NOT EXISTS idx_apd_askep ON apd_reports(askep_npk, tanggal);
