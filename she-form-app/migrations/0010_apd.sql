-- Pemeriksaan APD (sheet 'APD' & 'DB APD' di RTW.xlsx)
-- Master APD wajib per Item Kerja; apd = daftar APD dipisah '|'
CREATE TABLE IF NOT EXISTS apd_items (
  id INTEGER PRIMARY KEY,
  departemen TEXT NOT NULL,
  bagian TEXT NOT NULL,
  item_kerja TEXT NOT NULL,
  apd TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS apd_reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  tanggal TEXT NOT NULL,
  site TEXT NOT NULL,
  departemen TEXT NOT NULL,
  afd_bagian TEXT NOT NULL,
  askep_npk TEXT, askep_nama TEXT,
  asisten_npk TEXT, asisten_nama TEXT,
  mandor_npk TEXT, mandor_nama TEXT,
  spv_npk TEXT, spv_nama TEXT,
  jenis TEXT NOT NULL CHECK (jenis IN ('INTI', 'KONTRAKTOR')),
  pekerja_npk TEXT,
  pekerja_nama TEXT NOT NULL,
  pekerja_jabatan TEXT,     -- INTI
  nomor_po TEXT,            -- KONTRAKTOR
  nama_vendor TEXT,         -- KONTRAKTOR
  jenis_pekerjaan TEXT,     -- KONTRAKTOR
  item_kerja TEXT NOT NULL, -- dari DB APD
  item_departemen TEXT,
  item_bagian TEXT,
  jumlah_apd INTEGER NOT NULL,
  jumlah_rusak INTEGER NOT NULL,
  jumlah_tidak_bawa INTEGER NOT NULL,
  hasil TEXT NOT NULL CHECK (hasil IN ('SESUAI', 'TIDAK SESUAI')),
  foto_key TEXT,
  status TEXT NOT NULL DEFAULT 'UPLOADED',
  verified_at TEXT,
  verified_by TEXT
);
CREATE INDEX IF NOT EXISTS idx_apd_tanggal ON apd_reports(tanggal);
CREATE INDEX IF NOT EXISTS idx_apd_mandor ON apd_reports(site, mandor_npk);

CREATE TABLE IF NOT EXISTS apd_checks (
  report_id INTEGER NOT NULL REFERENCES apd_reports(id),
  urutan INTEGER NOT NULL,
  apd TEXT NOT NULL,
  kondisi TEXT NOT NULL CHECK (kondisi IN ('LAYAK', 'RUSAK', 'TIDAK MEMBAWA'))
);
CREATE INDEX IF NOT EXISTS idx_apd_checks_report ON apd_checks(report_id);
