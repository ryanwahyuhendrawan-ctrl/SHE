# SHE REPORT — Astra Agro Lestari (BIM & PPS)

Aplikasi pelaporan SHE lapangan: form publik untuk mandor/supervisor + dashboard (login) untuk SHE Officer dan Askep.

- **Online:** https://she-form-app.aurora-astra-agro.workers.dev
- **Dashboard:** `/dashboard` (login di `/login`)
- **Platform:** Cloudflare Workers + D1 (`she-report`) + R2 (`she-report-foto`)
- **Kode:** vanilla JS (ES modules), tanpa framework/build step.

## Isi repo

| Path | Isi |
|---|---|
| `she-form-app/src/` | Worker: `index.js` (API form publik, Cek Status, file), `dashboard.js` (API dashboard), `auth.js` (login, user) |
| `she-form-app/public/` | Halaman statis: menu (`index`, `lk3`, `rtw`), form (`atrisk`, `nearmiss`, `cka`, `kesehatan`, `apd`), `status` (Cek Status), `dashboard`, `login` |
| `she-form-app/migrations/` | Skema D1, dijalankan berurutan `0001` … `0013` |
| `she-form-app/seed/` | Data master (`seed.sql`, `apd.sql`) + patch data per perubahan (mutasi, tambah mandor, dll.) |
| `she-form-app/tools/` | Python: bangun seed dari Excel, buat akun admin |
| `*.xlsx` (root) | Sumber data master: `Project Report SHE.xlsx`, `LK3 Leader - rev.xlsx` (struktur Askep→Mandor), `RTW.xlsx` (APD), monitoring |

**Tidak ada di repo (sengaja):** `.dev.vars` (SESSION_SECRET lokal), `admin-login-awal.txt`, `akun-askep.txt` (password akun), cache `.wrangler/`. Minta ke pemilik bila perlu.

> Repo ini berisi data karyawan (nama, NPK) di `seed/` dan Excel → **harus tetap PRIVATE**.

## Setup di device baru

Butuh: Node.js 20+, Python 3 (untuk tools seed), akses akun Cloudflare `aurora-astra-agro`.

```bash
cd she-form-app
npm install                 # memasang wrangler (devDependency)
npx wrangler login          # login ke akun Cloudflare yang memiliki worker/D1/R2
```

Buat file `she-form-app/.dev.vars` untuk dev lokal:

```
SESSION_SECRET="<string acak panjang, bebas untuk lokal>"
```

(Secret produksi sudah tersimpan di Cloudflare: `npx wrangler secret put SESSION_SECRET` hanya bila ingin diganti — semua sesi login akan keluar.)

### Database lokal

```bash
npm run db:migrate:local    # semua migrasi 0001..0013
npm run db:seed:local       # data master
npm run db:seed:apd:local   # DB APD
# lalu jalankan patch di seed/ yang bertanggal, berurutan, contoh:
npx wrangler d1 execute she-report --local --file=seed/mutasi_pps_2026-11.sql
```

Akun dashboard lokal: buat dengan `python -I tools/create_admin.py <email> "<nama>"` lalu jalankan `seed/admin.sql` ke `--local`.

### Jalankan & deploy

```bash
npm run dev       # http://localhost:8787
npm run deploy    # ke Cloudflare (produksi)
```

## Alur & aturan penting

- **Form lapangan publik** (tanpa login). Jangan taruh link dashboard di halaman form.
- **Server yang menentukan**: atasan (supervisor/asisten/askep) dicari dari tabel `struktur`, pekerja divalidasi per afdeling asisten, hasil dihitung ulang di server.
- **Status laporan**: `UPLOADED` → `AUTHORIZED` (Asisten, lewat akun Askep) → `VERIFIED` (SHE Officer). `PERBAIKAN` = diberi catatan oleh SHE (terbaca di Cek Status). Laporan sebelum 5 Des 2026 punya `butuh_otorisasi = 0` (SHE boleh langsung verifikasi).
- **Peran user**: `admin`, `officer` (SHE Officer), `askep` (1 akun per Askep, dipakai bersama asistennya; hanya melihat laporan `askep_npk`-nya dan memberi otorisasi). Login askep berformat `nama.nama@askep.she`.
- **Foto/video**: `/foto/*` wajib login; Cek Status publik membuka file lewat `/api/status/file/:type/:id/:col` (hanya kolom file yang dikenal).
- **Perubahan data master** (mutasi mandor, tambah karyawan, dsb.) ditulis sebagai file SQL baru di `seed/`, dijalankan ke `--local` dan `--remote`. Ingatkan pemilik untuk ikut memperbarui Excel (DB Askep to Mandor, DB SPV, DB Karyawan) agar seed ulang tidak mengembalikan data lama.
- **Download Excel** dashboard mengikuti template "A Leader" (sheet `2_CARAKERJA`, `3_NEARMISS`, `4_ATRISKBEHAVIOR`) + sheet RTW & APD; dibuat di browser dengan ExcelJS (CDN).
- Tampilan selalu terang (tanpa dark mode), gaya hijau AURORA.

## Menu aplikasi

- **LK3 Leader**: At Risk Behavior, Nearmiss, CKA, Cek Status
- **RTW**: Cek Kesehatan, APD, Manifest (segera), SIC (segera), Cek Status
- **Dashboard**: Ringkasan, Data Laporan (tabel tanggal + daftar, verifikasi, catatan, otorisasi), Kepatuhan Lapor (per mandor/asisten/askep), Kelola User, Ganti Password

## Pekerjaan yang masih menunggu

- Fauzan (Infield OD → Krani QA OC, PPS): menunggu NPK.
- Isi menu Manifest & SIC.
- Akun askep baru belum bisa dibuat dari menu Kelola User (dibuat lewat SQL).
