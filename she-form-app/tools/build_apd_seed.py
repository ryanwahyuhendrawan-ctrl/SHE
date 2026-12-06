"""Buat seed/apd.sql dari sheet 'DB APD' di RTW.xlsx (APD wajib per Item Kerja).

Pemakaian: python -I tools/build_apd_seed.py [RTW.xlsx]
"""
import os
import sys

import openpyxl

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
XLSX = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(ROOT), "RTW.xlsx")
OUT = os.path.join(ROOT, "seed", "apd.sql")

# Perbaikan ejaan nama APD dari header sheet
NAMA_APD = {
    "CHEMICAL GOOGLE": "CHEMICAL GOGGLE",
    "BODY HARDNESS": "BODY HARNESS",
    "LIVE VEST": "LIFE VEST",
}


def q(v):
    return "'" + str(v).replace("'", "''") + "'"


def main():
    ws = openpyxl.load_workbook(XLSX, data_only=True)["DB APD"]
    header = {}
    for c in range(5, ws.max_column + 1):
        name = ws.cell(2, c).value
        if name:
            name = " ".join(str(name).split()).upper()
            header[c] = NAMA_APD.get(name, name)
    rows = []
    for r in range(3, ws.max_row + 1):
        dept, bagian, item = (ws.cell(r, c).value for c in (2, 3, 4))
        if not item:
            continue
        # Sel berisi angka 1 atau teks (mis. "LAYAK / RUSAK") = APD wajib
        apd = [name for c, name in header.items() if ws.cell(r, c).value not in (None, "", 0)]
        if not apd:
            continue
        clean = lambda v: " ".join(str(v).split()).upper()
        rows.append((len(rows) + 1, clean(dept), clean(bagian), clean(item), "|".join(apd)))
    with open(OUT, "w", encoding="utf-8") as f:
        f.write("-- Dibuat oleh tools/build_apd_seed.py dari sheet 'DB APD' (RTW.xlsx)\n")
        f.write("DELETE FROM apd_items;\n")
        f.write("INSERT INTO apd_items (id, departemen, bagian, item_kerja, apd) VALUES\n")
        f.write(",\n".join("(%d, %s, %s, %s, %s)" % (i, q(d), q(b), q(it), q(a)) for i, d, b, it, a in rows))
        f.write(";\n")
    print(f"{len(rows)} item kerja -> seed/apd.sql")


if __name__ == "__main__":
    main()
