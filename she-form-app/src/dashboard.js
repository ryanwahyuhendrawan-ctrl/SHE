// API dashboard (wajib login): ringkasan, daftar laporan, kepatuhan, hapus laporan
import { json } from "./auth.js";

export const TABLES = { atrisk: "atrisk_reports", nearmiss: "nearmiss_reports", kesehatan: "kesehatan_reports", apd: "apd_reports", cka: "cka_reports" };
// Tabel anak yang ikut dihapus bersama laporannya (kolom report_id)
const WORKERS = { atrisk: "atrisk_workers", cka: "cka_workers", apd: "apd_checks" };
export const FILE_COLUMNS = { atrisk: ["foto_key"], nearmiss: ["foto_lokasi_key"], kesehatan: [], apd: ["foto_key"], cka: ["video_key", "foto_jsa_key"] };

// Filter umum: tanggal (from/to), site, departemen, afd -> potongan WHERE + binds
function filters(params, alias = "") {
  const p = alias ? alias + "." : "";
  const where = [];
  const binds = [];
  const add = (sql, v) => {
    if (v) {
      where.push(sql);
      binds.push(v);
    }
  };
  add(`${p}tanggal >= ?`, params.get("from"));
  add(`${p}tanggal <= ?`, params.get("to"));
  add(`${p}site = ?`, params.get("site"));
  add(`${p}departemen = ?`, params.get("departemen"));
  add(`${p}afd_bagian = ?`, params.get("afd"));
  add(`${p}mandor_npk = ?`, params.get("mandor"));
  add(`${p}askep_npk = ?`, params.get("askep"));
  return { sql: where.length ? "WHERE " + where.join(" AND ") : "", and: where.length ? " AND " + where.join(" AND ") : "", binds };
}

// Filter status (tab di dashboard). MENUNGGU = belum diotorisasi asisten; SIAP = bisa diverifikasi SHE.
const BISA_VERIFIKASI = "(butuh_otorisasi = 0 OR authorized_at IS NOT NULL)";
function statusSql(status, alias = "") {
  const p = alias ? alias + "." : "";
  if (["VERIFIED", "PERBAIKAN", "AUTHORIZED"].includes(status)) return [`${p}status = ?`, [status]];
  if (status === "MENUNGGU") return [`${p}status IN ('UPLOADED', 'PERBAIKAN') AND ${p}butuh_otorisasi = 1 AND ${p}authorized_at IS NULL`, []];
  if (status === "SIAP") return [`${p}status IN ('UPLOADED', 'AUTHORIZED') AND (${p}butuh_otorisasi = 0 OR ${p}authorized_at IS NOT NULL)`, []];
  if (status === "UPLOADED") return [`${p}status = 'UPLOADED'`, []];
  return [null, []];
}

const all = (env, sql, binds) => env.DB.prepare(sql).bind(...binds).all().then((r) => r.results);

async function summary(env, params) {
  const f = filters(params);
  const from = params.get("from");
  const to = params.get("to");
  const days = from && to ? (new Date(to) - new Date(from)) / 864e5 + 1 : 999;
  // Rentang <= 45 hari: per hari; lebih panjang: per minggu (mulai Senin)
  const period = days <= 45 ? "tanggal" : "date(tanggal, '-6 days', 'weekday 1')";

  const union = Object.entries(TABLES)
    .map(([type, t]) => `SELECT '${type}' AS type, ${period} AS periode, afd_bagian FROM ${t} ${f.sql}`)
    .join(" UNION ALL ");
  const unionBinds = Object.keys(TABLES).flatMap(() => f.binds);

  const [totals, trend, perAfd, topAtrisk, topNearmiss, sumber] = await Promise.all([
    all(
      env,
      `SELECT
         (SELECT count(*) FROM atrisk_reports ${f.sql}) AS atrisk_total,
         (SELECT count(*) FROM atrisk_reports WHERE atrisk = 'ADA'${f.and}) AS atrisk_ada,
         (SELECT count(*) FROM atrisk_workers w JOIN atrisk_reports r ON r.id = w.report_id WHERE r.atrisk = 'ADA'${filters(params, "r").and}) AS atrisk_pekerja,
         (SELECT count(*) FROM nearmiss_reports ${f.sql}) AS nearmiss_total,
         (SELECT count(*) FROM nearmiss_reports WHERE nearmiss = 'ADA'${f.and}) AS nearmiss_ada,
         (SELECT count(*) FROM nearmiss_reports WHERE kategori = 'LINGKUNGAN'${f.and}) AS nearmiss_lingkungan,
         (SELECT count(*) FROM nearmiss_reports WHERE kategori = 'PERILAKU'${f.and}) AS nearmiss_perilaku,
         (SELECT count(*) FROM cka_reports ${f.sql}) AS cka_total,
         (SELECT count(*) FROM cka_reports WHERE referensi = 'SOP/IK'${f.and}) AS cka_sop,
         (SELECT count(*) FROM cka_reports WHERE referensi = 'JSA'${f.and}) AS cka_jsa,
         (SELECT count(*) FROM cka_workers w JOIN cka_reports r ON r.id = w.report_id ${filters(params, "r").sql}) AS cka_pekerja,
         (SELECT count(*) FROM kesehatan_reports ${f.sql}) AS kesehatan_total,
         (SELECT count(*) FROM kesehatan_reports WHERE hasil_fatigue = 'TIDAK LULUS'${f.and}) AS kesehatan_tidak_lulus,
         (SELECT count(*) FROM kesehatan_reports WHERE lanjut_test = 'TIDAK'${f.and}) AS kesehatan_tanpa_test,
         (SELECT count(*) FROM kesehatan_reports WHERE suhu >= 37${f.and}) AS kesehatan_suhu_tinggi,
         (SELECT count(*) FROM apd_reports ${f.sql}) AS apd_total,
         (SELECT count(*) FROM apd_reports WHERE hasil = 'TIDAK SESUAI'${f.and}) AS apd_tidak_sesuai,
         (SELECT coalesce(sum(jumlah_rusak), 0) FROM apd_reports ${f.sql}) AS apd_rusak,
         (SELECT coalesce(sum(jumlah_tidak_bawa), 0) FROM apd_reports ${f.sql}) AS apd_tidak_bawa`,
      [
        ...f.binds, ...f.binds, ...f.binds, ...f.binds, ...f.binds, ...f.binds,
        ...f.binds, ...f.binds, ...f.binds, ...f.binds, ...f.binds,
        ...f.binds, ...f.binds, ...f.binds, ...f.binds,
        ...f.binds, ...f.binds, ...f.binds, ...f.binds,
      ]
    ),
    all(env, `SELECT type, periode, count(*) AS n FROM (${union}) GROUP BY type, periode ORDER BY periode`, unionBinds),
    all(env, `SELECT type, afd_bagian, count(*) AS n FROM (${union}) GROUP BY type, afd_bagian`, unionBinds),
    all(
      env,
      `SELECT r.kode_atrisk AS kode, c.perilaku AS label, count(*) AS n
       FROM atrisk_reports r LEFT JOIN atrisk_codes c ON c.kode = r.kode_atrisk
       WHERE r.atrisk = 'ADA'${filters(params, "r").and} GROUP BY r.kode_atrisk ORDER BY n DESC, kode`,
      f.binds
    ),
    all(
      env,
      `SELECT r.kode_nearmiss AS kode, c.deskripsi AS label, count(*) AS n
       FROM nearmiss_reports r LEFT JOIN nearmiss_codes c ON c.kode = r.kode_nearmiss
       WHERE r.nearmiss = 'ADA'${filters(params, "r").and} GROUP BY r.kode_nearmiss ORDER BY n DESC, kode`,
      f.binds
    ),
    all(
      env,
      `SELECT s.nama AS label, count(*) AS n FROM nearmiss_reports r JOIN sumber_info s ON s.kode = r.sumber_info
       WHERE r.nearmiss = 'ADA'${filters(params, "r").and} GROUP BY s.nama ORDER BY n DESC`,
      f.binds
    ),
  ]);
  return json({ granularity: period === "tanggal" ? "hari" : "minggu", totals: totals[0], trend, perAfd, topAtrisk, topNearmiss, sumber });
}

export const LIST_SQL = {
  kesehatan: "SELECT r.* FROM kesehatan_reports r",
  apd: `SELECT r.*, (SELECT group_concat(apd || ': ' || kondisi, '; ') FROM (
           SELECT apd, kondisi FROM apd_checks c WHERE c.report_id = r.id ORDER BY urutan)) AS kondisi_apd
        FROM apd_reports r`,
  atrisk: `SELECT r.*, c.perilaku AS kode_label,
             (SELECT group_concat(npk || ' - ' || nama, '; ') FROM atrisk_workers w WHERE w.report_id = r.id) AS pekerja,
             (SELECT json_group_array(json_object('npk', w.npk, 'nama', w.nama, 'jabatan',
                (SELECT MIN(e.jabatan) FROM employees e WHERE e.role = 'KARYAWAN' AND e.site = r.site AND e.npk = w.npk)))
              FROM atrisk_workers w WHERE w.report_id = r.id) AS pekerja_json
           FROM atrisk_reports r LEFT JOIN atrisk_codes c ON c.kode = r.kode_atrisk`,
  nearmiss: `SELECT r.*, c.deskripsi AS kode_label, s.nama AS sumber_label
             FROM nearmiss_reports r LEFT JOIN nearmiss_codes c ON c.kode = r.kode_nearmiss
             LEFT JOIN sumber_info s ON s.kode = r.sumber_info`,
  cka: `SELECT r.*, (SELECT group_concat(npk || ' - ' || nama, '; ') FROM cka_workers w WHERE w.report_id = r.id) AS pekerja,
          (SELECT json_group_array(json_object('npk', w.npk, 'nama', w.nama, 'jabatan',
                (SELECT MIN(e.jabatan) FROM employees e WHERE e.role = 'KARYAWAN' AND e.site = r.site AND e.npk = w.npk)))
              FROM cka_workers w WHERE w.report_id = r.id) AS pekerja_json
        FROM cka_reports r`,
};

async function reports(env, params) {
  const type = params.get("type");
  if (!LIST_SQL[type]) return json({ error: "type tidak valid" }, 400);
  const f = filters(params, "r");
  const [ss, sbinds] = statusSql(params.get("status"), "r");
  if (ss) {
    f.sql += (f.sql ? " AND " : "WHERE ") + ss;
    f.binds.push(...sbinds);
  }
  const limit = Math.min(Number(params.get("limit")) || 50, 5000);
  const offset = Math.max(Number(params.get("offset")) || 0, 0);
  const [rows, count] = await Promise.all([
    all(env, `${LIST_SQL[type]} ${f.sql} ORDER BY r.tanggal DESC, r.id DESC LIMIT ? OFFSET ?`, [...f.binds, limit, offset]),
    all(env, `SELECT count(*) AS n FROM ${TABLES[type]} r ${f.sql}`, f.binds),
  ]);
  return json({ rows, total: count[0].n });
}

// Tabel monitoring: baris = mandor & supervisor (struktur + siapa pun yang melapor), kolom = tanggal,
// isi = jumlah laporan & yang Verified untuk satu jenis laporan. Maksimal 62 hari (diambil dari tanggal akhir).
const isDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v ?? "");
async function matrix(env, params) {
  const type = params.get("type");
  if (!TABLES[type]) return json({ error: "type tidak valid" }, 400);
  const to = isDate(params.get("to")) ? params.get("to") : new Date(Date.now() + 9 * 36e5).toISOString().slice(0, 10);
  const minFrom = new Date(new Date(to + "T00:00:00Z").getTime() - 61 * 864e5).toISOString().slice(0, 10);
  let from = isDate(params.get("from")) ? params.get("from") : minFrom;
  const capped = from < minFrom;
  if (capped) from = minFrom;
  if (from > to) return json({ error: "Rentang tanggal tidak valid" }, 400);

  const site = params.get("site");
  const dept = params.get("departemen");
  const afd = params.get("afd");
  // Orang di struktur (sesuai filter site / departemen / afd)
  const sw = [];
  const sb = [];
  if (site) { sw.push("s.site = ?"); sb.push(site); }
  if (afd) { sw.push("s.afd_bagian = ?"); sb.push(afd); }
  if (dept) { sw.push("EXISTS (SELECT 1 FROM bagian b WHERE b.site = s.site AND b.kode = s.afd_bagian AND b.departemen = ?)"); sb.push(dept); }
  if (params.get("askep")) { sw.push("s.askep_npk = ?"); sb.push(params.get("askep")); }
  const { results: struktur } = await env.DB.prepare(
    `SELECT s.* FROM struktur s ${sw.length ? "WHERE " + sw.join(" AND ") : ""} ORDER BY s.site, s.urutan`
  ).bind(...sb).all();

  // Laporan dalam rentang (filter sama dengan daftar laporan)
  const fp = new URLSearchParams(params);
  fp.set("from", from);
  fp.set("to", to);
  fp.delete("mandor");
  const f = filters(fp);
  let where = f.sql;
  const binds = [...f.binds];
  const [ss, sbinds] = statusSql(params.get("status"));
  if (ss) {
    where += (where ? " AND " : "WHERE ") + ss;
    binds.push(...sbinds);
  }
  const { results: counts } = await env.DB.prepare(
    `SELECT site, mandor_npk AS npk, MAX(mandor_nama) AS nama, MAX(asisten_nama) AS asisten, tanggal,
            count(*) AS n, sum(status = 'VERIFIED') AS verified, sum(status = 'PERBAIKAN') AS perbaikan,
            sum(status IN ('UPLOADED', 'PERBAIKAN') AND butuh_otorisasi = 1 AND authorized_at IS NULL) AS menunggu, sum(status = 'AUTHORIZED') AS authorized
     FROM ${TABLES[type]} ${where} GROUP BY site, mandor_npk, tanggal`
  ).bind(...binds).all();

  const people = [];
  const seen = new Set();
  const add = (p) => {
    const k = p.site + "|" + p.npk;
    if (!p.npk || seen.has(k)) return;
    seen.add(k);
    people.push(p);
  };
  // Per asisten: mandor dulu, lalu supervisor
  const byAsisten = new Map();
  for (const r of struktur) {
    const k = r.site + "|" + r.asisten_npk;
    if (!byAsisten.has(k)) byAsisten.set(k, []);
    byAsisten.get(k).push(r);
  }
  for (const rows of byAsisten.values()) {
    for (const r of rows) add({ site: r.site, npk: r.mandor_npk, nama: r.mandor_nama, peran: "Mandor", asisten: r.asisten_nama });
    for (const r of rows) if (r.spv_npk) add({ site: r.site, npk: r.spv_npk, nama: r.spv_nama, peran: "Supervisor", asisten: r.asisten_nama });
  }
  // Pelapor yang tidak ada di struktur tetap ditampilkan (di akhir)
  for (const c of counts) add({ site: c.site, npk: c.npk, nama: c.nama, peran: "Di luar struktur", asisten: c.asisten });

  const cells = {};
  for (const c of counts) (cells[c.site + "|" + c.npk] ??= {})[c.tanggal] = [c.n, c.verified, c.perbaikan, c.menunggu, c.authorized];
  return json({ from, to, capped, people, cells });
}

// Jumlah laporan per mandor (+ supervisor) / asisten (termasuk yang belum pernah melapor)
async function kepatuhan(env, params) {
  const asisten = params.get("role") === "ASISTEN";
  const roles = asisten ? ["ASISTEN"] : ["MANDOR", "SPV"];
  const col = asisten ? "asisten_npk" : "mandor_npk";
  const dateWhere = [];
  const dateBinds = [];
  for (const [key, op] of [["from", ">="], ["to", "<="]]) {
    if (params.get(key)) {
      dateWhere.push(`r.tanggal ${op} ?`);
      dateBinds.push(params.get(key));
    }
  }
  const dw = dateWhere.length ? " AND " + dateWhere.join(" AND ") : "";
  const count = (t) => `(SELECT count(*) FROM ${t} r WHERE r.${col} = e.npk AND r.site = e.site${dw})`;
  const site = params.get("site");
  // Supervisor hanya yang ada di struktur (Bidan/Perawat/Guru dari DB SPV tidak dihitung, sama seperti di form)
  const spvFilter = asisten ? "" : " AND (e.role <> 'SPV' OR e.npk IN (SELECT spv_npk FROM struktur s WHERE s.site = e.site))";
  // Filter departemen / afd: dari posisi orang di struktur (atau afd di data karyawan bila tidak ada di struktur)
  const dept = params.get("departemen");
  const afd = params.get("afd");
  let orgFilter = "";
  const orgBinds = [];
  if (dept || afd) {
    const cond = [];
    if (dept) { cond.push("b.departemen = ?"); orgBinds.push(dept); }
    if (afd) { cond.push("b.kode = ?"); orgBinds.push(afd); }
    orgFilter = ` AND EXISTS (SELECT 1 FROM bagian b WHERE b.site = e.site AND ${cond.join(" AND ")} AND (b.kode = e.afd OR EXISTS (
      SELECT 1 FROM struktur s WHERE s.site = e.site AND s.afd_bagian = b.kode AND e.npk IN (s.mandor_npk, s.spv_npk, s.asisten_npk))))`;
  }
  // Mandor/supervisor: posisi pertama di struktur (asisten + afd/bagian) untuk pengelompokan di tabel
  const pos = (field) =>
    `(SELECT s.${field} FROM struktur s WHERE s.site = e.site AND e.npk IN (s.mandor_npk, s.spv_npk) ORDER BY s.urutan LIMIT 1)`;
  const posCols = asisten
    ? ""
    : `, ${pos("asisten_nama")} AS asisten_nama, ${pos("afd_bagian")} AS afd_bagian, ${pos("urutan")} AS urutan,
       ${pos("askep_npk")} AS askep_npk, ${pos("askep_nama")} AS askep_nama`;
  const order = asisten
    ? "total ASC, nama"
    : "site, asisten_nama IS NULL, afd_bagian, asisten_nama, peran, urutan, nama";
  const { results } = await env.DB.prepare(
    `SELECT site, npk, nama, jabatan, peran, atrisk, nearmiss, kesehatan, cka, atrisk + nearmiss + kesehatan + cka AS total
       ${asisten ? "" : ", asisten_nama, afd_bagian, askep_npk, askep_nama"} FROM (
       SELECT e.site, e.npk, e.nama, MIN(e.jabatan) AS jabatan, MIN(e.role) AS peran,
         ${count("atrisk_reports")} AS atrisk, ${count("nearmiss_reports")} AS nearmiss,
         ${count("kesehatan_reports")} AS kesehatan, ${count("cka_reports")} AS cka${posCols}
       FROM employees e WHERE e.role IN (${roles.map(() => "?").join(", ")})${spvFilter}${site ? " AND e.site = ?" : ""}${orgFilter}
       GROUP BY e.site, e.npk, e.nama
     ) ORDER BY ${order}`
  )
    .bind(...dateBinds, ...dateBinds, ...dateBinds, ...dateBinds, ...roles, ...(site ? [site] : []), ...orgBinds)
    .all();
  return json(results);
}

async function deleteReport(env, type, id) {
  const table = TABLES[type];
  if (!table) return json({ error: "type tidak valid" }, 400);
  const row = await env.DB.prepare(`SELECT * FROM ${table} WHERE id = ?`).bind(id).first();
  if (!row) return json({ error: "Laporan tidak ditemukan" }, 404);
  const stmts = [env.DB.prepare(`DELETE FROM ${table} WHERE id = ?`).bind(id)];
  if (WORKERS[type]) stmts.unshift(env.DB.prepare(`DELETE FROM ${WORKERS[type]} WHERE report_id = ?`).bind(id));
  await env.DB.batch(stmts);
  const keys = FILE_COLUMNS[type].map((c) => row[c]).filter(Boolean);
  if (keys.length) await env.FOTO.delete(keys);
  return json({ ok: true });
}

// Verifikasi banyak laporan sekaligus: body { items: [{ type, id }, ...] }
async function verifyReports(request, env, user) {
  const { items } = await request.json();
  if (!Array.isArray(items) || !items.length) return json({ error: "Tidak ada laporan yang dipilih" }, 400);
  if (items.length > 500) return json({ error: "Maksimal 500 laporan sekali verifikasi" }, 400);
  const stmts = [];
  for (const { type, id } of items) {
    if (!TABLES[type] || !Number.isInteger(id)) return json({ error: "Data laporan tidak valid" }, 400);
    stmts.push(
      env.DB.prepare(
        `UPDATE ${TABLES[type]} SET status = 'VERIFIED', verified_at = datetime('now'), verified_by = ? WHERE id = ? AND status <> 'VERIFIED'
         AND ${BISA_VERIFIKASI}`
      ).bind(user.nama, id)
    );
  }
  const res = await env.DB.batch(stmts);
  return json({ verified: res.reduce((a, r) => a + (r.meta?.changes ?? 0), 0) });
}

// Catatan verifikasi: body { items: [{ type, id }, ...], catatan } -> status PERBAIKAN, catatan terbaca di Cek Status
async function noteReports(request, env, user) {
  const { items, catatan } = await request.json();
  const text = String(catatan ?? "").trim().slice(0, 500);
  if (!text) return json({ error: "Catatan wajib diisi" }, 400);
  if (!Array.isArray(items) || !items.length) return json({ error: "Tidak ada laporan yang dipilih" }, 400);
  if (items.length > 500) return json({ error: "Maksimal 500 laporan sekali beri catatan" }, 400);
  const stmts = [];
  for (const { type, id } of items) {
    if (!TABLES[type] || !Number.isInteger(id)) return json({ error: "Data laporan tidak valid" }, 400);
    stmts.push(
      env.DB.prepare(
        `UPDATE ${TABLES[type]} SET status = 'PERBAIKAN', catatan_verifikasi = ?, catatan_at = datetime('now'), catatan_by = ?,
           verified_at = NULL, verified_by = NULL WHERE id = ?`
      ).bind(text, user.nama, id)
    );
  }
  const res = await env.DB.batch(stmts);
  return json({ updated: res.reduce((a, r) => a + (r.meta?.changes ?? 0), 0) });
}

// Otorisasi oleh asisten (akun askep dipakai bersama): body { items: [{ type, id }], asisten_npk }
async function asistenSaya(env, user) {
  const { results } = await env.DB.prepare(
    `SELECT DISTINCT site, asisten_npk AS npk, asisten_nama AS nama FROM struktur WHERE askep_npk = ? ORDER BY site, asisten_nama`
  ).bind(user.askep_npk).all();
  return results;
}
async function authorizeReports(request, env, user) {
  const { items, asisten_npk } = await request.json();
  const asisten = (await asistenSaya(env, user)).find((a) => a.npk === asisten_npk);
  if (!asisten) return json({ error: "Pilih nama Asisten yang melakukan otorisasi" }, 400);
  if (!Array.isArray(items) || !items.length) return json({ error: "Tidak ada laporan yang dipilih" }, 400);
  if (items.length > 500) return json({ error: "Maksimal 500 laporan sekali otorisasi" }, 400);
  const stmts = [];
  for (const { type, id } of items) {
    if (!TABLES[type] || !Number.isInteger(id)) return json({ error: "Data laporan tidak valid" }, 400);
    stmts.push(
      env.DB.prepare(
        `UPDATE ${TABLES[type]} SET status = CASE WHEN status = 'UPLOADED' THEN 'AUTHORIZED' ELSE status END,
           authorized_at = datetime('now'), authorized_by = ?, authorized_npk = ?
         WHERE id = ? AND askep_npk = ? AND butuh_otorisasi = 1 AND authorized_at IS NULL AND status IN ('UPLOADED', 'PERBAIKAN')`
      ).bind(asisten.nama, asisten.npk, id, user.askep_npk)
    );
  }
  const res = await env.DB.batch(stmts);
  return json({ authorized: res.reduce((a, r) => a + (r.meta?.changes ?? 0), 0) });
}

// Akun askep: hanya lihat laporan wilayahnya (askep_npk) dan otorisasi
async function handleAskep(request, env, pathname, params, user) {
  if (!user.askep_npk) return json({ error: "Akun askep belum terhubung ke data askep" }, 403);
  params.set("askep", user.askep_npk);
  if (request.method === "GET") {
    if (pathname === "/api/dashboard/reports") return reports(env, params);
    if (pathname === "/api/dashboard/matrix") return matrix(env, params);
    if (pathname === "/api/dashboard/asisten-saya") return json(await asistenSaya(env, user));
  }
  if (pathname === "/api/reports/authorize" && request.method === "POST") return authorizeReports(request, env, user);
  return json({ error: "Tidak diizinkan untuk akun Askep" }, 403);
}

// Router /api/dashboard/* dan /api/reports/* (sudah dipastikan login oleh pemanggil)
export async function handleDashboard(request, env, pathname, params, user) {
  if (user.role === "askep") return handleAskep(request, env, pathname, params, user);
  params.delete("askep");
  if (request.method === "GET") {
    if (pathname === "/api/dashboard/summary") return summary(env, params);
    if (pathname === "/api/dashboard/reports") return reports(env, params);
    if (pathname === "/api/dashboard/kepatuhan") return kepatuhan(env, params);
    if (pathname === "/api/dashboard/matrix") return matrix(env, params);
  }
  if (pathname === "/api/reports/verify" && request.method === "POST") return verifyReports(request, env, user);
  if (pathname === "/api/reports/note" && request.method === "POST") return noteReports(request, env, user);
  const m = pathname.match(/^\/api\/reports\/(atrisk|nearmiss|kesehatan|apd|cka)\/(\d+)$/);
  if (m && request.method === "DELETE") return deleteReport(env, m[1], Number(m[2]));
  return json({ error: "Not found" }, 404);
}
