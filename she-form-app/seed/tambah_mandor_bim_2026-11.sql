-- Tambah mandor BIM (update November 2026): SILVIA AYU WANDIRA (2640861), Mandor Rawat OF.
-- Supervisor/Asisten/Askep mengikuti baris struktur OF BIM.
INSERT INTO employees (role, site, afd, npk, nama, jabatan)
  SELECT 'MANDOR', 'BIM', NULL, '2640861', 'SILVIA AYU WANDIRA', 'MANDOR RAWAT'
  WHERE NOT EXISTS (SELECT 1 FROM employees WHERE role = 'MANDOR' AND site = 'BIM' AND npk = '2640861');
DELETE FROM struktur WHERE site = 'BIM' AND mandor_npk = '2640861';
INSERT INTO struktur (site, afd_bagian, mandor_npk, mandor_nama, mandor_jabatan, spv_npk, spv_nama, spv_jabatan, asisten_npk, asisten_nama, asisten_jabatan, askep_npk, askep_nama, askep_jabatan, urutan)
  SELECT site, afd_bagian, '2640861', 'SILVIA AYU WANDIRA', 'MANDOR RAWAT', spv_npk, spv_nama, spv_jabatan, asisten_npk, asisten_nama, asisten_jabatan, askep_npk, askep_nama, askep_jabatan,
         (SELECT MAX(urutan) FROM struktur WHERE site = 'BIM' AND afd_bagian = 'OF' AND mandor_jabatan = 'MANDOR RAWAT') + 0.01
  FROM struktur WHERE site = 'BIM' AND afd_bagian = 'OF' ORDER BY urutan LIMIT 1;
