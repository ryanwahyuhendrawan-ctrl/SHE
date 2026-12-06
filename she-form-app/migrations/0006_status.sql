-- Status laporan: UPLOADED (setelah dikirim lapangan) -> VERIFIED (diverifikasi SHE Officer di dashboard)
ALTER TABLE atrisk_reports ADD COLUMN status TEXT NOT NULL DEFAULT 'UPLOADED';
ALTER TABLE atrisk_reports ADD COLUMN verified_at TEXT;
ALTER TABLE atrisk_reports ADD COLUMN verified_by TEXT;
ALTER TABLE nearmiss_reports ADD COLUMN status TEXT NOT NULL DEFAULT 'UPLOADED';
ALTER TABLE nearmiss_reports ADD COLUMN verified_at TEXT;
ALTER TABLE nearmiss_reports ADD COLUMN verified_by TEXT;
ALTER TABLE cka_reports ADD COLUMN status TEXT NOT NULL DEFAULT 'UPLOADED';
ALTER TABLE cka_reports ADD COLUMN verified_at TEXT;
ALTER TABLE cka_reports ADD COLUMN verified_by TEXT;

CREATE INDEX IF NOT EXISTS idx_atrisk_mandor ON atrisk_reports(site, mandor_npk);
CREATE INDEX IF NOT EXISTS idx_nearmiss_mandor ON nearmiss_reports(site, mandor_npk);
CREATE INDEX IF NOT EXISTS idx_cka_mandor ON cka_reports(site, mandor_npk);
