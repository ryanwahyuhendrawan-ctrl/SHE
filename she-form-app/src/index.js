import { json, handleAuth, requireUser, currentUser } from "./auth.js";
import { handleDashboard, TABLES, FILE_COLUMNS, LIST_SQL } from "./dashboard.js";

const MAX_FOTO_BYTES = 8 * 1024 * 1024;
const MAX_UPLOAD_BYTES = 95 * 1024 * 1024; // batas body request Workers paket gratis = 100 MB

const COMMON_FIELDS = ["tanggal", "site", "departemen", "afd_bagian", "askep_npk", "asisten_npk", "mandor_npk"];

// Grup asisten berdasarkan jabatan; urutan grup = urutan di dropdown
const ASISTEN_GRUP = `CASE
    WHEN jabatan LIKE 'Afdeling%' THEN '1|Afdeling'
    WHEN jabatan LIKE 'Plasma%' THEN '2|Plasma'
    WHEN jabatan IN ('Proses', 'Maintenance', 'LQC') THEN '3|Pabrik'
    WHEN jabatan IN ('Workshop', 'Infrastruktur') THEN '4|Teknik'
    WHEN jabatan = 'Pelabuhan' THEN '5|Pelabuhan'
    WHEN jabatan IN ('HR', 'Keuangan', 'Gudang', 'PSM', 'DOKTER POLIKLINIK') THEN '6|Administrasi'
    ELSE '7|Lain-lain'
  END`;

async function getMaster(env, site) {
  const people = (role) =>
    env.DB.prepare("SELECT npk, nama, MIN(jabatan) AS jabatan FROM employees WHERE role = ? AND site = ? GROUP BY npk, nama ORDER BY nama")
      .bind(role, site)
      .all()
      .then((r) => r.results);
  const asistenByGrup = () =>
    env.DB.prepare(
      `SELECT npk, nama, jabatan, semua_jabatan, substr(g, 3) AS grup FROM (
         SELECT npk, nama, MIN(jabatan) AS jabatan, group_concat(jabatan, '|') AS semua_jabatan, ${ASISTEN_GRUP} AS g
         FROM employees WHERE role = 'ASISTEN' AND site = ? GROUP BY npk, nama
       ) ORDER BY g, jabatan, nama`
    )
      .bind(site)
      .all()
      .then((r) => r.results);
  // Supervisor (DB SPV) setara mandor: tampil di dropdown Mandor dalam grup sendiri.
  // Orang yang ada di kedua daftar cukup muncul sekali, di grup Mandor.
  const mandorDanSpv = () =>
    env.DB.prepare(
      `SELECT npk, nama, MIN(jabatan) AS jabatan, CASE MIN(role) WHEN 'MANDOR' THEN 'Mandor' ELSE 'Supervisor' END AS grup
       FROM employees WHERE role IN ('MANDOR', 'SPV') AND site = ? GROUP BY npk, nama
       ORDER BY MIN(role), nama`
    )
      .bind(site)
      .all()
      .then((r) => r.results);
  const all = (sql) => env.DB.prepare(sql).all().then((r) => r.results);

  const [bagian, askep, asisten, mandor, atriskCodes, nearmissCodes, sumberInfo, struktur, apdItems] = await Promise.all([
    env.DB.prepare("SELECT departemen, kode FROM bagian WHERE site = ? ORDER BY departemen, urutan, kode").bind(site).all().then((r) => r.results),
    people("ASKEP"),
    asistenByGrup(),
    mandorDanSpv(),
    all("SELECT kode, perilaku, perilaku_diamati, kategori FROM atrisk_codes ORDER BY kode"),
    all("SELECT kode, deskripsi FROM nearmiss_codes ORDER BY kode"),
    all("SELECT kode, nama FROM sumber_info ORDER BY kode"),
    env.DB.prepare("SELECT * FROM struktur WHERE site = ? ORDER BY urutan").bind(site).all().then((r) => r.results),
    all("SELECT id, departemen, bagian, item_kerja, apd FROM apd_items ORDER BY id"),
  ]);
  const afdKaryawan = await karyawanAfdSet(env, site);
  for (const a of asisten) {
    a.karyawan_afd = asistenAfds(a.npk, a.semua_jabatan.split("|"), struktur, afdKaryawan);
    delete a.semua_jabatan;
  }
  return { bagian, askep, asisten, mandor, atriskCodes, nearmissCodes, sumberInfo, struktur, apdItems };
}

async function searchPekerja(env, site, q) {
  const like = `%${q}%`;
  const { results } = await env.DB.prepare(
    `SELECT npk, nama, afd, jabatan FROM employees
     WHERE role = 'KARYAWAN' AND site = ? AND (npk LIKE ? OR nama LIKE ?)
     ORDER BY nama LIMIT 20`
  )
    .bind(site, like, like)
    .all();
  return results;
}

// SOP dari departemen yang dipilih ditampilkan paling atas
async function searchSop(env, q, dept) {
  const like = `%${q}%`;
  const { results } = await env.DB.prepare(
    "SELECT nomor, judul, dept FROM sop WHERE nomor LIKE ? OR judul LIKE ? ORDER BY (dept = ?) DESC, dept, nomor LIMIT 30"
  )
    .bind(like, like, dept || "")
    .all();
  return results;
}

function required(fields, names) {
  return names.filter((n) => !String(fields[n] ?? "").trim());
}

// Atasan pelapor. Kalau mandor (atau supervisor) ada di sheet struktur, Supervisor/Asisten/Askep
// diambil dari struktur (di form terkunci). Kalau tidak ada, Askep & Asisten dari pilihan manual.
// Nama selalu diambil dari master agar konsisten dengan NPK.
async function supervisorNames(env, data) {
  const struktur = (col) =>
    env.DB.prepare(`SELECT * FROM struktur WHERE site = ? AND ${col} = ? ORDER BY (afd_bagian = ?) DESC, urutan LIMIT 1`)
      .bind(data.site, data.mandor_npk, data.afd_bagian ?? "")
      .first();
  const asMandor = await struktur("mandor_npk");
  const row = asMandor ?? (await struktur("spv_npk"));
  if (row) {
    data.askep_npk = row.askep_npk;
    data.asisten_npk = row.asisten_npk;
  }
  const nameOf = async (roles, npk) =>
    (await env.DB.prepare(
      `SELECT nama FROM employees WHERE role IN (${roles.map(() => "?").join(", ")}) AND site = ? AND npk = ?`
    )
      .bind(...roles, data.site, npk)
      .first("nama")) ?? null;
  const [askep, asisten, mandor] = await Promise.all([
    nameOf(["ASKEP"], data.askep_npk),
    nameOf(["ASISTEN"], data.asisten_npk),
    nameOf(["MANDOR", "SPV"], data.mandor_npk),
  ]);
  return {
    askep: askep ?? row?.askep_nama ?? null,
    asisten: asisten ?? row?.asisten_nama ?? null,
    mandor: mandor ?? asMandor?.mandor_nama ?? null,
    spv_npk: asMandor?.spv_npk ?? null,
    spv_nama: asMandor?.spv_nama ?? null,
  };
}

// Ringkasan untuk layar "Tersimpan" di form
const savedSummary = (id, data, names) => ({
  id,
  status: "UPLOADED",
  tanggal: data.tanggal,
  mandor: { npk: data.mandor_npk, nama: names.mandor },
  supervisor: names.spv_npk ? { npk: names.spv_npk, nama: names.spv_nama } : null,
  asisten: { npk: data.asisten_npk, nama: names.asisten },
  askep: { npk: data.askep_npk, nama: names.askep },
});

// Status laporan per Asisten untuk satu tanggal (halaman Cek Status, tanpa login).
// Baris: mandor & supervisor di bawah asisten (dari struktur). Kolom: jumlah laporan & yang sudah Verified
// per jenis. Tanpa isi laporan (foto, pekerja, uraian).
// Mandor & supervisor di bawah asisten (dari struktur), mandor dulu lalu supervisor
async function strukturPeople(env, site, asisten) {
  const { results: rows } = await env.DB.prepare(
    "SELECT mandor_npk, mandor_nama, mandor_jabatan, spv_npk, spv_nama, spv_jabatan FROM struktur WHERE site = ? AND asisten_npk = ? ORDER BY urutan"
  )
    .bind(site, asisten)
    .all();
  const people = [];
  const seen = new Set();
  for (const r of rows) {
    for (const [npk, nama, jabatan, peran] of [
      [r.mandor_npk, r.mandor_nama, r.mandor_jabatan, "Mandor"],
      [r.spv_npk, r.spv_nama, r.spv_jabatan, "Supervisor"],
    ]) {
      if (!npk || seen.has(npk)) continue;
      seen.add(npk);
      people.push({ npk, nama, jabatan, peran });
    }
  }
  people.sort((x, y) => (x.peran === y.peran ? 0 : x.peran === "Mandor" ? -1 : 1));
  return people;
}

async function statusAsisten(env, site, asisten, tanggal) {
  const people = await strukturPeople(env, site, asisten);
  if (!people.length) return [];
  const marks = people.map(() => "?").join(", ");
  const counts = await Promise.all(
    ["atrisk", "nearmiss", "kesehatan", "cka"].map((type) =>
      env.DB.prepare(
        `SELECT mandor_npk AS npk, count(*) AS n, sum(status = 'VERIFIED') AS verified, sum(status = 'PERBAIKAN') AS perbaikan FROM ${type}_reports
         WHERE site = ? AND tanggal = ? AND mandor_npk IN (${marks}) GROUP BY mandor_npk`
      )
        .bind(site, tanggal, ...people.map((p) => p.npk))
        .all()
        .then((r) => [type, Object.fromEntries(r.results.map((c) => [c.npk, { n: c.n, verified: c.verified }]))])
    )
  );
  const byType = Object.fromEntries(counts);
  return people.map((p) => ({
    ...p,
    atrisk: byType.atrisk[p.npk] ?? { n: 0, verified: 0 },
    nearmiss: byType.nearmiss[p.npk] ?? { n: 0, verified: 0 },
    kesehatan: byType.kesehatan[p.npk] ?? { n: 0, verified: 0 },
    cka: byType.cka[p.npk] ?? { n: 0, verified: 0 },
  }));
}

// Jabatan Asisten -> kode AFDELING karyawan (DB Karyawan) yang boleh dipilih sebagai pekerja.
// Karyawan STAFF selalu boleh. null = tidak dibatasi (jabatan tak dikenal).
const STATUS_TYPES = ["atrisk", "nearmiss", "cka", "kesehatan", "apd"];
const isDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v ?? "");
const todayWit = () => new Date(Date.now() + 9 * 36e5).toISOString().slice(0, 10);

// Cek Status model tabel: baris mandor/supervisor di bawah asisten, kolom tanggal,
// isi = jumlah laporan & yang sudah Verified untuk satu jenis laporan.
async function statusMatrix(env, p) {
  const site = p.get("site");
  const asisten = p.get("asisten");
  const type = p.get("type");
  const from = p.get("from");
  const to = p.get("to");
  if (!site || !asisten || !STATUS_TYPES.includes(type) || !isDate(from) || !isDate(to) || from > to) {
    return json({ error: "site, asisten, jenis, dan rentang tanggal wajib diisi" }, 400);
  }
  if ((new Date(to) - new Date(from)) / 864e5 > 62) return json({ error: "Rentang tanggal maksimal 62 hari" }, 400);
  const people = await strukturPeople(env, site, asisten);
  const cells = {};
  if (people.length) {
    const { results } = await env.DB.prepare(
      `SELECT mandor_npk AS npk, tanggal, count(*) AS n, sum(status = 'VERIFIED') AS verified, sum(status = 'PERBAIKAN') AS perbaikan,
              sum(status IN ('UPLOADED', 'PERBAIKAN') AND butuh_otorisasi = 1 AND authorized_at IS NULL) AS menunggu, sum(status = 'AUTHORIZED') AS authorized FROM ${TABLES[type]}
       WHERE site = ? AND tanggal BETWEEN ? AND ? AND mandor_npk IN (${people.map(() => "?").join(", ")})
       GROUP BY mandor_npk, tanggal`
    )
      .bind(site, from, to, ...people.map((x) => x.npk))
      .all();
    for (const r of results) (cells[r.npk] ??= {})[r.tanggal] = [r.n, r.verified, r.perbaikan, r.menunggu, r.authorized];
  }
  return json({ people, cells, today: todayWit() });
}

// Rincian laporan satu mandor di satu tanggal (dibuka dari sel tabel). File diganti link publik per laporan.
async function statusDetail(env, p) {
  const site = p.get("site");
  const type = p.get("type");
  const npk = p.get("npk");
  const tanggal = p.get("tanggal");
  if (!site || !npk || !STATUS_TYPES.includes(type) || !isDate(tanggal)) return json({ error: "Parameter tidak lengkap" }, 400);
  const { results } = await env.DB.prepare(`${LIST_SQL[type]} WHERE r.site = ? AND r.mandor_npk = ? AND r.tanggal = ? ORDER BY r.id`)
    .bind(site, npk, tanggal)
    .all();
  return json(
    results.map((r) => {
      const files = [];
      for (const col of FILE_COLUMNS[type]) {
        if (r[col]) files.push({ col, url: `/api/status/file/${type}/${r.id}/${col}`, video: /\.(mp4|mov|webm|3gp|mkv)$/i.test(r[col]) || col === "video_key" });
        delete r[col];
      }
      return { ...r, files };
    })
  );
}

// Foto/video laporan untuk halaman Cek Status (tanpa login), hanya lewat ID laporan + kolom file yang dikenal
async function statusFile(request, env, type, id, col) {
  if (!STATUS_TYPES.includes(type) || !FILE_COLUMNS[type].includes(col)) return new Response("Not found", { status: 404 });
  const key = await env.DB.prepare(`SELECT ${col} FROM ${TABLES[type]} WHERE id = ?`).bind(id).first(col);
  if (!key) return new Response("Not found", { status: 404 });
  return serveFile(request, env, key);
}

// Kirim file R2 dengan dukungan Range supaya video bisa diputar & digeser di HP
async function serveFile(request, env, key) {
  const range = parseRange(request.headers.get("range"));
  let obj = await env.FOTO.head(key);
  if (!obj) return new Response("Not found", { status: 404 });
  const headers = new Headers();
  obj.writeHttpMetadata(headers);
  headers.set("cache-control", "private, max-age=86400");
  headers.set("accept-ranges", "bytes");
  if (range) {
    const offset = range.suffix != null ? Math.max(0, obj.size - range.suffix) : range.start;
    const end = range.suffix != null ? obj.size - 1 : Math.min(range.end ?? obj.size - 1, obj.size - 1);
    if (offset >= obj.size || end < offset) {
      return new Response(null, { status: 416, headers: { "content-range": `bytes */${obj.size}` } });
    }
    obj = await env.FOTO.get(key, { range: { offset, length: end - offset + 1 } });
    headers.set("content-range", `bytes ${offset}-${end}/${obj.size}`);
    return new Response(obj.body, { status: 206, headers });
  }
  obj = await env.FOTO.get(key);
  return new Response(obj.body, { headers });
}

const KARYAWAN_AFD = {
  Proses: "PBR", Maintenance: "PBR", LQC: "PBR",
  Workshop: "TEK", Infrastruktur: "TEK",
  HR: "ADM", Keuangan: "ADM", Gudang: "ADM",
  Pelabuhan: "PLB",
};
// Afd karyawan yang boleh dipilih untuk seorang asisten: dari jabatan asisten (mis. "Afdeling OA" -> OA)
// ditambah semua Afd/Bagian asisten itu di struktur yang juga merupakan afd karyawan
// (mis. Fauzi PPS memegang OA dan OC). null = tidak dibatasi (jabatan tak dikenal).
function asistenAfds(npk, jabatans, struktur, afdKaryawan) {
  const set = new Set(jabatans.map(karyawanAfd).filter(Boolean));
  for (const s of struktur) if (s.asisten_npk === npk && afdKaryawan.has(s.afd_bagian)) set.add(s.afd_bagian);
  return set.size ? [...set] : null;
}
const karyawanAfdSet = (env, site) =>
  env.DB.prepare("SELECT DISTINCT afd FROM employees WHERE role = 'KARYAWAN' AND site = ?")
    .bind(site)
    .all()
    .then((r) => new Set(r.results.map((x) => x.afd)));

function karyawanAfd(jabatan) {
  const j = String(jabatan ?? "").trim();
  const m = j.match(/^(?:Afdeling|Plasma)\s+(\S+)$/i);
  return m ? m[1].toUpperCase() : KARYAWAN_AFD[j] ?? null;
}

// Pekerja harus karyawan di bawah asisten laporan (atau STAFF)
// staff: false = karyawan STAFF ditolak (form RTW)
async function pekerjaError(env, data, { staff = true } = {}) {
  const [jab, struktur, afdKaryawan] = await Promise.all([
    env.DB.prepare("SELECT jabatan FROM employees WHERE role = 'ASISTEN' AND site = ? AND npk = ?").bind(data.site, data.asisten_npk).all(),
    env.DB.prepare("SELECT asisten_npk, afd_bagian FROM struktur WHERE site = ? AND asisten_npk = ?").bind(data.site, data.asisten_npk).all(),
    karyawanAfdSet(env, data.site),
  ]);
  const afds = asistenAfds(data.asisten_npk, jab.results.map((r) => r.jabatan), struktur.results, afdKaryawan);
  if (!afds && staff) return null;
  const jabatan = afds ? afds.join("/") : "non-staff";
  const npks = data.pekerja.map((p) => String(p.npk));
  const afdSql = afds ? `afd IN (${afds.map(() => "?").join(", ")})` : "afd <> 'STAFF'";
  const { results } = await env.DB.prepare(
    `SELECT npk FROM employees WHERE role = 'KARYAWAN' AND site = ? AND (${afdSql}${staff ? " OR afd = 'STAFF'" : ""})
     AND npk IN (${npks.map(() => "?").join(", ")})`
  )
    .bind(data.site, ...(afds ?? []), ...npks)
    .all();
  const ok = new Set(results.map((r) => r.npk));
  const salah = data.pekerja.filter((p) => !ok.has(String(p.npk)));
  return salah.length
    ? json({ error: `Pekerja bukan karyawan ${jabatan}: ${salah.map((p) => p.nama ?? p.npk).join(", ")}` }, 400)
    : null;
}

const hasPekerja = (data) => Array.isArray(data.pekerja) && data.pekerja.length > 0;

// Tanggal laporan boleh mundur, tapi tidak boleh melewati hari ini.
// "Hari ini" memakai WIT (zona paling timur) supaya HP di WIB/WITA/WIT lolos di sekitar tengah malam.
function tanggalError(data) {
  if (!data.tanggal) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data.tanggal)) return json({ error: "Format tanggal tidak valid" }, 400);
  const todayWit = new Date(Date.now() + 9 * 36e5).toISOString().slice(0, 10);
  return data.tanggal <= todayWit ? null : json({ error: "Tanggal laporan tidak boleh melewati hari ini" }, 400);
}

// Upload file mentah (foto/video) langsung ke R2 tanpa ditampung di memori
async function upload(request, env, searchParams) {
  const type = (request.headers.get("content-type") || "").split(";")[0].trim();
  const size = Number(request.headers.get("content-length") || 0);
  const kind = searchParams.get("kind");
  if (!["nearmiss", "cka", "apd"].includes(kind)) return json({ error: "kind tidak valid" }, 400);
  if (!/^(image|video)\//.test(type)) return json({ error: "Hanya foto atau video" }, 400);
  if (!size) return json({ error: "File kosong" }, 400);
  if (size > MAX_UPLOAD_BYTES) return json({ error: "File terlalu besar (maks 95 MB)" }, 413);

  const ext = (type.split("/")[1] || "bin").replace("jpeg", "jpg").replace("quicktime", "mov");
  const key = `${kind}/${new Date().toISOString().slice(0, 10)}/${crypto.randomUUID()}.${ext}`;
  await env.FOTO.put(key, request.body, { httpMetadata: { contentType: type } });
  return json({ key }, 201);
}

async function keyExists(env, key, prefix) {
  return typeof key === "string" && key.startsWith(prefix + "/") && (await env.FOTO.head(key)) !== null;
}

async function createAtrisk(request, env) {
  const form = await request.formData();
  const data = JSON.parse(form.get("data") || "{}");
  const foto = form.get("foto");

  const badDate = tanggalError(data);
  if (badDate) return badDate;
  const missing = required(data, [...COMMON_FIELDS, "atrisk"]);
  if (!(foto instanceof File) || foto.size === 0) missing.push("foto");
  if (data.atrisk === "ADA") {
    missing.push(...required(data, ["kode_atrisk", "uraian_temuan", "hasil_coaching"]));
    if (!hasPekerja(data)) missing.push("pekerja");
  } else if (data.atrisk !== "TIDAK ADA") {
    missing.push("atrisk");
  }
  if (missing.length) return json({ error: "Data belum lengkap", missing }, 400);
  if (foto.size > MAX_FOTO_BYTES) return json({ error: "Foto terlalu besar (maks 8 MB)" }, 400);

  const names = await supervisorNames(env, data);
  if (data.atrisk === "ADA") {
    const badPekerja = await pekerjaError(env, data);
    if (badPekerja) return badPekerja;
  }

  const ext = (foto.type.split("/")[1] || "jpg").replace("jpeg", "jpg");
  const fotoKey = `atrisk/${data.tanggal}/${crypto.randomUUID()}.${ext}`;
  await env.FOTO.put(fotoKey, foto.stream(), { httpMetadata: { contentType: foto.type || "image/jpeg" } });

  const ada = data.atrisk === "ADA";
  const report = await env.DB.prepare(
    `INSERT INTO atrisk_reports
       (tanggal, site, departemen, afd_bagian, askep_npk, askep_nama, asisten_npk, asisten_nama,
        mandor_npk, mandor_nama, spv_npk, spv_nama, foto_key, atrisk, kode_atrisk, uraian_temuan, hasil_coaching)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`
  )
    .bind(
      data.tanggal, data.site, data.departemen, data.afd_bagian,
      data.askep_npk, names.askep, data.asisten_npk, names.asisten, data.mandor_npk, names.mandor, names.spv_npk, names.spv_nama,
      fotoKey, data.atrisk,
      ada ? data.kode_atrisk : null, ada ? data.uraian_temuan : null, ada ? data.hasil_coaching : null
    )
    .first();

  if (ada) {
    const stmt = env.DB.prepare("INSERT INTO atrisk_workers (report_id, npk, nama) VALUES (?, ?, ?)");
    await env.DB.batch(data.pekerja.map((p) => stmt.bind(report.id, p.npk, p.nama)));
  }
  return json(savedSummary(report.id, data, names), 201);
}

async function createNearmiss(request, env) {
  const data = await request.json();
  const badDate = tanggalError(data);
  if (badDate) return badDate;
  const missing = required(data, [...COMMON_FIELDS, "nearmiss"]);
  const ada = data.nearmiss === "ADA";
  if (ada) {
    missing.push(...required(data, ["sumber_info", "kode_nearmiss", "kategori"]));
    if (data.kategori === "LINGKUNGAN") {
      missing.push(...required(data, ["lokasi_kejadian", "plan_perbaikan"]));
      if (!(await keyExists(env, data.foto_lokasi_key, "nearmiss"))) missing.push("foto_lokasi");
    } else if (data.kategori === "PERILAKU") {
      missing.push(...required(data, ["deskripsi_konseling"]));
    } else {
      missing.push("kategori");
    }
  } else if (data.nearmiss !== "TIDAK ADA") {
    missing.push("nearmiss");
  }
  if (missing.length) return json({ error: "Data belum lengkap", missing }, 400);

  const names = await supervisorNames(env, data);
  const ling = ada && data.kategori === "LINGKUNGAN";
  const perilaku = ada && data.kategori === "PERILAKU";
  const report = await env.DB.prepare(
    `INSERT INTO nearmiss_reports
       (tanggal, site, departemen, afd_bagian, askep_npk, askep_nama, asisten_npk, asisten_nama,
        mandor_npk, mandor_nama, spv_npk, spv_nama, nearmiss, sumber_info, kode_nearmiss, kategori,
        lokasi_kejadian, foto_lokasi_key, plan_perbaikan, deskripsi_konseling)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`
  )
    .bind(
      data.tanggal, data.site, data.departemen, data.afd_bagian,
      data.askep_npk, names.askep, data.asisten_npk, names.asisten, data.mandor_npk, names.mandor, names.spv_npk, names.spv_nama,
      data.nearmiss,
      ada ? data.sumber_info : null, ada ? data.kode_nearmiss : null, ada ? data.kategori : null,
      ling ? data.lokasi_kejadian : null, ling ? data.foto_lokasi_key : null, ling ? data.plan_perbaikan : null,
      perilaku ? data.deskripsi_konseling : null
    )
    .first();
  return json(savedSummary(report.id, data, names), 201);
}

async function createCka(request, env) {
  const data = await request.json();
  const badDate = tanggalError(data);
  if (badDate) return badDate;
  const missing = required(data, [...COMMON_FIELDS, "tema_materi", "referensi"]);
  if (!(await keyExists(env, data.video_key, "cka"))) missing.push("video");
  if (!hasPekerja(data)) missing.push("pekerja");

  let sopJudul = null;
  if (data.referensi === "SOP/IK") {
    sopJudul = data.sop_nomor ? await env.DB.prepare("SELECT judul FROM sop WHERE nomor = ?").bind(data.sop_nomor).first("judul") : null;
    if (!sopJudul) missing.push("sop");
  } else if (data.referensi === "JSA") {
    missing.push(...required(data, ["jsa_nomor", "jsa_judul"]));
    if (!(await keyExists(env, data.foto_jsa_key, "cka"))) missing.push("foto_jsa");
  } else {
    missing.push("referensi");
  }
  if (missing.length) return json({ error: "Data belum lengkap", missing }, 400);

  const names = await supervisorNames(env, data);
  const badPekerja = await pekerjaError(env, data);
  if (badPekerja) return badPekerja;
  const sop = data.referensi === "SOP/IK";
  const report = await env.DB.prepare(
    `INSERT INTO cka_reports
       (tanggal, site, departemen, afd_bagian, askep_npk, askep_nama, asisten_npk, asisten_nama,
        mandor_npk, mandor_nama, spv_npk, spv_nama, video_key, tema_materi, referensi,
        sop_nomor, sop_judul, jsa_nomor, jsa_judul, foto_jsa_key)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`
  )
    .bind(
      data.tanggal, data.site, data.departemen, data.afd_bagian,
      data.askep_npk, names.askep, data.asisten_npk, names.asisten, data.mandor_npk, names.mandor, names.spv_npk, names.spv_nama,
      data.video_key, data.tema_materi, data.referensi,
      sop ? data.sop_nomor : null, sop ? sopJudul : null,
      sop ? null : data.jsa_nomor, sop ? null : data.jsa_judul, sop ? null : data.foto_jsa_key
    )
    .first();

  const stmt = env.DB.prepare("INSERT INTO cka_workers (report_id, npk, nama) VALUES (?, ?, ?)");
  await env.DB.batch(data.pekerja.map((p) => stmt.bind(report.id, p.npk, p.nama)));
  return json(savedSummary(report.id, data, names), 201);
}

// "bytes=0-99" | "bytes=100-" | "bytes=-500" (hanya satu rentang)
function parseRange(header) {
  const m = header?.match(/^bytes=(\d*)-(\d*)$/);
  if (!m || (m[1] === "" && m[2] === "")) return null;
  if (m[1] === "") return { suffix: Number(m[2]) };
  return { start: Number(m[1]), end: m[2] === "" ? null : Number(m[2]) };
}

// Pertanyaan assessment fatigue: field -> jawaban yang dianggap aman
const FATIGUE_Q = {
  q_sehat: "SEHAT", q_tidur: "CUKUP", q_lelah: "TIDAK", q_obat: "TIDAK", q_alkohol: "TIDAK", q_masalah: "TIDAK",
};

async function createKesehatan(request, env) {
  const data = await request.json();
  const badDate = tanggalError(data);
  if (badDate) return badDate;
  const missing = required(data, [...COMMON_FIELDS, "jenis", "suhu", "tensi_sys", "tensi_dia", "indikasi_fatigue"]);
  const inti = data.jenis === "INTI";
  if (inti) {
    if (!hasPekerja(data) || data.pekerja.length !== 1) missing.push("pekerja");
  } else if (data.jenis === "KONTRAKTOR") {
    missing.push(...required(data, ["nomor_po", "nama_vendor", "jenis_pekerjaan", "pekerja_nama"]));
  } else {
    missing.push("jenis");
  }

  // 6 pertanyaan assessment hanya untuk pekerja tanpa indikasi fatigue (1 = jawaban aman, 0 = berisiko)
  const jawaban = {};
  if (data.indikasi_fatigue === "TIDAK") {
    for (const [q, aman] of Object.entries(FATIGUE_Q)) {
      if (!data[q]) missing.push(q);
      else jawaban[q] = data[q] === aman ? 1 : 0;
    }
  }
  const berisiko = Object.values(jawaban).some((v) => v === 0);

  // Keputusan test fatigue:
  //  - ada indikasi fatigue (YA)            -> langsung test, hasil = hasil test
  //  - tanpa indikasi & semua jawaban aman  -> LULUS, tanpa test
  //  - tanpa indikasi & ada jawaban berisiko -> mandor memilih lanjut test (hasil test) atau tidak (LULUS)
  let hasil = null;
  let lanjut = null;
  const hasilTest = () => {
    if (["LULUS", "TIDAK LULUS"].includes(data.hasil_fatigue)) hasil = data.hasil_fatigue;
    else missing.push("hasil_fatigue");
  };
  if (data.indikasi_fatigue === "YA") {
    lanjut = "YA";
    hasilTest();
  } else if (data.indikasi_fatigue === "TIDAK") {
    if (!berisiko) hasil = "LULUS";
    else if (data.lanjut_test === "YA") {
      lanjut = "YA";
      hasilTest();
    } else if (data.lanjut_test === "TIDAK") {
      lanjut = "TIDAK";
      hasil = "LULUS";
    } else missing.push("lanjut_test");
  } else {
    missing.push("indikasi_fatigue");
  }
  if (missing.length) return json({ error: "Data belum lengkap", missing }, 400);

  const suhu = Number(data.suhu);
  const sys = Number(data.tensi_sys);
  const dia = Number(data.tensi_dia);
  if (!(suhu >= 30 && suhu <= 45)) return json({ error: "Suhu tidak wajar (30–45 °C)" }, 400);
  if (!(Number.isInteger(sys) && sys >= 50 && sys <= 260)) return json({ error: "Tensi sistol tidak wajar (50–260)" }, 400);
  if (!(Number.isInteger(dia) && dia >= 30 && dia <= 160)) return json({ error: "Tensi diastol tidak wajar (30–160)" }, 400);

  const names = await supervisorNames(env, data);
  let pekerja = { npk: null, nama: String(data.pekerja_nama ?? "").trim() };
  if (inti) {
    const badPekerja = await pekerjaError(env, data, { staff: false });
    if (badPekerja) return badPekerja;
    const npk = String(data.pekerja[0].npk);
    const emp = await env.DB.prepare("SELECT nama, jabatan FROM employees WHERE role = 'KARYAWAN' AND site = ? AND npk = ?")
      .bind(data.site, npk)
      .first();
    pekerja = { npk, nama: emp?.nama ?? data.pekerja[0].nama };
    // Item Kerja = jabatan pekerja di DB Karyawan; hanya diisi manual bila jabatannya kosong
    data.item_kerja = String(emp?.jabatan || data.item_kerja || "").trim();
    if (!data.item_kerja) return json({ error: "Data belum lengkap", missing: ["item_kerja"] }, 400);
  }
  const report = await env.DB.prepare(
    `INSERT INTO kesehatan_reports
       (tanggal, site, departemen, afd_bagian, askep_npk, askep_nama, asisten_npk, asisten_nama,
        mandor_npk, mandor_nama, spv_npk, spv_nama, jenis, pekerja_npk, pekerja_nama,
        item_kerja, nomor_po, nama_vendor, jenis_pekerjaan, suhu, tensi_sys, tensi_dia, indikasi_fatigue,
        q_sehat, q_tidur, q_lelah, q_obat, q_alkohol, q_masalah, lanjut_test, hasil_fatigue)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`
  )
    .bind(
      data.tanggal, data.site, data.departemen, data.afd_bagian,
      data.askep_npk, names.askep, data.asisten_npk, names.asisten, data.mandor_npk, names.mandor, names.spv_npk, names.spv_nama,
      data.jenis, pekerja.npk, pekerja.nama,
      inti ? data.item_kerja.trim() : null,
      inti ? null : data.nomor_po.trim(), inti ? null : data.nama_vendor.trim(), inti ? null : data.jenis_pekerjaan.trim(),
      suhu, sys, dia, data.indikasi_fatigue,
      ...Object.keys(FATIGUE_Q).map((q) => jawaban[q] ?? null),
      lanjut,
      hasil
    )
    .first();
  return json({ ...savedSummary(report.id, data, names), hasil_fatigue: hasil, lanjut_test: lanjut, berisiko, suhu }, 201);
}

// N/A = APD tidak berlaku untuk pekerjaan hari itu (tidak membuat hasil TIDAK SESUAI)
const KONDISI_APD = ["LAYAK", "RUSAK", "TIDAK MEMBAWA", "N/A"];

// Pemeriksaan APD satu pekerja. Daftar APD wajib diambil dari master (DB APD) sesuai Item Kerja,
// tiap APD wajib diberi kondisi. Hasil SESUAI hanya bila semua APD LAYAK.
async function createApd(request, env) {
  const data = await request.json();
  const badDate = tanggalError(data);
  if (badDate) return badDate;
  const missing = required(data, [...COMMON_FIELDS, "jenis", "item_id"]);
  const inti = data.jenis === "INTI";
  if (inti) {
    if (!hasPekerja(data) || data.pekerja.length !== 1) missing.push("pekerja");
  } else if (data.jenis === "KONTRAKTOR") {
    missing.push(...required(data, ["nomor_po", "nama_vendor", "jenis_pekerjaan", "pekerja_nama"]));
  } else if (data.jenis) {
    missing.push("jenis");
  }
  const item = data.item_id
    ? await env.DB.prepare("SELECT * FROM apd_items WHERE id = ?").bind(Number(data.item_id)).first()
    : null;
  if (data.item_id && !item) missing.push("item_kerja");
  const daftar = item ? item.apd.split("|") : [];
  const kondisi = data.kondisi && typeof data.kondisi === "object" ? data.kondisi : {};
  for (const apd of daftar) if (!KONDISI_APD.includes(kondisi[apd])) missing.push("kondisi " + apd);
  if (data.foto_key && !(await keyExists(env, data.foto_key, "apd"))) missing.push("foto");
  if (missing.length) return json({ error: "Data belum lengkap", missing }, 400);

  const names = await supervisorNames(env, data);
  let pekerja = { npk: null, nama: String(data.pekerja_nama ?? "").trim(), jabatan: null };
  if (inti) {
    const badPekerja = await pekerjaError(env, data, { staff: false });
    if (badPekerja) return badPekerja;
    const npk = String(data.pekerja[0].npk);
    const emp = await env.DB.prepare("SELECT nama, jabatan FROM employees WHERE role = 'KARYAWAN' AND site = ? AND npk = ?")
      .bind(data.site, npk)
      .first();
    pekerja = { npk, nama: emp?.nama ?? data.pekerja[0].nama, jabatan: emp?.jabatan ?? null };
  }
  const nilai = daftar.map((apd) => kondisi[apd]);
  const rusak = nilai.filter((k) => k === "RUSAK").length;
  const tidakBawa = nilai.filter((k) => k === "TIDAK MEMBAWA").length;
  const hasil = rusak + tidakBawa === 0 ? "SESUAI" : "TIDAK SESUAI";

  const report = await env.DB.prepare(
    `INSERT INTO apd_reports
       (tanggal, site, departemen, afd_bagian, askep_npk, askep_nama, asisten_npk, asisten_nama,
        mandor_npk, mandor_nama, spv_npk, spv_nama, jenis, pekerja_npk, pekerja_nama, pekerja_jabatan,
        nomor_po, nama_vendor, jenis_pekerjaan, item_kerja, item_departemen, item_bagian,
        jumlah_apd, jumlah_rusak, jumlah_tidak_bawa, hasil, foto_key)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`
  )
    .bind(
      data.tanggal, data.site, data.departemen, data.afd_bagian,
      data.askep_npk, names.askep, data.asisten_npk, names.asisten, data.mandor_npk, names.mandor, names.spv_npk, names.spv_nama,
      data.jenis, pekerja.npk, pekerja.nama, pekerja.jabatan,
      inti ? null : data.nomor_po.trim(), inti ? null : data.nama_vendor.trim(), inti ? null : data.jenis_pekerjaan.trim(),
      item.item_kerja, item.departemen, item.bagian,
      daftar.length, rusak, tidakBawa, hasil, data.foto_key || null
    )
    .first();
  const stmt = env.DB.prepare("INSERT INTO apd_checks (report_id, urutan, apd, kondisi) VALUES (?, ?, ?, ?)");
  await env.DB.batch(daftar.map((apd, i) => stmt.bind(report.id, i + 1, apd, kondisi[apd])));
  return json({ ...savedSummary(report.id, data, names), hasil, rusak, tidak_bawa: tidakBawa }, 201);
}

const CREATE = { atrisk: createAtrisk, nearmiss: createNearmiss, cka: createCka, kesehatan: createKesehatan, apd: createApd };

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const { pathname, searchParams } = url;
    const method = request.method;

    try {
      if (pathname === "/api/master" && method === "GET") {
        const site = searchParams.get("site");
        if (!site) return json({ error: "site wajib diisi" }, 400);
        return json(await getMaster(env, site));
      }
      if (pathname === "/api/pekerja" && method === "GET") {
        // all=1: seluruh karyawan site untuk dropdown (difilter di HP saat mengetik)
        if (searchParams.get("all") === "1") {
          const { results } = await env.DB.prepare(
            "SELECT npk, nama, afd, jabatan FROM employees WHERE role = 'KARYAWAN' AND site = ? ORDER BY nama"
          )
            .bind(searchParams.get("site") ?? "")
            .all();
          return json(results);
        }
        const q = (searchParams.get("q") || "").trim();
        if (q.length < 2) return json([]);
        return json(await searchPekerja(env, searchParams.get("site"), q));
      }
      if (pathname === "/api/status" && method === "GET") {
        const site = searchParams.get("site");
        const asisten = searchParams.get("asisten");
        const tanggal = searchParams.get("tanggal") ?? "";
        if (!site || !asisten || !/^\d{4}-\d{2}-\d{2}$/.test(tanggal)) {
          return json({ error: "site, asisten, dan tanggal wajib diisi" }, 400);
        }
        return json(await statusAsisten(env, site, asisten, tanggal));
      }
      if (pathname === "/api/status/matrix" && method === "GET") return await statusMatrix(env, searchParams);
      if (pathname === "/api/status/detail" && method === "GET") return await statusDetail(env, searchParams);
      const sf = pathname.match(/^\/api\/status\/file\/(\w+)\/(\d+)\/(\w+)$/);
      if (sf && method === "GET") return await statusFile(request, env, sf[1], Number(sf[2]), sf[3]);
      if (pathname === "/api/sop" && method === "GET") {
        const q = (searchParams.get("q") || "").trim();
        if (q.length < 2) return json([]);
        return json(await searchSop(env, q, searchParams.get("dept")));
      }
      if (pathname === "/api/upload" && method === "POST") {
        return await upload(request, env, searchParams);
      }

      const form = pathname.match(/^\/api\/(atrisk|nearmiss|kesehatan|apd|cka)$/)?.[1];
      if (form && method === "POST") return await CREATE[form](request, env);

      // ---- Login & dashboard ----
      const authResponse = await handleAuth(request, env, pathname);
      if (authResponse) return authResponse;

      if (pathname.startsWith("/api/dashboard/") || pathname.startsWith("/api/reports/")) {
        const { user, error } = await requireUser(request, env);
        return error ?? (await handleDashboard(request, env, pathname, searchParams, user));
      }

      // Halaman dashboard: belum login -> ke halaman login
      if (pathname === "/dashboard" || pathname === "/dashboard.html") {
        if (!(await currentUser(request, env))) return Response.redirect(new URL("/login", url).toString(), 302);
        // Aset .html dilayani tanpa ekstensi; meminta /dashboard.html akan dialihkan ke /dashboard
        return env.ASSETS.fetch(new Request(new URL("/dashboard", url), request));
      }

      // Foto & video laporan hanya untuk yang sudah login
      if (pathname.startsWith("/foto/") && method === "GET") {
        const { error } = await requireUser(request, env);
        if (error) return new Response("Silakan login", { status: 401 });
        return await serveFile(request, env, decodeURIComponent(pathname.slice("/foto/".length)));
      }
      if (pathname.startsWith("/api/")) return json({ error: "Not found" }, 404);
    } catch (err) {
      return json({ error: err.message }, 500);
    }

    return env.ASSETS.fetch(request);
  },
};
