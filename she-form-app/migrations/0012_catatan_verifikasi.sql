-- Catatan verifikasi dari SHE Officer. Laporan yang diberi catatan berstatus PERBAIKAN
-- (status: UPLOADED -> VERIFIED, atau UPLOADED -> PERBAIKAN). Catatan terbaca di Cek Status.
ALTER TABLE atrisk_reports ADD COLUMN catatan_verifikasi TEXT;
ALTER TABLE atrisk_reports ADD COLUMN catatan_at TEXT;
ALTER TABLE atrisk_reports ADD COLUMN catatan_by TEXT;
ALTER TABLE nearmiss_reports ADD COLUMN catatan_verifikasi TEXT;
ALTER TABLE nearmiss_reports ADD COLUMN catatan_at TEXT;
ALTER TABLE nearmiss_reports ADD COLUMN catatan_by TEXT;
ALTER TABLE cka_reports ADD COLUMN catatan_verifikasi TEXT;
ALTER TABLE cka_reports ADD COLUMN catatan_at TEXT;
ALTER TABLE cka_reports ADD COLUMN catatan_by TEXT;
ALTER TABLE kesehatan_reports ADD COLUMN catatan_verifikasi TEXT;
ALTER TABLE kesehatan_reports ADD COLUMN catatan_at TEXT;
ALTER TABLE kesehatan_reports ADD COLUMN catatan_by TEXT;
ALTER TABLE apd_reports ADD COLUMN catatan_verifikasi TEXT;
ALTER TABLE apd_reports ADD COLUMN catatan_at TEXT;
ALTER TABLE apd_reports ADD COLUMN catatan_by TEXT;
