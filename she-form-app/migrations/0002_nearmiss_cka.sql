-- Master data tambahan
CREATE TABLE IF NOT EXISTS nearmiss_codes (
  kode TEXT PRIMARY KEY,
  deskripsi TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sumber_info (
  kode TEXT PRIMARY KEY,
  nama TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sop (
  nomor TEXT PRIMARY KEY,
  judul TEXT NOT NULL,
  dept TEXT
);

-- Laporan Nearmiss
CREATE TABLE IF NOT EXISTS nearmiss_reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  tanggal TEXT NOT NULL,
  site TEXT NOT NULL,
  departemen TEXT NOT NULL,
  afd_bagian TEXT NOT NULL,
  askep_npk TEXT, askep_nama TEXT,
  asisten_npk TEXT, asisten_nama TEXT,
  mandor_npk TEXT, mandor_nama TEXT,
  nearmiss TEXT NOT NULL CHECK (nearmiss IN ('ADA', 'TIDAK ADA')),
  sumber_info TEXT,
  kode_nearmiss TEXT,
  kategori TEXT CHECK (kategori IS NULL OR kategori IN ('LINGKUNGAN', 'PERILAKU')),
  lokasi_kejadian TEXT,
  foto_lokasi_key TEXT,
  plan_perbaikan TEXT,
  deskripsi_konseling TEXT
);

-- Laporan CKA (Cara Kerja Aman)
CREATE TABLE IF NOT EXISTS cka_reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  tanggal TEXT NOT NULL,
  site TEXT NOT NULL,
  departemen TEXT NOT NULL,
  afd_bagian TEXT NOT NULL,
  askep_npk TEXT, askep_nama TEXT,
  asisten_npk TEXT, asisten_nama TEXT,
  mandor_npk TEXT, mandor_nama TEXT,
  video_key TEXT NOT NULL,
  tema_materi TEXT NOT NULL,
  referensi TEXT NOT NULL CHECK (referensi IN ('SOP/IK', 'JSA')),
  sop_nomor TEXT, sop_judul TEXT,
  jsa_nomor TEXT, jsa_judul TEXT,
  foto_jsa_key TEXT
);

CREATE TABLE IF NOT EXISTS cka_workers (
  report_id INTEGER NOT NULL REFERENCES cka_reports(id),
  npk TEXT NOT NULL,
  nama TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_cka_workers_report ON cka_workers(report_id);
