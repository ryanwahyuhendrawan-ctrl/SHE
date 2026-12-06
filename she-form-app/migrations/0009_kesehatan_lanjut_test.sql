-- Keputusan test fatigue manual oleh mandor.
-- YA = test fatigue dilakukan (hasil_fatigue = hasil test); TIDAK = tidak dites (hasil LULUS);
-- NULL = tidak perlu (semua jawaban assessment aman).
ALTER TABLE kesehatan_reports ADD COLUMN lanjut_test TEXT;
UPDATE kesehatan_reports SET lanjut_test = 'YA' WHERE indikasi_fatigue = 'YA';
