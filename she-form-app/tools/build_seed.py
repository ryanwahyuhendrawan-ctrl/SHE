"""Bangun seed/seed.sql dari 'Project Report SHE.xlsx' (folder induk).

Jalankan: python -I tools/build_seed.py [Project Report SHE.xlsx] [LK3 Leader - rev.xlsx]
Kalau file Excel sedang dibuka, file disalin dulu ke folder temp agar bisa dibaca.
Daftar mandor diambil dari sheet 'DB Askep to Mandor' (file LK3 Leader) bila ada,
selain itu dari sheet 'DB MANDOR'.
"""
import os
import shutil
import sys
import tempfile

import openpyxl

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
XLSX = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(ROOT), "Project Report SHE.xlsx")
LK3 = sys.argv[2] if len(sys.argv) > 2 else os.path.join(os.path.dirname(ROOT), "LK3 Leader - rev.xlsx")
OUT = os.path.join(ROOT, "seed", "seed.sql")
HIERARKI_SHEET = "DB Askep to Mandor"

# Kode AFDELING di DB KARYAWAN -> departemen
DEPT_BY_AFD = {
    "TEK": "TEKNIK",
    "ADM": "ADMINISTRASI",
    "PBR": "PABRIK",
    "PLB": "PELABUHAN",
    "STAFF": "STAFF ADM",
}

# Pilihan Afd/Bagian untuk departemen non-tanaman (urutan = urutan di dropdown).
# Departemen yang tidak ada di sini memakai kode AFDELING dari DB Karyawan.
SUB_BAGIAN = {
    "ADMINISTRASI": ["HRGA", "Keuangan", "Gudang"],
    "TEKNIK": ["Fasilitas", "Workshop"],
    "PABRIK": ["Proses", "Maintenance", "LQC"],
    "STAFF ADM": ["CDO", "Dokter", "SHE", "HPT", "Fire Management"],
}


def q(v):
    if v is None:
        return "NULL"
    return "'" + str(v).strip().replace("'", "''") + "'"


def npk(v):
    s = str(v).strip()
    if s.endswith(".0"):
        s = s[:-2]
    return s.zfill(7) if s.isdigit() else s


def site_of(v):
    # BIM1 -> BIM, PPS1 -> PPS
    return str(v).strip().rstrip("0123456789")


def load(path=XLSX):
    try:
        return openpyxl.load_workbook(path, data_only=True)
    except PermissionError:
        tmp = os.path.join(tempfile.mkdtemp(), "src.xlsx")
        shutil.copyfile(path, tmp)
        return openpyxl.load_workbook(tmp, data_only=True)


# Jabatan Asisten di sheet struktur -> kode Afd/Bagian di form
AFD_DARI_ASISTEN = {"HR": "HRGA", "Infrastruktur": "Fasilitas", "Pelabuhan": "PLB"}


def afd_dari_asisten(jabatan):
    j = str(jabatan or "").strip()
    for prefix in ("Afdeling ", "Plasma "):
        if j.startswith(prefix):
            return j[len(prefix):]
    return AFD_DARI_ASISTEN.get(j, j)


def hierarki_rows(wb):
    """Baris sheet 'DB Askep to Mandor' (B:U) yang lengkap, tanpa status RESIGN (kolom U)."""
    out = []
    for row in wb[HIERARKI_SHEET].iter_rows(min_row=5, values_only=True):
        r = (list(row) + [None] * 21)[:21]
        if not r[1] or not r[11] or not r[12] or str(r[20] or "").strip().upper() == "RESIGN":
            continue
        out.append({
            "site": site_of(r[1]), "afd": afd_dari_asisten(r[7]),
            "askep": (npk(r[2]), r[3], r[4]), "asisten": (npk(r[5]), r[6], r[7]),
            "spv": (npk(r[8]), r[9], r[10]) if r[8] else (None, None, None),
            "mandor": (npk(r[11]), r[12], r[13]),
        })
    return out


def mandor_from_hierarki(rows):
    out, seen = [], set()
    for r in rows:
        key = (r["site"], r["mandor"][0])
        if key not in seen:
            seen.add(key)
            out.append(("MANDOR", r["site"], None, key[1], r["mandor"][1], r["mandor"][2]))
    return out


def struktur_sql(rows):
    vals = []
    for i, r in enumerate(rows):
        spv = r["spv"] if r["spv"][0] != r["mandor"][0] else (None, None, None)  # mandor = spv sendiri
        cells = [r["site"], r["afd"], *r["mandor"], *spv, *r["asisten"], *r["askep"]]
        vals.append("(" + ",".join(q(v) for v in cells) + f",{i})")
    return ("INSERT INTO struktur (site, afd_bagian, mandor_npk, mandor_nama, mandor_jabatan, spv_npk, spv_nama, spv_jabatan, "
            "asisten_npk, asisten_nama, asisten_jabatan, askep_npk, askep_nama, askep_jabatan, urutan) VALUES\n"
            + ",\n".join(vals) + ";")


def main():
    wb = load()
    lines = [f"DELETE FROM {t};" for t in
             ("employees", "bagian", "atrisk_codes", "nearmiss_codes", "sumber_info", "sop", "struktur")]
    emp = []
    bagian = set()

    for sheet in ("DB KARYAWAN PPS", "DB KARYAWAN BIM"):
        ws = wb[sheet]
        for row in ws.iter_rows(min_row=5, values_only=True):
            site, afd, pid, nama, jabatan = (list(row) + [None] * 5)[:5]
            if not site or not pid or not nama or site == "SITE":
                continue
            afd = str(afd).strip() if afd else None
            emp.append(("KARYAWAN", str(site).strip(), afd, npk(pid), nama, jabatan))
            if afd:
                bagian.add((str(site).strip(), DEPT_BY_AFD.get(afd, "TANAMAN"), afd))

    hierarki = next((w for w in (load(LK3) if os.path.exists(LK3) else None, wb)
                     if w is not None and HIERARKI_SHEET in w.sheetnames), None)
    sheets = [("DB ASKEP", "ASKEP"), ("DB ASISTEN", "ASISTEN"), ("DB SPV", "SPV")]
    struktur = hierarki_rows(hierarki) if hierarki else []
    if hierarki:
        emp += mandor_from_hierarki(struktur)
        lines.append(struktur_sql(struktur))
    else:
        sheets.append(("DB MANDOR", "MANDOR"))

    for sheet, role in sheets:
        ws = wb[sheet]
        for row in ws.iter_rows(min_row=3, values_only=True):
            site, pid, nama, jabatan = (list(row) + [None] * 4)[:4]
            if not site or not pid or not nama:
                continue
            emp.append((role, site_of(site), None, npk(pid), nama, jabatan))

    for i in range(0, len(emp), 200):
        chunk = emp[i:i + 200]
        vals = ",\n".join("(" + ",".join(q(v) for v in e) + ")" for e in chunk)
        lines.append("INSERT INTO employees (role, site, afd, npk, nama, jabatan) VALUES\n" + vals + ";")

    rows = []
    for site, dept in sorted({(s, d) for s, d, _ in bagian}):
        # Afdeling inti (OA, OB, ...) lebih dulu, lalu plasma (BA, BB)
        kodes = SUB_BAGIAN.get(dept) or sorted(
            (k for s, d, k in bagian if s == site and d == dept), key=lambda k: (not k.startswith("O"), k))
        rows += [(site, dept, k, i) for i, k in enumerate(kodes)]
    vals = ",\n".join(f"({q(s)},{q(d)},{q(k)},{i})" for s, d, k, i in rows)
    lines.append("INSERT INTO bagian (site, departemen, kode, urutan) VALUES\n" + vals + ";")

    # Tabel CODE AT RISK BEHAVIOR (MS KARTU BAGIAN BELAKANG, K10:N19).
    # Di Excel kolom CODE kosong, jadi kode dibuat berurutan ARB01, ARB02, ...
    ws = wb["MS (KARTU BAGIAN BELAKANG)"]
    codes = []
    for r in range(10, 40):
        perilaku = ws.cell(r, 11).value
        if not perilaku:
            break
        codes.append((f"ARB{len(codes) + 1:02d}", perilaku, ws.cell(r, 13).value, ws.cell(r, 14).value))
    vals = ",\n".join("(" + ",".join(q(v) for v in c) + ")" for c in codes)
    lines.append("INSERT INTO atrisk_codes (kode, perilaku, perilaku_diamati, kategori) VALUES\n" + vals + ";")

    # Kode Nearmiss (B4:B13). Kolom Code juga kosong, jadi dibuat NM01, NM02, ...
    nm = []
    for r in range(4, 17):
        desc = ws.cell(r, 2).value
        if not desc:
            break
        nm.append((f"NM{len(nm) + 1:02d}", desc))
    vals = ",\n".join(f"({q(k)},{q(d)})" for k, d in nm)
    lines.append("INSERT INTO nearmiss_codes (kode, deskripsi) VALUES\n" + vals + ";")

    # Sumber Informasi (K4:L6)
    sumber = []
    for r in range(4, 9):
        kode, nama = ws.cell(r, 11).value, ws.cell(r, 12).value
        if not kode or not nama:
            break
        sumber.append((kode, nama))
    vals = ",\n".join(f"({q(k)},{q(n)})" for k, n in sumber)
    lines.append("INSERT INTO sumber_info (kode, nama) VALUES\n" + vals + ";")

    # Daftar SOP/IK (MS IK SOP, kolom A:D)
    ws = wb["MS IK SOP"]
    sop = {}
    for row in ws.iter_rows(min_row=2, max_col=4, values_only=True):
        _, dept, nomor, judul = row
        if nomor and judul:
            sop.setdefault(str(nomor).strip(), (dept, judul))
    items = list(sop.items())
    for i in range(0, len(items), 200):
        vals = ",\n".join(f"({q(n)},{q(j)},{q(d)})" for n, (d, j) in items[i:i + 200])
        lines.append("INSERT INTO sop (nomor, judul, dept) VALUES\n" + vals + ";")

    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, "w", encoding="utf-8") as f:
        f.write("\n".join(lines) + "\n")
    print(f"employees={len(emp)} bagian={len(bagian)} atrisk_codes={len(codes)} "
          f"nearmiss_codes={len(nm)} sumber_info={len(sumber)} sop={len(sop)} -> seed/seed.sql")


if __name__ == "__main__":
    sys.exit(main())
