# Catatan untuk Claude

Baca `README.md` dulu: arsitektur, alur status, peran user, dan cara deploy ada di sana.

- Pengguna berbahasa Indonesia; jawab dalam bahasa Indonesia.
- Bila pengguna minta "tanyakan/konfirmasi beberapa hal dulu", ajukan pertanyaan klarifikasi sebelum mengerjakan.
- Aplikasi ada di `she-form-app/`; dev server: `npm run dev` (port 8787), deploy: `npm run deploy`.
- Jangan pernah membuat laporan uji di database online (`--remote`); uji hanya di database lokal.
- Jangan commit/menampilkan password, `.dev.vars`, `akun-askep.txt`, `admin-login-awal.txt`.
- Perubahan data master = file SQL baru di `she-form-app/seed/`, jalankan ke `--local` lalu `--remote`, dan ingatkan pengguna memperbarui Excel sumbernya.
- Migrasi skema = file baru berikutnya di `she-form-app/migrations/` + tambahkan ke script `db:migrate:*` di `package.json`.
