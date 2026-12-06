-- Tambah mandor Fire PPS (update Desember 2026): MARSUDI (7180081), Mandor 1 Fire, Afd/Bagian Fire Management.
-- Tanpa supervisor. Asisten = ANGGY SETIAWAN (7173993, Asisten Sustainability), Askep diisi orang yang sama.
UPDATE employees SET jabatan = 'MANDOR 1 FIRE' WHERE role = 'KARYAWAN' AND site = 'PPS' AND npk = '7180081';
INSERT INTO employees (role, site, afd, npk, nama, jabatan)
  SELECT 'MANDOR', 'PPS', NULL, '7180081', 'MARSUDI', 'MANDOR 1 FIRE'
  WHERE NOT EXISTS (SELECT 1 FROM employees WHERE role = 'MANDOR' AND site = 'PPS' AND npk = '7180081');
INSERT INTO employees (role, site, afd, npk, nama, jabatan)
  SELECT 'ASISTEN', 'PPS', NULL, '7173993', 'ANGGY SETIAWAN', 'Fire Management'
  WHERE NOT EXISTS (SELECT 1 FROM employees WHERE role = 'ASISTEN' AND site = 'PPS' AND npk = '7173993');
INSERT INTO employees (role, site, afd, npk, nama, jabatan)
  SELECT 'ASKEP', 'PPS', NULL, '7173993', 'ANGGY SETIAWAN', 'ASISTEN SUSTAINABILITY'
  WHERE NOT EXISTS (SELECT 1 FROM employees WHERE role = 'ASKEP' AND site = 'PPS' AND npk = '7173993');
DELETE FROM struktur WHERE site = 'PPS' AND mandor_npk = '7180081';
INSERT INTO struktur (site, afd_bagian, mandor_npk, mandor_nama, mandor_jabatan, spv_npk, spv_nama, spv_jabatan, asisten_npk, asisten_nama, asisten_jabatan, askep_npk, askep_nama, askep_jabatan, urutan)
  VALUES ('PPS', 'Fire Management', '7180081', 'MARSUDI', 'MANDOR 1 FIRE', NULL, NULL, NULL,
          '7173993', 'ANGGY SETIAWAN', 'ASISTEN SUSTAINABILITY', '7173993', 'ANGGY SETIAWAN', 'ASISTEN SUSTAINABILITY',
          (SELECT MAX(urutan) FROM struktur WHERE site = 'PPS') + 1);
