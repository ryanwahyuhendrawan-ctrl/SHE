"""Buat SQL untuk akun admin pertama dengan password acak.

Jalankan: python -I tools/create_admin.py <email> "<nama>"
Hasil:
  - seed/admin.sql             -> dijalankan ke D1 (wrangler d1 execute ... --file=seed/admin.sql)
  - ../admin-login-awal.txt    -> email & password awal (simpan, lalu hapus setelah login pertama)
Format hash harus sama dengan hashPassword() di src/auth.js.
"""
import base64
import hashlib
import os
import secrets
import sys

ITERATIONS = 100_000  # batas maksimum PBKDF2 di Cloudflare Workers

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def hash_password(password):
    salt = secrets.token_bytes(16)
    dk = hashlib.pbkdf2_hmac("sha256", password.encode(), salt, ITERATIONS, dklen=32)
    b64 = lambda b: base64.b64encode(b).decode()
    return f"pbkdf2${ITERATIONS}${b64(salt)}${b64(dk)}"


def main():
    if len(sys.argv) < 3:
        print(__doc__)
        return 1
    email, nama = sys.argv[1].strip().lower(), sys.argv[2].strip()
    password = secrets.token_urlsafe(9)
    q = lambda v: "'" + v.replace("'", "''") + "'"
    sql = (
        "INSERT INTO users (email, nama, role, password_hash, must_change) "
        f"VALUES ({q(email)}, {q(nama)}, 'admin', {q(hash_password(password))}, 1) "
        "ON CONFLICT(email) DO UPDATE SET password_hash = excluded.password_hash, role = 'admin', "
        "must_change = 1, active = 1, password_version = password_version + 1;\n"
    )
    with open(os.path.join(ROOT, "seed", "admin.sql"), "w", encoding="utf-8") as f:
        f.write(sql)
    out = os.path.join(os.path.dirname(ROOT), "admin-login-awal.txt")
    with open(out, "w", encoding="utf-8") as f:
        f.write(
            "Login awal dashboard SHE Report\n"
            "Link     : https://she-form-app.aurora-astra-agro.workers.dev/login\n"
            f"Email    : {email}\nPassword : {password}\n\n"
            "Setelah login pertama Anda akan diminta mengganti password.\n"
            "Hapus file ini setelah password diganti.\n"
        )
    print("seed/admin.sql dan admin-login-awal.txt dibuat")
    return 0


if __name__ == "__main__":
    sys.exit(main())
