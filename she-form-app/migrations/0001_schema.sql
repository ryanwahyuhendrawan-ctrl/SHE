-- Master data (diisi dari Excel lewat seed/seed.sql)
DROP TABLE IF EXISTS employees;
CREATE TABLE employees (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  role TEXT NOT NULL,          -- KARYAWAN | ASKEP | ASISTEN | SPV | MANDOR
  site TEXT NOT NULL,          -- BIM | PPS
  afd TEXT,                    -- kode afdeling/bagian (khusus KARYAWAN)
  npk TEXT NOT NULL,           -- 7 digit, disimpan sebagai teks agar nol di depan tidak hilang
  nama TEXT NOT NULL,
  jabatan TEXT
);
CREATE INDEX idx_emp_role_site ON employees(role, site);
CREATE INDEX idx_emp_npk ON employees(npk);

DROP TABLE IF EXISTS bagian;
CREATE TABLE bagian (
  site TEXT NOT NULL,
  departemen TEXT NOT NULL,
  kode TEXT NOT NULL,
  PRIMARY KEY (site, kode)
);

DROP TABLE IF EXISTS atrisk_codes;
CREATE TABLE atrisk_codes (
  kode TEXT PRIMARY KEY,
  perilaku TEXT NOT NULL,
  perilaku_diamati TEXT,
  kategori TEXT
);

-- Data laporan
CREATE TABLE IF NOT EXISTS atrisk_reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  tanggal TEXT NOT NULL,
  site TEXT NOT NULL,
  departemen TEXT NOT NULL,
  afd_bagian TEXT NOT NULL,
  askep_npk TEXT, askep_nama TEXT,
  asisten_npk TEXT, asisten_nama TEXT,
  mandor_npk TEXT, mandor_nama TEXT,
  foto_key TEXT,
  atrisk TEXT NOT NULL CHECK (atrisk IN ('ADA', 'TIDAK ADA')),
  kode_atrisk TEXT,
  uraian_temuan TEXT,
  hasil_coaching TEXT
);

CREATE TABLE IF NOT EXISTS atrisk_workers (
  report_id INTEGER NOT NULL REFERENCES atrisk_reports(id),
  npk TEXT NOT NULL,
  nama TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_atrisk_workers_report ON atrisk_workers(report_id);
