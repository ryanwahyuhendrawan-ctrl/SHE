-- Hasil assessment fatigue yang berisiko bukan "TIDAK LULUS" tetapi "PERLU TEST FATIGUE"
-- (test fatigue dilakukan manual oleh mandor). SQLite tidak bisa mengubah CHECK, jadi tabel dibuat ulang.
CREATE TABLE kesehatan_reports_new (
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
  item_kerja TEXT,
  nomor_po TEXT,
  nama_vendor TEXT,
  jenis_pekerjaan TEXT,
  suhu REAL NOT NULL,
  tensi_sys INTEGER NOT NULL,
  tensi_dia INTEGER NOT NULL,
  indikasi_fatigue TEXT NOT NULL CHECK (indikasi_fatigue IN ('YA', 'TIDAK')),
  q_sehat INTEGER, q_tidur INTEGER, q_lelah INTEGER, q_obat INTEGER, q_alkohol INTEGER, q_masalah INTEGER,
  -- YA: hasil test fatigue (LULUS / TIDAK LULUS); TIDAK: hasil assessment (LULUS / PERLU TEST FATIGUE)
  hasil_fatigue TEXT NOT NULL CHECK (hasil_fatigue IN ('LULUS', 'TIDAK LULUS', 'PERLU TEST FATIGUE')),
  status TEXT NOT NULL DEFAULT 'UPLOADED',
  verified_at TEXT,
  verified_by TEXT
);

INSERT INTO kesehatan_reports_new
SELECT id, created_at, tanggal, site, departemen, afd_bagian, askep_npk, askep_nama, asisten_npk, asisten_nama,
       mandor_npk, mandor_nama, spv_npk, spv_nama, jenis, pekerja_npk, pekerja_nama, item_kerja, nomor_po, nama_vendor,
       jenis_pekerjaan, suhu, tensi_sys, tensi_dia, indikasi_fatigue,
       q_sehat, q_tidur, q_lelah, q_obat, q_alkohol, q_masalah,
       CASE WHEN indikasi_fatigue = 'TIDAK' AND hasil_fatigue = 'TIDAK LULUS' THEN 'PERLU TEST FATIGUE' ELSE hasil_fatigue END,
       status, verified_at, verified_by
FROM kesehatan_reports;

DROP TABLE kesehatan_reports;
ALTER TABLE kesehatan_reports_new RENAME TO kesehatan_reports;
CREATE INDEX IF NOT EXISTS idx_kesehatan_tanggal ON kesehatan_reports(tanggal);
CREATE INDEX IF NOT EXISTS idx_kesehatan_mandor ON kesehatan_reports(site, mandor_npk);
