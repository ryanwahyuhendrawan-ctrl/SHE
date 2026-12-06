-- Perbaikan November 2026: NPK SAKUR MULYADI (Supervisor Afdeling OA BIM) tercatat 7102261 (= NPK MUHAMAD YUNUS, OE).
-- NPK benar dari DB Karyawan: 1846621.
UPDATE employees SET npk = '1846621' WHERE site = 'BIM' AND role = 'SPV' AND npk = '7102261' AND nama = 'SAKUR MULYADI';
UPDATE struktur SET spv_npk = '1846621' WHERE site = 'BIM' AND spv_npk = '7102261' AND spv_nama = 'SAKUR MULYADI';
