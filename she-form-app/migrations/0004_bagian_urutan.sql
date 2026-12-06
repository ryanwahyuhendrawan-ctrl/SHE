-- Urutan pilihan Afd/Bagian di dropdown (diisi oleh seed/seed.sql)
ALTER TABLE bagian ADD COLUMN urutan INTEGER NOT NULL DEFAULT 0;
