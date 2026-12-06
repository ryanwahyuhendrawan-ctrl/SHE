-- Struktur Askep -> Asisten -> Supervisor -> Mandor (sheet 'DB Askep to Mandor', diisi oleh seed/seed.sql).
-- Dipakai form: pilih Mandor -> Supervisor, Asisten, Askep terisi otomatis.
CREATE TABLE IF NOT EXISTS struktur (
  site TEXT NOT NULL,
  afd_bagian TEXT NOT NULL,      -- kode Afd/Bagian di form (OA, BA, HRGA, Proses, PLB, ...)
  mandor_npk TEXT NOT NULL, mandor_nama TEXT NOT NULL, mandor_jabatan TEXT,
  spv_npk TEXT, spv_nama TEXT, spv_jabatan TEXT,
  asisten_npk TEXT NOT NULL, asisten_nama TEXT NOT NULL, asisten_jabatan TEXT,
  askep_npk TEXT NOT NULL, askep_nama TEXT NOT NULL, askep_jabatan TEXT,
  urutan INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_struktur_site ON struktur(site, afd_bagian);

-- Supervisor (atasan langsung mandor) ikut dicatat di setiap laporan
ALTER TABLE atrisk_reports ADD COLUMN spv_npk TEXT;
ALTER TABLE atrisk_reports ADD COLUMN spv_nama TEXT;
ALTER TABLE nearmiss_reports ADD COLUMN spv_npk TEXT;
ALTER TABLE nearmiss_reports ADD COLUMN spv_nama TEXT;
ALTER TABLE cka_reports ADD COLUMN spv_npk TEXT;
ALTER TABLE cka_reports ADD COLUMN spv_nama TEXT;
