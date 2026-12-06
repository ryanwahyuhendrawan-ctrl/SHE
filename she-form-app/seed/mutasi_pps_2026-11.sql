-- Mutasi Mandor Rayon 1 PPS (update November 2026).
-- Fauzan (Infield OD -> Krani QA OC) belum dimasukkan: NPK belum ada di data karyawan.
-- Supervisor/Asisten/Askep mengikuti afd baru (diambil dari baris struktur afd tujuan).
UPDATE employees SET afd = 'OA', jabatan = 'MANDOR PANEN' WHERE role = 'KARYAWAN' AND site = 'PPS' AND npk = '7140341';
UPDATE employees SET jabatan = 'MANDOR PANEN' WHERE role = 'MANDOR' AND site = 'PPS' AND npk = '7140341';
UPDATE employees SET afd = 'OC', jabatan = 'MANDOR RAWAT' WHERE role = 'KARYAWAN' AND site = 'PPS' AND npk = '1751081';
UPDATE employees SET jabatan = 'MANDOR RAWAT' WHERE role = 'MANDOR' AND site = 'PPS' AND npk = '1751081';
UPDATE employees SET afd = 'OB', jabatan = 'MANDOR PANEN' WHERE role = 'KARYAWAN' AND site = 'PPS' AND npk = '7182421';
UPDATE employees SET jabatan = 'MANDOR PANEN' WHERE role = 'MANDOR' AND site = 'PPS' AND npk = '7182421';
UPDATE employees SET afd = 'OD', jabatan = 'MANDOR PANEN' WHERE role = 'KARYAWAN' AND site = 'PPS' AND npk = '7182451';
UPDATE employees SET jabatan = 'MANDOR PANEN' WHERE role = 'MANDOR' AND site = 'PPS' AND npk = '7182451';
UPDATE employees SET afd = 'OC', jabatan = 'MANDOR PANEN' WHERE role = 'KARYAWAN' AND site = 'PPS' AND npk = '7379801';
UPDATE employees SET jabatan = 'MANDOR PANEN' WHERE role = 'MANDOR' AND site = 'PPS' AND npk = '7379801';
UPDATE employees SET afd = 'OC', jabatan = 'MANDOR RAWAT' WHERE role = 'KARYAWAN' AND site = 'PPS' AND npk = '7380422';
UPDATE employees SET jabatan = 'MANDOR RAWAT' WHERE role = 'MANDOR' AND site = 'PPS' AND npk = '7380422';
UPDATE employees SET afd = 'OB', jabatan = 'MANDOR RAWAT' WHERE role = 'KARYAWAN' AND site = 'PPS' AND npk = '2336711';
UPDATE employees SET jabatan = 'MANDOR RAWAT' WHERE role = 'MANDOR' AND site = 'PPS' AND npk = '2336711';
UPDATE employees SET afd = 'OD', jabatan = 'MANDOR RAWAT' WHERE role = 'KARYAWAN' AND site = 'PPS' AND npk = '2245861';
UPDATE employees SET jabatan = 'MANDOR RAWAT' WHERE role = 'MANDOR' AND site = 'PPS' AND npk = '2245861';
UPDATE employees SET afd = 'OB', jabatan = 'KRANI QA' WHERE role = 'KARYAWAN' AND site = 'PPS' AND npk = '1551711';
INSERT INTO employees (role, site, afd, npk, nama, jabatan) SELECT 'MANDOR', 'PPS', NULL, '1551711', 'AHMAD ANASIB', 'KRANI QA' WHERE NOT EXISTS (SELECT 1 FROM employees WHERE role = 'MANDOR' AND site = 'PPS' AND npk = '1551711');
UPDATE employees SET afd = 'OD', jabatan = 'MANDOR HPT' WHERE role = 'KARYAWAN' AND site = 'PPS' AND npk = '2266061';
INSERT INTO employees (role, site, afd, npk, nama, jabatan) SELECT 'MANDOR', 'PPS', NULL, '2266061', 'SUPRIADI', 'MANDOR HPT' WHERE NOT EXISTS (SELECT 1 FROM employees WHERE role = 'MANDOR' AND site = 'PPS' AND npk = '2266061');
UPDATE employees SET afd = 'OD', jabatan = 'KRANI QA' WHERE role = 'KARYAWAN' AND site = 'PPS' AND npk = '1622071';
INSERT INTO employees (role, site, afd, npk, nama, jabatan) SELECT 'MANDOR', 'PPS', NULL, '1622071', 'AWALUDIN BAKRI', 'KRANI QA' WHERE NOT EXISTS (SELECT 1 FROM employees WHERE role = 'MANDOR' AND site = 'PPS' AND npk = '1622071');
UPDATE employees SET afd = 'OB', jabatan = 'MANDOR HPT' WHERE role = 'KARYAWAN' AND site = 'PPS' AND npk = '2532091';
INSERT INTO employees (role, site, afd, npk, nama, jabatan) SELECT 'MANDOR', 'PPS', NULL, '2532091', 'MUSLIADI', 'MANDOR HPT' WHERE NOT EXISTS (SELECT 1 FROM employees WHERE role = 'MANDOR' AND site = 'PPS' AND npk = '2532091');
DELETE FROM struktur WHERE site = 'PPS' AND mandor_npk IN ('7140341', '1751081', '7182421', '7182451', '7379801', '7380422', '2336711', '2245861', '1551711', '2266061', '1622071', '2532091');
INSERT INTO struktur (site, afd_bagian, mandor_npk, mandor_nama, mandor_jabatan, spv_npk, spv_nama, spv_jabatan, asisten_npk, asisten_nama, asisten_jabatan, askep_npk, askep_nama, askep_jabatan, urutan)
  SELECT site, afd_bagian, '7140341', 'MURJANI KURNIAWAN', 'MANDOR PANEN', spv_npk, spv_nama, spv_jabatan, asisten_npk, asisten_nama, asisten_jabatan, askep_npk, askep_nama, askep_jabatan,
         (SELECT MAX(urutan) FROM struktur WHERE site = 'PPS' AND afd_bagian = 'OA') + 0.01
  FROM struktur WHERE site = 'PPS' AND afd_bagian = 'OA' ORDER BY urutan LIMIT 1;
INSERT INTO struktur (site, afd_bagian, mandor_npk, mandor_nama, mandor_jabatan, spv_npk, spv_nama, spv_jabatan, asisten_npk, asisten_nama, asisten_jabatan, askep_npk, askep_nama, askep_jabatan, urutan)
  SELECT site, afd_bagian, '1751081', 'ABDUL RAHIM', 'MANDOR RAWAT', spv_npk, spv_nama, spv_jabatan, asisten_npk, asisten_nama, asisten_jabatan, askep_npk, askep_nama, askep_jabatan,
         (SELECT MAX(urutan) FROM struktur WHERE site = 'PPS' AND afd_bagian = 'OC') + 0.01
  FROM struktur WHERE site = 'PPS' AND afd_bagian = 'OC' ORDER BY urutan LIMIT 1;
INSERT INTO struktur (site, afd_bagian, mandor_npk, mandor_nama, mandor_jabatan, spv_npk, spv_nama, spv_jabatan, asisten_npk, asisten_nama, asisten_jabatan, askep_npk, askep_nama, askep_jabatan, urutan)
  SELECT site, afd_bagian, '7182421', 'SOJO PRIANTO', 'MANDOR PANEN', spv_npk, spv_nama, spv_jabatan, asisten_npk, asisten_nama, asisten_jabatan, askep_npk, askep_nama, askep_jabatan,
         (SELECT MAX(urutan) FROM struktur WHERE site = 'PPS' AND afd_bagian = 'OB') + 0.01
  FROM struktur WHERE site = 'PPS' AND afd_bagian = 'OB' ORDER BY urutan LIMIT 1;
INSERT INTO struktur (site, afd_bagian, mandor_npk, mandor_nama, mandor_jabatan, spv_npk, spv_nama, spv_jabatan, asisten_npk, asisten_nama, asisten_jabatan, askep_npk, askep_nama, askep_jabatan, urutan)
  SELECT site, afd_bagian, '7182451', 'KHAERUL ISMAN', 'MANDOR PANEN', spv_npk, spv_nama, spv_jabatan, asisten_npk, asisten_nama, asisten_jabatan, askep_npk, askep_nama, askep_jabatan,
         (SELECT MAX(urutan) FROM struktur WHERE site = 'PPS' AND afd_bagian = 'OD') + 0.01
  FROM struktur WHERE site = 'PPS' AND afd_bagian = 'OD' ORDER BY urutan LIMIT 1;
INSERT INTO struktur (site, afd_bagian, mandor_npk, mandor_nama, mandor_jabatan, spv_npk, spv_nama, spv_jabatan, asisten_npk, asisten_nama, asisten_jabatan, askep_npk, askep_nama, askep_jabatan, urutan)
  SELECT site, afd_bagian, '7379801', 'DARIS DARIUS TAMELAB', 'MANDOR PANEN', spv_npk, spv_nama, spv_jabatan, asisten_npk, asisten_nama, asisten_jabatan, askep_npk, askep_nama, askep_jabatan,
         (SELECT MAX(urutan) FROM struktur WHERE site = 'PPS' AND afd_bagian = 'OC') + 0.01
  FROM struktur WHERE site = 'PPS' AND afd_bagian = 'OC' ORDER BY urutan LIMIT 1;
INSERT INTO struktur (site, afd_bagian, mandor_npk, mandor_nama, mandor_jabatan, spv_npk, spv_nama, spv_jabatan, asisten_npk, asisten_nama, asisten_jabatan, askep_npk, askep_nama, askep_jabatan, urutan)
  SELECT site, afd_bagian, '7380422', 'LEONARDUS NADHO', 'MANDOR RAWAT', spv_npk, spv_nama, spv_jabatan, asisten_npk, asisten_nama, asisten_jabatan, askep_npk, askep_nama, askep_jabatan,
         (SELECT MAX(urutan) FROM struktur WHERE site = 'PPS' AND afd_bagian = 'OC') + 0.01
  FROM struktur WHERE site = 'PPS' AND afd_bagian = 'OC' ORDER BY urutan LIMIT 1;
INSERT INTO struktur (site, afd_bagian, mandor_npk, mandor_nama, mandor_jabatan, spv_npk, spv_nama, spv_jabatan, asisten_npk, asisten_nama, asisten_jabatan, askep_npk, askep_nama, askep_jabatan, urutan)
  SELECT site, afd_bagian, '2336711', 'PAUZI', 'MANDOR RAWAT', spv_npk, spv_nama, spv_jabatan, asisten_npk, asisten_nama, asisten_jabatan, askep_npk, askep_nama, askep_jabatan,
         (SELECT MAX(urutan) FROM struktur WHERE site = 'PPS' AND afd_bagian = 'OB') + 0.01
  FROM struktur WHERE site = 'PPS' AND afd_bagian = 'OB' ORDER BY urutan LIMIT 1;
INSERT INTO struktur (site, afd_bagian, mandor_npk, mandor_nama, mandor_jabatan, spv_npk, spv_nama, spv_jabatan, asisten_npk, asisten_nama, asisten_jabatan, askep_npk, askep_nama, askep_jabatan, urutan)
  SELECT site, afd_bagian, '2245861', 'MISRAWI', 'MANDOR RAWAT', spv_npk, spv_nama, spv_jabatan, asisten_npk, asisten_nama, asisten_jabatan, askep_npk, askep_nama, askep_jabatan,
         (SELECT MAX(urutan) FROM struktur WHERE site = 'PPS' AND afd_bagian = 'OD') + 0.01
  FROM struktur WHERE site = 'PPS' AND afd_bagian = 'OD' ORDER BY urutan LIMIT 1;
INSERT INTO struktur (site, afd_bagian, mandor_npk, mandor_nama, mandor_jabatan, spv_npk, spv_nama, spv_jabatan, asisten_npk, asisten_nama, asisten_jabatan, askep_npk, askep_nama, askep_jabatan, urutan)
  SELECT site, afd_bagian, '1551711', 'AHMAD ANASIB', 'KRANI QA', spv_npk, spv_nama, spv_jabatan, asisten_npk, asisten_nama, asisten_jabatan, askep_npk, askep_nama, askep_jabatan,
         (SELECT MAX(urutan) FROM struktur WHERE site = 'PPS' AND afd_bagian = 'OB') + 0.01
  FROM struktur WHERE site = 'PPS' AND afd_bagian = 'OB' ORDER BY urutan LIMIT 1;
INSERT INTO struktur (site, afd_bagian, mandor_npk, mandor_nama, mandor_jabatan, spv_npk, spv_nama, spv_jabatan, asisten_npk, asisten_nama, asisten_jabatan, askep_npk, askep_nama, askep_jabatan, urutan)
  SELECT site, afd_bagian, '2266061', 'SUPRIADI', 'MANDOR HPT', spv_npk, spv_nama, spv_jabatan, asisten_npk, asisten_nama, asisten_jabatan, askep_npk, askep_nama, askep_jabatan,
         (SELECT MAX(urutan) FROM struktur WHERE site = 'PPS' AND afd_bagian = 'OD') + 0.01
  FROM struktur WHERE site = 'PPS' AND afd_bagian = 'OD' ORDER BY urutan LIMIT 1;
INSERT INTO struktur (site, afd_bagian, mandor_npk, mandor_nama, mandor_jabatan, spv_npk, spv_nama, spv_jabatan, asisten_npk, asisten_nama, asisten_jabatan, askep_npk, askep_nama, askep_jabatan, urutan)
  SELECT site, afd_bagian, '1622071', 'AWALUDIN BAKRI', 'KRANI QA', spv_npk, spv_nama, spv_jabatan, asisten_npk, asisten_nama, asisten_jabatan, askep_npk, askep_nama, askep_jabatan,
         (SELECT MAX(urutan) FROM struktur WHERE site = 'PPS' AND afd_bagian = 'OD') + 0.01
  FROM struktur WHERE site = 'PPS' AND afd_bagian = 'OD' ORDER BY urutan LIMIT 1;
INSERT INTO struktur (site, afd_bagian, mandor_npk, mandor_nama, mandor_jabatan, spv_npk, spv_nama, spv_jabatan, asisten_npk, asisten_nama, asisten_jabatan, askep_npk, askep_nama, askep_jabatan, urutan)
  SELECT site, afd_bagian, '2532091', 'MUSLIADI', 'MANDOR HPT', spv_npk, spv_nama, spv_jabatan, asisten_npk, asisten_nama, asisten_jabatan, askep_npk, askep_nama, askep_jabatan,
         (SELECT MAX(urutan) FROM struktur WHERE site = 'PPS' AND afd_bagian = 'OB') + 0.01
  FROM struktur WHERE site = 'PPS' AND afd_bagian = 'OB' ORDER BY urutan LIMIT 1;
