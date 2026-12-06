-- Update November 2026: Renny & Nashila (Krani Administrasi) pindah dari PPS ke BIM,
-- anggota Andi Firmansyah (HRGA BIM, Asisten Andika Saptianto).
UPDATE employees SET site = 'BIM', afd = 'ADM' WHERE role = 'KARYAWAN' AND site = 'PPS' AND npk IN ('2349811', '2520431');
