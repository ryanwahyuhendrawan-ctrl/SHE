-- Laporan Cek Kesehatan & Fatigue (sheet 'Cek Kesehatan' di RTW.xlsx)
CREATE TABLE IF NOT EXISTS kesehatan_reports (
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
  -- INTI: karyawan sendiri; KONTRAKTOR: pekerja vendor
  jenis TEXT NOT NULL CHECK (jenis IN ('INTI', 'KONTRAKTOR')),
  pekerja_npk TEXT,
  pekerja_nama TEXT NOT NULL,
  item_kerja TEXT,          -- INTI
  nomor_po TEXT,            -- KONTRAKTOR
  nama_vendor TEXT,         -- KONTRAKTOR
  jenis_pekerjaan TEXT,     -- KONTRAKTOR
  suhu REAL NOT NULL,
  tensi_sys INTEGER NOT NULL,
  tensi_dia INTEGER NOT NULL,
  indikasi_fatigue TEXT NOT NULL CHECK (indikasi_fatigue IN ('YA', 'TIDAK')),
  -- Assessment (hanya bila tidak ada indikasi): 1 = jawaban aman, 0 = berisiko
  q_sehat INTEGER, q_tidur INTEGER, q_lelah INTEGER, q_obat INTEGER, q_alkohol INTEGER, q_masalah INTEGER,
  hasil_fatigue TEXT NOT NULL CHECK (hasil_fatigue IN ('LULUS', 'TIDAK LULUS')),
  status TEXT NOT NULL DEFAULT 'UPLOADED',
  verified_at TEXT,
  verified_by TEXT
);
CREATE INDEX IF NOT EXISTS idx_kesehatan_tanggal ON kesehatan_reports(tanggal);
CREATE INDEX IF NOT EXISTS idx_kesehatan_mandor ON kesehatan_reports(site, mandor_npk);
