-- Kondisi APD: tambah pilihan N/A (APD tidak berlaku untuk pekerjaan hari itu)
CREATE TABLE apd_checks_new (
  report_id INTEGER NOT NULL REFERENCES apd_reports(id),
  urutan INTEGER NOT NULL,
  apd TEXT NOT NULL,
  kondisi TEXT NOT NULL CHECK (kondisi IN ('LAYAK', 'RUSAK', 'TIDAK MEMBAWA', 'N/A'))
);
INSERT INTO apd_checks_new (report_id, urutan, apd, kondisi) SELECT report_id, urutan, apd, kondisi FROM apd_checks;
DROP TABLE apd_checks;
ALTER TABLE apd_checks_new RENAME TO apd_checks;
CREATE INDEX IF NOT EXISTS idx_apd_checks_report ON apd_checks(report_id);
