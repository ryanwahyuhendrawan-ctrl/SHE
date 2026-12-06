// Dashboard SHE Officer: ringkasan, data laporan, kepatuhan, kelola user, ganti password

const $ = (id) => document.getElementById(id);
const SERIES = {
  atrisk: { label: "At Risk", color: "#eda100" },
  nearmiss: { label: "Nearmiss", color: "#e34948" },
  cka: { label: "CKA", color: "#2a78d6" },
};
const TYPE_NAME = { atrisk: "At Risk Behavior", nearmiss: "Nearmiss", kesehatan: "RTW", apd: "APD", cka: "CKA" };
const PAGE = 50;

let me = null;
let view = "ringkasan";
let reportType = "atrisk";
let reportOffset = 0;
let reportRows = [];
let reportStatus = ""; // "" | UPLOADED | VERIFIED
let laporanMode = "tabel"; // tabel (mandor x tanggal) | daftar
let matrixData = null;
let dayCtx = null; // { person, date, rows }
let kepRole = "MANDOR";
let bagian = []; // [{site, departemen, kode}]
const charts = {};

// ---------- util ----------
async function api(url, opts = {}) {
  const res = await fetch(url, {
    ...opts,
    headers: opts.body ? { "content-type": "application/json" } : undefined,
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  if (res.status === 401) {
    location.replace("/login");
    throw new Error("Silakan login");
  }
  const out = await res.json().catch(() => ({}));
  if (res.status === 403 && out.must_change) {
    location.replace("/login");
    throw new Error(out.error);
  }
  if (!res.ok) throw new Error(out.error || `Gagal (${res.status})`);
  return out;
}

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const fmtDate = (d) => (d ? new Date(d + "T00:00:00").toLocaleDateString("id-ID", { day: "2-digit", month: "short", year: "numeric" }) : "");
const iso = (d) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);

function filterParams(extra = {}) {
  const p = new URLSearchParams();
  const set = (k, v) => v && p.set(k, v);
  set("from", $("fFrom").value);
  set("to", $("fTo").value);
  set("site", $("fSite").value);
  set("departemen", $("fDept").value);
  set("afd", $("fAfd").value);
  for (const [k, v] of Object.entries(extra)) set(k, v);
  return p;
}

// ---------- filter ----------
function applyPreset(preset) {
  const now = new Date();
  let from;
  if (preset === "month") from = new Date(now.getFullYear(), now.getMonth(), 1);
  else if (preset === "year") from = new Date(now.getFullYear(), 0, 1);
  else from = new Date(now.getTime() - (Number(preset) - 1) * 864e5);
  $("fFrom").value = iso(from);
  $("fTo").value = iso(now);
  for (const b of $("presets").children) b.classList.toggle("active", b.dataset.preset === preset);
}

function fillSelect(sel, values, allLabel) {
  const keep = sel.value;
  sel.innerHTML = `<option value="">${allLabel}</option>` + values.map((v) => `<option>${esc(v)}</option>`).join("");
  sel.value = values.includes(keep) ? keep : "";
}

function refreshDeptAfd() {
  const site = $("fSite").value;
  const rows = bagian.filter((b) => !site || b.site === site);
  fillSelect($("fDept"), [...new Set(rows.map((b) => b.departemen))].sort(), "Semua Departemen");
  const dept = $("fDept").value;
  fillSelect($("fAfd"), [...new Set(rows.filter((b) => !dept || b.departemen === dept).map((b) => b.kode))], "Semua Afd/Bagian");
}

async function loadBagian() {
  const [bim, pps] = await Promise.all(["BIM", "PPS"].map((s) => fetch(`/api/master?site=${s}`).then((r) => r.json())));
  bagian = [...bim.bagian.map((b) => ({ ...b, site: "BIM" })), ...pps.bagian.map((b) => ({ ...b, site: "PPS" }))];
  refreshDeptAfd();
}

// ---------- chart helpers ----------
Chart.defaults.font.family = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
Chart.defaults.font.size = 12;
Chart.defaults.color = "#6b7280";
Chart.defaults.plugins.legend.display = false;
Chart.defaults.plugins.tooltip.backgroundColor = "#111827";
Chart.defaults.plugins.tooltip.padding = 10;
Chart.defaults.plugins.tooltip.cornerRadius = 8;
Chart.defaults.plugins.tooltip.boxPadding = 4;

function drawChart(key, canvasId, config) {
  charts[key]?.destroy();
  charts[key] = new Chart($(canvasId), config);
}

function toggleEmpty(boxId, emptyId, isEmpty) {
  $(boxId).hidden = isEmpty;
  $(emptyId).hidden = !isEmpty;
}

const gridScale = (extra = {}) => ({
  grid: { color: "#eef0f2", drawTicks: false },
  border: { display: false },
  ticks: { padding: 6, precision: 0 },
  ...extra,
});

// Bar horizontal satu seri (kode terbanyak)
function rankChart(key, canvasId, boxId, emptyId, rows, color) {
  toggleEmpty(boxId, emptyId, !rows.length);
  if (!rows.length) return charts[key]?.destroy();
  const top = rows.slice(0, 8);
  $(boxId).style.height = Math.max(160, top.length * 34 + 30) + "px";
  drawChart(key, canvasId, {
    type: "bar",
    data: {
      labels: top.map((r) => r.label || r.kode),
      datasets: [{ data: top.map((r) => r.n), backgroundColor: color, borderRadius: 4, borderSkipped: "start", maxBarThickness: 22 }],
    },
    options: {
      indexAxis: "y",
      maintainAspectRatio: false,
      scales: {
        x: gridScale({ beginAtZero: true }),
        y: { grid: { display: false }, border: { display: false }, ticks: { color: "#374151", callback(v) { const l = this.getLabelForValue(v); return l.length > 34 ? l.slice(0, 33) + "…" : l; } } },
      },
      plugins: { tooltip: { callbacks: { title: (i) => `${top[i[0].dataIndex].kode} – ${top[i[0].dataIndex].label || ""}`, label: (i) => ` ${i.raw} laporan` } } },
    },
  });
}

// ---------- RINGKASAN ----------
async function loadSummary() {
  const s = await api("/api/dashboard/summary?" + filterParams());
  const t = s.totals;

  $("kAtrisk").textContent = t.atrisk_total;
  $("kAtriskSub").innerHTML = `<b>${t.atrisk_ada}</b> temuan (${pct(t.atrisk_ada, t.atrisk_total)}%) · <b>${t.atrisk_pekerja}</b> pekerja dicoaching`;
  $("kNearmiss").textContent = t.nearmiss_total;
  $("kNearmissSub").innerHTML = `<b>${t.nearmiss_ada}</b> nearmiss (${pct(t.nearmiss_ada, t.nearmiss_total)}%) · ${t.nearmiss_lingkungan} lingkungan, ${t.nearmiss_perilaku} perilaku`;
  $("kCka").textContent = t.cka_total;
  $("kCkaSub").innerHTML = `<b>${t.cka_pekerja}</b> peserta · ${t.cka_sop} SOP/IK, ${t.cka_jsa} JSA`;
  $("kKesehatan").textContent = t.kesehatan_total;
  $("kKesehatanSub").innerHTML =
    `<b class="${t.kesehatan_tanpa_test ? "warn" : ""}">${t.kesehatan_tanpa_test}</b> berisiko tanpa test · ` +
    `<b class="${t.kesehatan_tidak_lulus ? "bad" : ""}">${t.kesehatan_tidak_lulus}</b> tidak lulus · ` +
    `<b class="${t.kesehatan_suhu_tinggi ? "bad" : ""}">${t.kesehatan_suhu_tinggi}</b> suhu ≥ 37 °C`;
  $("kApd").textContent = t.apd_total;
  $("kApdSub").innerHTML =
    `<b class="${t.apd_tidak_sesuai ? "bad" : ""}">${t.apd_tidak_sesuai}</b> pekerja tidak sesuai · ` +
    `${t.apd_rusak} APD rusak · ${t.apd_tidak_bawa} tidak dibawa`;

  // Tren
  $("trendUnit").textContent = `(per ${s.granularity})`;
  // Isi semua hari/minggu dalam rentang supaya hari tanpa laporan tetap tampil sebagai 0
  let periods = [...new Set(s.trend.map((r) => r.periode))].sort();
  if (periods.length) {
    const step = s.granularity === "minggu" ? 7 : 1;
    const start = new Date((s.granularity === "minggu" ? periods[0] : $("fFrom").value || periods[0]) + "T00:00:00");
    const end = new Date(($("fTo").value || periods.at(-1)) + "T00:00:00");
    const all = [];
    for (let d = start; d <= end && all.length < 400; d = new Date(d.getTime() + step * 864e5)) all.push(iso(d));
    periods = [...new Set([...all, ...periods])].sort();
  }
  toggleEmpty("trendBox", "trendEmpty", !periods.length);
  if (!periods.length) charts.trend?.destroy();
  else {
    const val = (type, p) => s.trend.find((r) => r.type === type && r.periode === p)?.n ?? 0;
    drawChart("trend", "chTrend", {
      type: "line",
      data: {
        labels: periods.map((p) => (s.granularity === "minggu" ? "Mg " : "") + fmtDate(p).replace(/ \d{4}$/, "")),
        datasets: Object.entries(SERIES).map(([type, se]) => ({
          label: se.label,
          data: periods.map((p) => val(type, p)),
          borderColor: se.color,
          backgroundColor: se.color,
          borderWidth: 2,
          pointRadius: periods.length > 40 ? 0 : 4,
          pointHoverRadius: 6,
          pointBorderColor: "#fff",
          pointBorderWidth: 2,
          tension: 0,
        })),
      },
      options: {
        maintainAspectRatio: false,
        interaction: { mode: "index", intersect: false },
        scales: { x: { grid: { display: false }, border: { color: "#d1d5db" }, ticks: { maxRotation: 0, autoSkipPadding: 12 } }, y: gridScale({ beginAtZero: true }) },
      },
    });
  }

  // Per afd/bagian (bar bertumpuk horizontal)
  const afds = [...new Set(s.perAfd.map((r) => r.afd_bagian))].sort();
  toggleEmpty("afdBox", "afdEmpty", !afds.length);
  if (afds.length) {
    $("afdBox").style.height = Math.max(180, afds.length * 30 + 40) + "px";
    const val = (type, a) => s.perAfd.find((r) => r.type === type && r.afd_bagian === a)?.n ?? 0;
    drawChart("afd", "chAfd", {
      type: "bar",
      data: {
        labels: afds,
        datasets: Object.entries(SERIES).map(([type, se]) => ({
          label: se.label,
          data: afds.map((a) => val(type, a)),
          backgroundColor: se.color,
          borderColor: "#ffffff",
          borderWidth: 2,
          borderRadius: 4,
          borderSkipped: false,
          maxBarThickness: 20,
        })),
      },
      options: {
        indexAxis: "y",
        maintainAspectRatio: false,
        interaction: { mode: "index", intersect: false },
        scales: { x: gridScale({ stacked: true, beginAtZero: true }), y: { stacked: true, grid: { display: false }, border: { display: false }, ticks: { color: "#374151" } } },
      },
    });
  } else charts.afd?.destroy();

  rankChart("arb", "chArb", "arbBox", "arbEmpty", s.topAtrisk, SERIES.atrisk.color);
  rankChart("nm", "chNm", "nmBox", "nmEmpty", s.topNearmiss, SERIES.nearmiss.color);

  // Rincian
  const group = (title, rows, color) => {
    const total = rows.reduce((a, r) => a + r.n, 0);
    return `<div class="bd-group"><h4>${title}</h4>${
      total
        ? rows.map((r) => `<div class="bd-row"><span>${esc(r.label)}</span><b>${r.n}</b><div class="bd-bar"><i style="width:${pct(r.n, total)}%;background:${color}"></i></div></div>`).join("")
        : '<div class="muted">Belum ada data</div>'
    }</div>`;
  };
  $("breakdown").innerHTML =
    group("Kategori Nearmiss", [{ label: "Lingkungan", n: t.nearmiss_lingkungan }, { label: "Perilaku", n: t.nearmiss_perilaku }], SERIES.nearmiss.color) +
    group("Sumber Informasi Nearmiss", s.sumber, SERIES.nearmiss.color) +
    group("Referensi CKA", [{ label: "SOP / IK", n: t.cka_sop }, { label: "JSA", n: t.cka_jsa }], SERIES.cka.color);
}

// ---------- DATA LAPORAN ----------
const COLUMNS = {
  atrisk: [
    ["Tanggal", (r) => fmtDate(r.tanggal)],
    ["Site", (r) => r.site],
    ["Afd/Bagian", (r) => r.afd_bagian],
    ["Mandor", (r) => r.mandor_nama],
    ["At Risk", (r) => statusBadge(r.atrisk)],
    ["Perilaku", (r) => (r.kode_atrisk ? `${r.kode_atrisk} – ${r.kode_label ?? ""}` : "–"), "clip"],
    ["Pekerja", (r) => r.pekerja || "–", "clip"],
  ],
  nearmiss: [
    ["Tanggal", (r) => fmtDate(r.tanggal)],
    ["Site", (r) => r.site],
    ["Afd/Bagian", (r) => r.afd_bagian],
    ["Mandor", (r) => r.mandor_nama],
    ["Nearmiss", (r) => statusBadge(r.nearmiss)],
    ["Jenis", (r) => (r.kode_nearmiss ? `${r.kode_nearmiss} – ${r.kode_label ?? ""}` : "–"), "clip"],
    ["Kategori", (r) => r.kategori || "–"],
  ],
  kesehatan: [
    ["Tanggal", (r) => fmtDate(r.tanggal)],
    ["Site", (r) => r.site],
    ["Afd/Bagian", (r) => r.afd_bagian],
    ["Pekerja", (r) => `${r.pekerja_nama}${r.jenis === "KONTRAKTOR" ? " (kontraktor)" : ""}`, "clip"],
    ["Suhu", (r) => suhuCell(r.suhu)],
    ["Tensi", (r) => `${r.tensi_sys}/${r.tensi_dia}`],
    ["Fatigue", (r) => fatigueBadge(r.hasil_fatigue)],
  ],
  apd: [
    ["Tanggal", (r) => fmtDate(r.tanggal)],
    ["Site", (r) => r.site],
    ["Afd/Bagian", (r) => r.afd_bagian],
    ["Pekerja", (r) => `${r.pekerja_nama}${r.jenis === "KONTRAKTOR" ? " (kontraktor)" : ""}`, "clip"],
    ["Item Kerja", (r) => r.item_kerja, "clip"],
    ["Hasil APD", (r) => apdBadge(r)],
  ],
  cka: [
    ["Tanggal", (r) => fmtDate(r.tanggal)],
    ["Site", (r) => r.site],
    ["Afd/Bagian", (r) => r.afd_bagian],
    ["Mandor", (r) => r.mandor_nama],
    ["Tema Materi", (r) => r.tema_materi, "clip"],
    ["Referensi", (r) => (r.referensi === "JSA" ? `JSA ${r.jsa_nomor ?? ""}` : r.sop_nomor ?? r.referensi), "clip"],
    ["Peserta", (r) => (r.pekerja ? r.pekerja.split("; ").length : 0)],
  ],
};
const statusBadge = (v) => `<span class="badge ${v === "ADA" ? "ada" : "tidak"}">${esc(v)}</span>`;
const RAW_HTML = new Set(["At Risk", "Nearmiss", "Suhu", "Fatigue", "Hasil APD"]);
const apdBadge = (r) => {
  if (r.hasil === "SESUAI") return '<span class="badge tidak">SESUAI</span>';
  const detail = [r.jumlah_rusak && `${r.jumlah_rusak} rusak`, r.jumlah_tidak_bawa && `${r.jumlah_tidak_bawa} tdk bawa`].filter(Boolean).join(", ");
  return `<span class="badge gagal">TIDAK SESUAI</span> <small class="muted">${esc(detail)}</small>`;
};
const suhuCell = (v) => (v >= 37 ? `<b class="bad">⚠ ${v} °C</b>` : `${v} °C`);
const fatigueBadge = (h) => `<span class="badge ${h === "LULUS" ? "tidak" : h === "PERLU TEST FATIGUE" ? "ada" : "gagal"}">${esc(h)}</span>`;
const FATIGUE_Q = [
  ["q_sehat", "Sehat, tanpa keluhan fisik", "SEHAT", "SAKIT"],
  ["q_tidur", "Tidur cukup > 6 jam", "CUKUP", "TIDAK"],
  ["q_lelah", "Kelelahan / mengantuk", "TIDAK", "LELAH / NGANTUK"],
  ["q_obat", "Obat yang menyebabkan kantuk", "TIDAK", "MENGONSUMSI"],
  ["q_alkohol", "Alkohol 24 jam terakhir", "TIDAK", "MENGONSUMSI"],
  ["q_masalah", "Masalah pribadi", "TIDAK", "ADA MASALAH"],
];

// Alur: UPLOADED -> AUTHORIZED (asisten, lewat akun askep) -> VERIFIED (SHE). Laporan lama (butuh_otorisasi = 0) langsung ke SHE.
const isAskep = () => me?.role === "askep";
const bisaVerif = (r) => r.status !== "VERIFIED" && (!r.butuh_otorisasi || !!r.authorized_at);
const bisaOtor = (r) => !!r.butuh_otorisasi && !r.authorized_at && ["UPLOADED", "PERBAIKAN"].includes(r.status);
const bisaPilih = (r) => (isAskep() ? bisaOtor(r) : r.status !== "VERIFIED");
const pilihAwal = (r) => (isAskep() ? true : bisaVerif(r) && r.status !== "PERBAIKAN");
const verifyBadge = (r) =>
  r.status === "VERIFIED"
    ? `<span class="badge tidak" title="${esc(r.verified_by ?? "")}">✓✓ Verified</span>`
    : r.status === "PERBAIKAN"
      ? `<span class="badge perbaikan" title="${esc(r.catatan_verifikasi ?? "")}">⚠ Perlu Perbaikan</span>`
      : r.status === "AUTHORIZED"
        ? `<span class="badge authorized" title="Diotorisasi ${esc(r.authorized_by ?? "")}">✓ Authorized Asisten</span>`
        : r.butuh_otorisasi
          ? '<span class="badge uploaded">✓ Uploaded · menunggu Asisten</span>'
          : '<span class="badge uploaded">✓ Uploaded</span>';

function updateVerifyBar() {
  const n = $("reportTable").querySelectorAll("input.pick:checked").length;
  $("verifyBtn").disabled = n === 0;
  const label = isAskep() ? "Otorisasi terpilih" : "Verifikasi terpilih";
  $("verifyBtn").textContent = n ? `${label} (${n})` : label;
}

function loadReports() {
  $("matrixBox").hidden = laporanMode !== "tabel";
  $("listBox").hidden = laporanMode === "tabel";
  return laporanMode === "tabel" ? loadMatrix() : loadList();
}

// ---------- tabel tanggal (mandor x tanggal) ----------
const addDays = (d, n) => {
  const x = new Date(d + "T00:00:00Z");
  x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().slice(0, 10);
};
const dow = (d) => new Date(d + "T00:00:00Z").getUTCDay();
const HARI = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];
const BULAN = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
const tglPendek = (d) => `${Number(d.slice(8))} ${BULAN[Number(d.slice(5, 7)) - 1]}`;

async function loadMatrix() {
  const out = await api("/api/dashboard/matrix?" + filterParams({ type: reportType, status: reportStatus }));
  matrixData = out;
  const { people, cells, from, to } = out;
  const dates = [];
  for (let d = from; d <= to; d = addDays(d, 1)) dates.push(d);
  const kerja = dates.filter((d) => dow(d) !== 0).length || 1;

  let total = 0;
  let pending = 0;
  let lastGroup = null;
  const colspan = dates.length;
  const body = people
    .map((p, i) => {
      const row = cells[p.site + "|" + p.npk] ?? {};
      const group = `${p.site} · ${p.peran === "Di luar struktur" ? "Di luar struktur" : "Asisten " + (p.asisten ?? "–")}`;
      const head = group !== lastGroup ? `<tr class="grp"><td colspan="${colspan + 2}"><span class="grp-label">${esc(group)}</span></td></tr>` : "";
      lastGroup = group;
      const ach = Math.min(100, Math.round((Object.keys(row).length / kerja) * 100));
      const tds = dates
        .map((d) => {
          const sun = dow(d) === 0 ? " sun" : "";
          const c = row[d];
          if (!c) return `<td class="none${sun}">–</td>`;
          const [n, v, pb = 0, w = 0] = c;
          total += n;
          pending += isAskep() ? w : n - v - pb - w;
          const cls = pb ? "p" : v === n ? "v" : w ? "u" : "a";
          const ket = [w && `${w} menunggu otorisasi Asisten`, n - v - pb - w && `${n - v - pb - w} siap diverifikasi SHE`, pb && `${pb} perlu perbaikan`]
            .filter(Boolean).join(", ");
          return `<td class="${sun}"><button type="button" class="mx-cell ${cls}" data-i="${i}" data-d="${d}" title="${esc(p.nama)} · ${tglPendek(d)}: ${n} laporan${ket ? ", " + ket : ""}">${n}</button></td>`;
        })
        .join("");
      return (
        head +
        `<tr><td class="who"><strong>${esc(p.nama)}</strong><small>${esc(p.peran === "Di luar struktur" ? "Mandor" : p.peran)} · ${esc(p.npk)}</small></td>` +
        `<td class="ach ${ach >= 80 ? "hi" : ach >= 50 ? "mid" : "lo"}">${ach}%</td>${tds}</tr>`
      );
    })
    .join("");
  $("matrixTable").innerHTML =
    `<thead><tr><th class="who" rowspan="2">Mandor / Supervisor</th><th class="ach" rowspan="2">ACH</th>` +
    dates.map((d) => `<th class="day${dow(d) === 0 ? " sun" : ""}">${HARI[dow(d)]}</th>`).join("") +
    `</tr><tr>` +
    dates.map((d) => `<th class="date${dow(d) === 0 ? " sun" : ""}">${Number(d.slice(8))}<small>${BULAN[Number(d.slice(5, 7)) - 1]}</small></th>`).join("") +
    `</tr></thead><tbody>${body || `<tr><td colspan="${colspan + 2}" class="empty">Tidak ada mandor untuk filter ini.</td></tr>`}</tbody>`;

  $("reportCount").textContent = `${total} laporan · ${people.length} mandor/supervisor`;
  $("verifyAllBtn").disabled = pending === 0;
  $("verifyAllBtn").textContent = isAskep()
    ? pending ? `Otorisasi semua yang belum (${pending})` : "Semua sudah diotorisasi"
    : pending ? `Verifikasi semua yang siap (${pending})` : "Tidak ada yang siap diverifikasi";
  $("matrixInfo").textContent = out.capped
    ? `Tabel tanggal maksimal 62 hari — ditampilkan ${tglPendek(from)} – ${tglPendek(to)}. Pakai tampilan Daftar untuk rentang lebih panjang.`
    : "Klik angka di tabel untuk melihat & memverifikasi laporan hari itu.";
  const wrap = $("matrixTable").parentElement;
  wrap.scrollLeft = wrap.scrollWidth;
}

// Aksi utama sesuai peran: Askep = otorisasi (pilih nama asisten), SHE = verifikasi (hanya yang sudah siap)
let asistenSaya = [];
let authCtx = null;
function openAuthorize(ids) {
  return new Promise((resolve) => {
    authCtx = { ids, resolve };
    $("authTitle").textContent = `Otorisasi ${ids.length} laporan`;
    $("authError").hidden = true;
    const sel = $("authAsisten");
    if (sel.options.length <= 1) {
      sel.innerHTML = '<option value="">Pilih nama Asisten</option>' +
        asistenSaya.map((a) => `<option value="${esc(a.npk)}">${esc(a.nama)} (${esc(a.site)})</option>`).join("");
      if (asistenSaya.length === 1) sel.value = asistenSaya[0].npk;
    }
    $("authDialog").showModal();
  });
}
$("authForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const asisten_npk = $("authAsisten").value;
  if (!asisten_npk) {
    $("authError").textContent = "Pilih nama Asisten dulu.";
    $("authError").hidden = false;
    return;
  }
  $("authSave").disabled = true;
  try {
    let done = 0;
    for (let i = 0; i < authCtx.ids.length; i += 500) {
      const out = await api("/api/reports/authorize", {
        method: "POST",
        body: { asisten_npk, items: authCtx.ids.slice(i, i + 500).map((id) => ({ type: reportType, id })) },
      });
      done += out.authorized;
    }
    const { resolve } = authCtx;
    authCtx = null;
    $("authDialog").close();
    resolve(done);
  } catch (err) {
    $("authError").textContent = err.message;
    $("authError").hidden = false;
  } finally {
    $("authSave").disabled = false;
  }
});
$("authDialog").addEventListener("close", () => {
  authCtx?.resolve(null);
  authCtx = null;
});
$("closeAuth").addEventListener("click", () => $("authDialog").close());

// Jalankan aksi utama untuk baris terpilih; mengembalikan teks hasil, atau null bila dibatalkan
async function aksiUtama(rows) {
  if (isAskep()) {
    const ids = rows.filter(bisaOtor).map((r) => r.id);
    if (!ids.length) return "Tidak ada laporan yang perlu diotorisasi.";
    const n = await openAuthorize(ids);
    return n == null ? null : `${n} laporan berhasil diotorisasi.`;
  }
  const siap = rows.filter(bisaVerif);
  const tunggu = rows.length - siap.length;
  const n = siap.length ? await verifyIds(siap.map((r) => r.id)) : 0;
  return `${n} laporan berhasil diverifikasi.${tunggu ? ` ${tunggu} belum bisa diverifikasi (menunggu otorisasi Asisten).` : ""}`;
}

async function verifyIds(ids) {
  let done = 0;
  for (let i = 0; i < ids.length; i += 500) {
    const out = await api("/api/reports/verify", { method: "POST", body: { items: ids.slice(i, i + 500).map((id) => ({ type: reportType, id })) } });
    done += out.verified;
  }
  return done;
}

$("verifyAllBtn").addEventListener("click", async () => {
  if (!matrixData) return;
  const btn = $("verifyAllBtn");
  btn.disabled = true;
  try {
    const { rows } = await api(
      "/api/dashboard/reports?" +
        filterParams({ type: reportType, status: isAskep() ? "MENUNGGU" : "SIAP", from: matrixData.from, to: matrixData.to, limit: 5000 })
    );
    if (!rows.length) return loadMatrix();
    const periode = `${tglPendek(matrixData.from)} – ${tglPendek(matrixData.to)}`;
    if (!isAskep() && !confirm(`Verifikasi ${rows.length} laporan ${TYPE_NAME[reportType]} (${periode}) sesuai filter? Status di lapangan akan berubah menjadi Verified.`)) {
      btn.disabled = false;
      return;
    }
    const hasil = await aksiUtama(rows);
    await loadMatrix();
    if (hasil) $("matrixInfo").textContent = hasil;
  } catch (err) {
    alert(err.message);
    btn.disabled = false;
  }
});

// Laporan satu mandor di satu tanggal
async function openDay(person, date) {
  dayCtx = { person, date, rows: [] };
  $("dayTitle").textContent = `${TYPE_NAME[reportType]} · ${person.nama} · ${fmtDate(date)}`;
  $("dayBody").innerHTML = '<p class="muted">Memuat…</p>';
  if (!$("dayDialog").open) $("dayDialog").showModal();
  const { rows } = await api(
    "/api/dashboard/reports?" + filterParams({ type: reportType, from: date, to: date, site: person.site, mandor: person.npk, status: reportStatus, limit: 200 })
  );
  dayCtx.rows = rows;
  const cols = COLUMNS[reportType].filter(([h]) => !["Tanggal", "Site", "Mandor"].includes(h));
  const pending = rows.some(bisaPilih);
  $("dayBody").innerHTML =
    `<table class="data"><thead><tr><th class="chk">${pending ? '<input type="checkbox" id="dayPickAll" aria-label="Pilih semua">' : ""}</th><th>Status</th><th>ID</th><th>Dikirim</th>` +
    cols.map(([h]) => `<th>${h}</th>`).join("") +
    `</tr></thead><tbody>` +
    (rows
      .map(
        (r, i) =>
          `<tr class="clickable" data-i="${i}"><td class="chk">${bisaPilih(r) ? `<input type="checkbox" class="pick" data-i="${i}"${pilihAwal(r) ? " checked" : ""} aria-label="Pilih laporan #${r.id}">` : ""}</td>` +
          `<td>${verifyBadge(r)}</td><td>#${r.id}</td><td>${esc(new Date(r.created_at.replace(" ", "T") + "Z").toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" }))}</td>` +
          cols.map(([h, fn, cls]) => `<td class="${cls ?? ""}">${RAW_HTML.has(h) ? fn(r) : esc(fn(r))}</td>`).join("") +
          `</tr>`
      )
      .join("") || `<tr><td colspan="${cols.length + 4}" class="empty">Tidak ada laporan.</td></tr>`) +
    `</tbody></table>`;
  const pick = $("dayBody").querySelector("#dayPickAll");
  if (pick) pick.checked = rows.filter(bisaPilih).every(pilihAwal);
  updateDayBar();
}

function updateDayBar() {
  const n = $("dayBody").querySelectorAll("input.pick:checked").length;
  $("dayVerifyBtn").disabled = n === 0;
  const label = isAskep() ? "Otorisasi terpilih" : "Verifikasi terpilih";
  $("dayVerifyBtn").textContent = n ? `${label} (${n})` : label;
  $("dayVerifyBtn").hidden = !dayCtx?.rows.some(bisaPilih);
  $("dayNoteBtn").disabled = n === 0;
  $("dayNoteBtn").hidden = $("dayVerifyBtn").hidden || isAskep();
}

$("dayBody").addEventListener("click", (e) => {
  if (e.target.closest("td.chk, th.chk")) {
    if (e.target.id === "dayPickAll") for (const c of $("dayBody").querySelectorAll("input.pick")) c.checked = e.target.checked;
    return updateDayBar();
  }
  const tr = e.target.closest("tr[data-i]");
  if (tr) showDetail(dayCtx.rows[Number(tr.dataset.i)]);
});
$("dayVerifyBtn").addEventListener("click", async () => {
  const picked = [...$("dayBody").querySelectorAll("input.pick:checked")].map((c) => dayCtx.rows[Number(c.dataset.i)]);
  if (!picked.length) return;
  $("dayVerifyBtn").disabled = true;
  try {
    const hasil = await aksiUtama(picked);
    if (hasil == null) return updateDayBar();
    $("dayInfo").textContent = hasil;
    await Promise.all([openDay(dayCtx.person, dayCtx.date), loadMatrix()]);
  } catch (err) {
    alert(err.message);
    updateDayBar();
  }
});
$("dayNoteBtn").addEventListener("click", () => {
  const ids = [...$("dayBody").querySelectorAll("input.pick:checked")].map((c) => dayCtx.rows[Number(c.dataset.i)].id);
  if (ids.length) openNote(ids);
});
$("closeDay").addEventListener("click", () => $("dayDialog").close());
$("dayDialog").addEventListener("close", () => {
  dayCtx = null;
  $("dayInfo").textContent = "Klik baris untuk melihat detail & foto/video.";
});
$("matrixTable").addEventListener("click", (e) => {
  const b = e.target.closest("button.mx-cell");
  if (b) openDay(matrixData.people[Number(b.dataset.i)], b.dataset.d).catch((err) => alert(err.message));
});
$("modeTabs").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-mode]");
  if (!b) return;
  laporanMode = b.dataset.mode;
  for (const x of $("modeTabs").children) x.classList.toggle("active", x === b);
  reportOffset = 0;
  loadReports();
});

// ---------- daftar laporan ----------
async function loadList() {
  const out = await api("/api/dashboard/reports?" + filterParams({ type: reportType, limit: PAGE, offset: reportOffset, status: reportStatus }));
  reportRows = out.rows;
  const cols = COLUMNS[reportType];
  const pending = out.rows.some(bisaPilih);
  $("reportTable").innerHTML =
    `<thead><tr><th class="chk">${pending ? '<input type="checkbox" id="pickAll" aria-label="Pilih semua di halaman ini">' : ""}</th>` +
    `<th>Status</th>${cols.map(([h]) => `<th>${h}</th>`).join("")}</tr></thead><tbody>` +
    (out.rows.length
      ? out.rows
          .map(
            (r, i) =>
              `<tr class="clickable" data-i="${i}"><td class="chk">${
                bisaPilih(r) ? `<input type="checkbox" class="pick" data-i="${i}" aria-label="Pilih laporan #${r.id}">` : ""
              }</td><td>${verifyBadge(r)}</td>${cols
                .map(([h, fn, cls]) => `<td class="${cls ?? ""}">${RAW_HTML.has(h) ? fn(r) : esc(fn(r))}</td>`)
                .join("")}</tr>`
          )
          .join("")
      : `<tr><td colspan="${cols.length + 2}" class="empty">Tidak ada laporan untuk filter ini.</td></tr>`) +
    "</tbody>";
  updateVerifyBar();
  $("reportCount").textContent = `${out.total} laporan`;
  const page = Math.floor(reportOffset / PAGE) + 1;
  const pages = Math.max(1, Math.ceil(out.total / PAGE));
  $("pageInfo").textContent = `Halaman ${page} dari ${pages}`;
  $("prevPage").disabled = reportOffset === 0;
  $("nextPage").disabled = reportOffset + PAGE >= out.total;
}

function media(label, key, video = false) {
  if (!key) return "";
  const src = "/foto/" + encodeURIComponent(key);
  return `<figure><figcaption>${label}</figcaption>${
    video ? `<video src="${src}" controls playsinline preload="metadata"></video>` : `<a href="${src}" target="_blank" rel="noopener"><img src="${src}" alt="${label}" loading="lazy"></a>`
  }</figure>`;
}

function showDetail(r) {
  const common = [
    ["Tanggal", fmtDate(r.tanggal)],
    ["Site / Departemen", `${r.site} · ${r.departemen}`],
    ["Afd / Bagian", r.afd_bagian],
    ["Mandor", `${r.mandor_nama ?? ""} (${r.mandor_npk})`],
    ["Supervisor", r.spv_npk ? `${r.spv_nama ?? ""} (${r.spv_npk})` : "–"],
    ["Asisten", `${r.asisten_nama ?? ""} (${r.asisten_npk})`],
    ["Askep", `${r.askep_nama ?? ""} (${r.askep_npk})`],
  ];
  let rows = [];
  let files = "";
  if (reportType === "atrisk") {
    rows = [["At Risk Behavior", r.atrisk]];
    if (r.atrisk === "ADA") {
      rows.push(["Kode", `${r.kode_atrisk} – ${r.kode_label ?? ""}`], ["Uraian Temuan", r.uraian_temuan], ["Pekerja", (r.pekerja ?? "").replaceAll("; ", "\n")], ["Hasil Coaching", r.hasil_coaching]);
    }
    files = media("Foto Pengamatan", r.foto_key);
  } else if (reportType === "nearmiss") {
    rows = [["Nearmiss", r.nearmiss]];
    if (r.nearmiss === "ADA") {
      rows.push(["Sumber Informasi", r.sumber_label ?? r.sumber_info], ["Jenis", `${r.kode_nearmiss} – ${r.kode_label ?? ""}`], ["Kategori", r.kategori]);
      if (r.kategori === "LINGKUNGAN") rows.push(["Lokasi Kejadian", r.lokasi_kejadian], ["Plan Perbaikan", r.plan_perbaikan]);
      else rows.push(["Deskripsi Konseling", r.deskripsi_konseling]);
    }
    files = media("Foto Verifikasi Lokasi", r.foto_lokasi_key);
  } else if (reportType === "kesehatan") {
    rows = [["Jenis", r.jenis], ["Pekerja", r.pekerja_npk ? `${r.pekerja_nama} (${r.pekerja_npk})` : r.pekerja_nama]];
    if (r.jenis === "INTI") rows.push(["Item Kerja", r.item_kerja]);
    else rows.push(["Nomor PO", r.nomor_po], ["Nama Vendor", r.nama_vendor], ["Jenis Pekerjaan", r.jenis_pekerjaan]);
    rows.push(["Suhu", `${r.suhu} °C${r.suhu >= 37 ? "  ⚠ ≥ 37 °C" : ""}`], ["Tensi", `${r.tensi_sys}/${r.tensi_dia} mmHg`], ["Indikasi Fatigue", r.indikasi_fatigue]);
    if (r.indikasi_fatigue === "TIDAK") {
      for (const [q, label, aman, risiko] of FATIGUE_Q) rows.push([label, r[q] === 1 ? aman : r[q] === 0 ? `⚠ ${risiko}` : "–"]);
    }
    rows.push(["Test Fatigue", r.lanjut_test === "YA" ? "Dilakukan" : r.lanjut_test === "TIDAK" ? "Tidak dilakukan (keputusan mandor)" : "Tidak perlu (semua jawaban aman)"]);
    rows.push(["Hasil Fatigue", r.hasil_fatigue]);
  } else if (reportType === "apd") {
    rows = [["Jenis", r.jenis], ["Pekerja", r.pekerja_npk ? `${r.pekerja_nama} (${r.pekerja_npk})` : r.pekerja_nama]];
    if (r.jenis === "INTI") rows.push(["Jabatan", r.pekerja_jabatan]);
    else rows.push(["Nomor PO", r.nomor_po], ["Nama Vendor", r.nama_vendor], ["Jenis Pekerjaan", r.jenis_pekerjaan]);
    rows.push(["Item Kerja", `${r.item_kerja} (${r.item_departemen} · ${r.item_bagian})`]);
    for (const part of (r.kondisi_apd ?? "").split("; ").filter(Boolean)) {
      const [apd, k] = part.split(": ");
      rows.push([apd, k === "LAYAK" ? "Layak" : k === "N/A" ? "N/A (tidak berlaku)" : `⚠ ${k === "RUSAK" ? "Rusak" : "Tidak membawa"}`]);
    }
    rows.push(["Hasil APD", r.hasil]);
    files = media("Foto Bukti", r.foto_key);
  } else {
    rows = [["Tema Materi", r.tema_materi], ["Pekerja", (r.pekerja ?? "").replaceAll("; ", "\n")], ["Referensi", r.referensi]];
    if (r.referensi === "SOP/IK") rows.push(["SOP / IK", `${r.sop_nomor} – ${r.sop_judul ?? ""}`]);
    else rows.push(["Nomor JSA", r.jsa_nomor], ["Judul JSA", r.jsa_judul]);
    files = media("Video CKA", r.video_key, true) + media("Foto JSA", r.foto_jsa_key);
  }
  $("detailTitle").textContent = `${TYPE_NAME[reportType]} #${r.id}`;
  $("detailBody").innerHTML =
    `<dl class="kv">${[...common, ...rows].map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v ?? "–")}</dd>`).join("")}` +
    `<dt>Dikirim</dt><dd>${esc(new Date(r.created_at.replace(" ", "T") + "Z").toLocaleString("id-ID"))}</dd>` +
    `<dt>Status</dt><dd>${verifyBadge(r)}${r.verified_at ? ` <small class="muted">oleh ${esc(r.verified_by ?? "")}, ${esc(new Date(r.verified_at.replace(" ", "T") + "Z").toLocaleString("id-ID"))}</small>` : ""}</dd>` +
    (r.authorized_at ? `<dt>Otorisasi Asisten</dt><dd>${esc(r.authorized_by ?? "")} <small class="muted">${esc(new Date(r.authorized_at.replace(" ", "T") + "Z").toLocaleString("id-ID"))}</small></dd>` : "") +
    `</dl>` +
    `<div class="media">${files}</div>`;
  if (r.catatan_verifikasi) {
    const box = document.createElement("div");
    box.className = "catatan-box";
    box.textContent = (r.status === "PERBAIKAN" ? "Catatan perbaikan: " : "Catatan sebelumnya: ") + r.catatan_verifikasi;
    const small = document.createElement("small");
    small.textContent = `oleh ${r.catatan_by ?? "-"}${r.catatan_at ? ", " + new Date(r.catatan_at.replace(" ", "T") + "Z").toLocaleString("id-ID") : ""}`;
    box.append(small);
    $("detailBody").prepend(box);
  }
  $("detailVerifyBtn").hidden = isAskep() ? !bisaOtor(r) : !bisaVerif(r);
  $("detailVerifyBtn").textContent = isAskep() ? "Otorisasi" : "Verifikasi";
  $("detailNoteBtn").hidden = isAskep();
  $("deleteBtn").hidden = isAskep();
  $("detailVerifyBtn").onclick = async () => {
    $("detailVerifyBtn").disabled = true;
    try {
      if ((await aksiUtama([r])) == null) return;
      $("detail").close();
      afterChange();
    } catch (err) {
      alert(err.message);
    } finally {
      $("detailVerifyBtn").disabled = false;
    }
  };
  $("detailNoteBtn").onclick = () => openNote([r.id], r.catatan_verifikasi ?? "", () => $("detail").close());
  $("deleteBtn").onclick = async () => {
    if (!confirm(`Hapus laporan ${TYPE_NAME[reportType]} #${r.id}? Foto/video ikut terhapus dan tidak bisa dikembalikan.`)) return;
    try {
      await api(`/api/reports/${reportType}/${r.id}`, { method: "DELETE" });
      $("detail").close();
      if (dayCtx) openDay(dayCtx.person, dayCtx.date);
      loadReports();
    } catch (err) {
      alert(err.message);
    }
  };
  $("detail").showModal();
}

// Rekap per Askep: jumlah mandor/supervisor yang sudah lapor & total laporan, dirinci per Asisten
function renderAskep(rows) {
  const tambah = (a, r) => {
    a.orang++;
    if (r.total > 0) a.sudah++;
    for (const k of ["atrisk", "nearmiss", "kesehatan", "cka", "total"]) a[k] += r[k];
  };
  const baru = (nama, site) => ({ nama, site, orang: 0, sudah: 0, atrisk: 0, nearmiss: 0, kesehatan: 0, cka: 0, total: 0, asisten: new Map() });
  const askep = new Map();
  for (const r of rows) {
    const key = r.askep_nama ? `${r.site}|${r.askep_npk}` : `${r.site}|~`;
    if (!askep.has(key)) askep.set(key, baru(r.askep_nama ?? "Di luar struktur", r.site));
    const a = askep.get(key);
    tambah(a, r);
    const sub = r.asisten_nama ?? "–";
    if (!a.asisten.has(sub)) a.asisten.set(sub, baru(sub, r.site));
    tambah(a.asisten.get(sub), r);
  }
  const list = [...askep.values()].sort((x, y) => x.site.localeCompare(y.site) || (x.nama === "Di luar struktur") - (y.nama === "Di luar struktur") || x.nama.localeCompare(y.nama));
  const pctCell = (a) => {
    const p = a.orang ? Math.round((a.sudah / a.orang) * 100) : 0;
    return `<td class="num"><span class="ach-pill ${p >= 80 ? "hi" : p >= 50 ? "mid" : "lo"}">${p}%</span></td>`;
  };
  const cells = (a) =>
    `<td class="num">${a.orang}</td><td class="num">${a.sudah}</td>${pctCell(a)}` +
    `<td class="num">${a.atrisk}</td><td class="num">${a.nearmiss}</td><td class="num">${a.kesehatan}</td><td class="num">${a.cka}</td><td class="num"><b>${a.total}</b></td>`;
  const sudah = rows.filter((r) => r.total > 0).length;
  $("kepatuhanInfo").textContent = rows.length ? `${sudah} dari ${rows.length} mandor/supervisor sudah melapor · ${list.length} askep` : "";
  $("kepatuhanTable").innerHTML =
    "<thead><tr><th>Askep / Asisten</th><th>Site</th><th>Mandor &amp; SPV</th><th>Sudah lapor</th><th>% Lapor</th><th>At Risk</th><th>Nearmiss</th><th>RTW</th><th>CKA</th><th>Total</th></tr></thead><tbody>" +
    (list
      .map(
        (a) =>
          `<tr class="kep-askep"><td><b>${esc(a.nama)}</b></td><td>${esc(a.site)}</td>${cells(a)}</tr>` +
          [...a.asisten.values()]
            .sort((x, y) => x.nama.localeCompare(y.nama))
            .map((s) => `<tr><td class="kep-nama">Asisten ${esc(s.nama)}</td><td>${esc(s.site)}</td>${cells(s)}</tr>`)
            .join("")
      )
      .join("") || '<tr><td colspan="10" class="empty">Tidak ada data untuk filter ini.</td></tr>') +
    "</tbody>";
}

// ---------- catatan verifikasi ----------
let noteCtx = null;
function afterChange() {
  if (dayCtx) openDay(dayCtx.person, dayCtx.date).catch(() => {});
  loadReports();
}
function openNote(ids, text = "", onDone = null) {
  noteCtx = { ids, onDone };
  $("noteTitle").textContent = ids.length > 1 ? `Catatan Verifikasi (${ids.length} laporan)` : "Catatan Verifikasi";
  $("noteText").value = text;
  $("noteError").hidden = true;
  syncChips();
  $("noteDialog").showModal();
}
const noteParts = () => $("noteText").value.split(";").map((x) => x.trim()).filter(Boolean);
function syncChips() {
  const parts = noteParts();
  for (const b of $("noteChips").children) b.classList.toggle("on", parts.includes(b.textContent));
}
$("noteChips").addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  const parts = noteParts();
  const i = parts.indexOf(b.textContent);
  if (i >= 0) parts.splice(i, 1);
  else parts.push(b.textContent);
  $("noteText").value = parts.join("; ");
  syncChips();
});
$("noteText").addEventListener("input", syncChips);
$("closeNote").addEventListener("click", () => $("noteDialog").close());
$("noteForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const catatan = $("noteText").value.trim();
  if (!catatan) {
    $("noteError").textContent = "Pilih atau tulis catatan dulu.";
    $("noteError").hidden = false;
    return;
  }
  $("noteSave").disabled = true;
  try {
    const out = await api("/api/reports/note", { method: "POST", body: { items: noteCtx.ids.map((id) => ({ type: reportType, id })), catatan } });
    $("noteDialog").close();
    noteCtx.onDone?.();
    if (dayCtx) $("dayInfo").textContent = `${out.updated} laporan diberi catatan perbaikan.`;
    afterChange();
  } catch (err) {
    $("noteError").textContent = err.message;
    $("noteError").hidden = false;
  } finally {
    $("noteSave").disabled = false;
  }
});

// ---------- KEPATUHAN ----------
async function loadKepatuhan() {
  const rows = await api("/api/dashboard/kepatuhan?" + filterParams({ role: kepRole === "ASKEP" ? "MANDOR" : kepRole }));
  const zero = rows.filter((r) => r.total === 0).length;
  $("kepatuhanInfo").textContent = rows.length ? `${rows.length - zero} dari ${rows.length} ${kepRole === "ASISTEN" ? "asisten" : "mandor/supervisor"} sudah melapor` : "";
  const num = (n) => `<td class="num ${n === 0 ? "zero" : ""}">${n}</td>`;
  const counts = (r) =>
    `<td class="num">${r.atrisk}</td><td class="num">${r.nearmiss}</td><td class="num">${r.kesehatan}</td><td class="num">${r.cka}</td>${num(r.total)}`;
  if (kepRole === "ASKEP") return renderAskep(rows);
  if (kepRole === "ASISTEN") {
    $("kepatuhanTable").innerHTML =
      "<thead><tr><th>Nama</th><th>NPK</th><th>Site</th><th>Jabatan</th><th>At Risk</th><th>Nearmiss</th><th>RTW</th><th>CKA</th><th>Total</th></tr></thead><tbody>" +
      rows.map((r) => `<tr><td>${esc(r.nama)}</td><td>${esc(r.npk)}</td><td>${esc(r.site)}</td><td>${esc(r.jabatan ?? "")}</td>${counts(r)}</tr>`).join("") +
      "</tbody>";
    return;
  }
  // Mandor & supervisor dikelompokkan per Asisten + Afd/Bagian
  const groups = new Map();
  for (const r of rows) {
    const key = r.asisten_nama ? `${r.site}|${r.afd_bagian}|${r.asisten_nama}` : `${r.site}|~`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(r);
  }
  let body = "";
  for (const list of groups.values()) {
    const g = list[0];
    const sudah = list.filter((r) => r.total > 0).length;
    const label = g.asisten_nama
      ? `<b>Asisten ${esc(g.asisten_nama)}</b> · Afd/Bagian ${esc(g.afd_bagian)} · ${esc(g.site)}`
      : `<b>Di luar struktur</b> · ${esc(g.site)}`;
    body += `<tr class="kep-grp"><td colspan="9">${label}<span class="kep-grp-n ${sudah === list.length ? "done" : ""}">${sudah}/${list.length} sudah lapor</span></td></tr>`;
    body += list
      .map(
        (r) =>
          `<tr><td class="kep-nama">${esc(r.nama)}</td><td>${esc(r.npk)}</td><td>${r.peran === "SPV" ? "Supervisor" : "Mandor"}</td><td>${esc(r.jabatan ?? "")}</td>${counts(r)}</tr>`
      )
      .join("");
  }
  $("kepatuhanTable").innerHTML =
    "<thead><tr><th>Nama</th><th>NPK</th><th>Peran</th><th>Jabatan</th><th>At Risk</th><th>Nearmiss</th><th>RTW</th><th>CKA</th><th>Total</th></tr></thead><tbody>" +
    (body || '<tr><td colspan="9" class="empty">Tidak ada mandor untuk filter ini.</td></tr>') +
    "</tbody>";
}

// ---------- KELOLA USER ----------
const randomPassword = () => {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
  return Array.from(crypto.getRandomValues(new Uint8Array(10)), (b) => chars[b % chars.length]).join("");
};

async function loadUsers() {
  const users = await api("/api/users");
  $("userTable").innerHTML =
    "<thead><tr><th>Nama</th><th>Email</th><th>Peran</th><th>Status</th><th>Login terakhir</th><th>Aksi</th></tr></thead><tbody>" +
    users
      .map((u) => {
        const self = u.id === me.id;
        const status = !u.active ? '<span class="badge off">Nonaktif</span>' : u.must_change ? '<span class="badge ada">Belum ganti password</span>' : '<span class="badge tidak">Aktif</span>';
        return `<tr><td>${esc(u.nama)}${self ? " <small class='muted'>(Anda)</small>" : ""}</td><td>${esc(u.email)}</td>
          <td>${u.role === "admin" ? "Admin" : u.role === "askep" ? "Askep (otorisasi)" : "SHE Officer"}</td><td>${status}</td>
          <td>${u.last_login_at ? esc(new Date(u.last_login_at.replace(" ", "T") + "Z").toLocaleString("id-ID")) : "–"}</td>
          <td><div class="actions">
            <button class="btn-outline btn-sm" data-act="reset" data-id="${u.id}" data-email="${esc(u.email)}">Reset password</button>
            ${self ? "" : `<button class="btn-outline btn-sm" data-act="${u.active ? "off" : "on"}" data-id="${u.id}">${u.active ? "Nonaktifkan" : "Aktifkan"}</button>`}
          </div></td></tr>`;
      })
      .join("") +
    "</tbody>";
}

$("userTable").addEventListener("click", async (e) => {
  const b = e.target.closest("button[data-act]");
  if (!b) return;
  try {
    if (b.dataset.act === "reset") {
      const pw = prompt(`Password baru untuk ${b.dataset.email} (min. 8 karakter). User wajib menggantinya saat login berikutnya:`, randomPassword());
      if (!pw) return;
      await api(`/api/users/${b.dataset.id}`, { method: "PATCH", body: { password: pw } });
      alert(`Password direset. Berikan password ini ke user:\n\n${pw}`);
    } else {
      await api(`/api/users/${b.dataset.id}`, { method: "PATCH", body: { active: b.dataset.act === "on" } });
    }
    loadUsers();
  } catch (err) {
    alert(err.message);
  }
});

$("genPass").addEventListener("click", () => ($("userForm").elements.password.value = randomPassword()));
$("userForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = $("userForm").elements;
  const body = { nama: f.nama.value, email: f.email.value, role: f.role.value, password: f.password.value };
  try {
    await api("/api/users", { method: "POST", body });
    $("userError").hidden = true;
    alert(`User ditambahkan.\n\nEmail: ${body.email}\nPassword awal: ${body.password}\n\nBerikan ke user; ia wajib mengganti password saat login pertama.`);
    $("userForm").reset();
    loadUsers();
  } catch (err) {
    $("userError").textContent = err.message;
    $("userError").hidden = false;
  }
});

// ---------- GANTI PASSWORD ----------
$("pwForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = $("pwForm").elements;
  $("pwOk").hidden = true;
  const fail = (m) => {
    $("pwError").textContent = m;
    $("pwError").hidden = false;
  };
  if (f.password.value.length < 8) return fail("Password baru minimal 8 karakter.");
  if (f.password.value !== f.password2.value) return fail("Ulangi password tidak sama.");
  try {
    await api("/api/auth/password", { method: "POST", body: { current: f.current.value, password: f.password.value } });
    $("pwError").hidden = true;
    $("pwOk").hidden = false;
    $("pwForm").reset();
  } catch (err) {
    fail(err.message);
  }
});

// ---------- EXPORT EXCEL ----------
const EXPORT_COLS = {
  atrisk: [["ID", "id"], ["Tanggal", "tanggal"], ["Site", "site"], ["Departemen", "departemen"], ["Afd/Bagian", "afd_bagian"],
    ["NPK Askep", "askep_npk"], ["Askep", "askep_nama"], ["NPK Asisten", "asisten_npk"], ["Asisten", "asisten_nama"], ["NPK Mandor", "mandor_npk"], ["Mandor", "mandor_nama"], ["NPK Supervisor", "spv_npk"], ["Supervisor", "spv_nama"],
    ["At Risk", "atrisk"], ["Kode", "kode_atrisk"], ["Perilaku", "kode_label"], ["Uraian Temuan", "uraian_temuan"], ["Pekerja", "pekerja"], ["Hasil Coaching", "hasil_coaching"], ["Foto", "foto_key"], ["Dikirim (UTC)", "created_at"], ["Status", "status"], ["Diverifikasi oleh", "verified_by"], ["Waktu verifikasi (UTC)", "verified_at"], ["Catatan Verifikasi", "catatan_verifikasi"], ["Catatan oleh", "catatan_by"]],
  nearmiss: [["ID", "id"], ["Tanggal", "tanggal"], ["Site", "site"], ["Departemen", "departemen"], ["Afd/Bagian", "afd_bagian"],
    ["NPK Askep", "askep_npk"], ["Askep", "askep_nama"], ["NPK Asisten", "asisten_npk"], ["Asisten", "asisten_nama"], ["NPK Mandor", "mandor_npk"], ["Mandor", "mandor_nama"], ["NPK Supervisor", "spv_npk"], ["Supervisor", "spv_nama"],
    ["Nearmiss", "nearmiss"], ["Sumber Informasi", "sumber_label"], ["Kode", "kode_nearmiss"], ["Jenis", "kode_label"], ["Kategori", "kategori"],
    ["Lokasi Kejadian", "lokasi_kejadian"], ["Plan Perbaikan", "plan_perbaikan"], ["Deskripsi Konseling", "deskripsi_konseling"], ["Foto Lokasi", "foto_lokasi_key"], ["Dikirim (UTC)", "created_at"], ["Status", "status"], ["Diverifikasi oleh", "verified_by"], ["Waktu verifikasi (UTC)", "verified_at"], ["Catatan Verifikasi", "catatan_verifikasi"], ["Catatan oleh", "catatan_by"]],
  kesehatan: [["ID", "id"], ["Tanggal", "tanggal"], ["Site", "site"], ["Departemen", "departemen"], ["Afd/Bagian", "afd_bagian"],
    ["NPK Askep", "askep_npk"], ["Askep", "askep_nama"], ["NPK Asisten", "asisten_npk"], ["Asisten", "asisten_nama"],
    ["NPK Mandor", "mandor_npk"], ["Mandor", "mandor_nama"], ["NPK Supervisor", "spv_npk"], ["Supervisor", "spv_nama"],
    ["Jenis", "jenis"], ["NPK Pekerja", "pekerja_npk"], ["Nama Pekerja", "pekerja_nama"], ["Item Kerja", "item_kerja"],
    ["Nomor PO", "nomor_po"], ["Nama Vendor", "nama_vendor"], ["Jenis Pekerjaan", "jenis_pekerjaan"],
    ["Suhu (°C)", "suhu"], ["Tensi SYS", "tensi_sys"], ["Tensi DIA", "tensi_dia"], ["Indikasi Fatigue", "indikasi_fatigue"],
    ["Q1 Sehat (1=aman)", "q_sehat"], ["Q2 Tidur cukup", "q_tidur"], ["Q3 Tidak lelah", "q_lelah"], ["Q4 Tanpa obat", "q_obat"],
    ["Q5 Tanpa alkohol", "q_alkohol"], ["Q6 Tanpa masalah", "q_masalah"], ["Test Fatigue Dilakukan", "lanjut_test"], ["Hasil Fatigue", "hasil_fatigue"],
    ["Dikirim (UTC)", "created_at"], ["Status", "status"], ["Diverifikasi oleh", "verified_by"], ["Waktu verifikasi (UTC)", "verified_at"], ["Catatan Verifikasi", "catatan_verifikasi"], ["Catatan oleh", "catatan_by"]],
  apd: [["ID", "id"], ["Tanggal", "tanggal"], ["Site", "site"], ["Departemen", "departemen"], ["Afd/Bagian", "afd_bagian"],
    ["NPK Askep", "askep_npk"], ["Askep", "askep_nama"], ["NPK Asisten", "asisten_npk"], ["Asisten", "asisten_nama"],
    ["NPK Mandor", "mandor_npk"], ["Mandor", "mandor_nama"], ["NPK Supervisor", "spv_npk"], ["Supervisor", "spv_nama"],
    ["Jenis", "jenis"], ["NPK Pekerja", "pekerja_npk"], ["Nama Pekerja", "pekerja_nama"], ["Jabatan", "pekerja_jabatan"],
    ["Nomor PO", "nomor_po"], ["Nama Vendor", "nama_vendor"], ["Jenis Pekerjaan", "jenis_pekerjaan"],
    ["Item Kerja", "item_kerja"], ["Dept Item Kerja", "item_departemen"], ["Bagian Item Kerja", "item_bagian"],
    ["Kondisi APD", "kondisi_apd"], ["Jumlah APD", "jumlah_apd"], ["Rusak", "jumlah_rusak"], ["Tidak Dibawa", "jumlah_tidak_bawa"],
    ["Hasil", "hasil"], ["Foto", "foto_key"],
    ["Dikirim (UTC)", "created_at"], ["Status", "status"], ["Diverifikasi oleh", "verified_by"], ["Waktu verifikasi (UTC)", "verified_at"], ["Catatan Verifikasi", "catatan_verifikasi"], ["Catatan oleh", "catatan_by"]],
  cka: [["ID", "id"], ["Tanggal", "tanggal"], ["Site", "site"], ["Departemen", "departemen"], ["Afd/Bagian", "afd_bagian"],
    ["NPK Askep", "askep_npk"], ["Askep", "askep_nama"], ["NPK Asisten", "asisten_npk"], ["Asisten", "asisten_nama"], ["NPK Mandor", "mandor_npk"], ["Mandor", "mandor_nama"], ["NPK Supervisor", "spv_npk"], ["Supervisor", "spv_nama"],
    ["Tema Materi", "tema_materi"], ["Pekerja", "pekerja"], ["Referensi", "referensi"], ["Nomor SOP/IK", "sop_nomor"], ["Judul SOP/IK", "sop_judul"],
    ["Nomor JSA", "jsa_nomor"], ["Judul JSA", "jsa_judul"], ["Video", "video_key"], ["Foto JSA", "foto_jsa_key"], ["Dikirim (UTC)", "created_at"], ["Status", "status"], ["Diverifikasi oleh", "verified_by"], ["Waktu verifikasi (UTC)", "verified_at"], ["Catatan Verifikasi", "catatan_verifikasi"], ["Catatan oleh", "catatan_by"]],
};

// ---------- Download Excel: format template "A Leader" (2_CARAKERJA, 3_NEARMISS, 4_ATRISKBEHAVIOR) + sheet RTW & APD ----------
const BLN = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agt", "Sep", "Okt", "Nov", "Des"];
const SITE_CODE = { BIM: "BIM1", PPS: "PPS1" };
const DEPT_NAME = { TANAMAN: "Tanaman", TEKNIK: "Teknik", PABRIK: "Pabrik", ADMINISTRASI: "Admin", "STAFF ADM": "Admin", PELABUHAN: "Pelabuhan" };
// Rayon per afdeling (mengikuti template A Leader)
const RAYON = {
  BIM: { BA: 1, OA: 1, OB: 1, OC: 1, OE: 1, BB: 2, OD: 2, OF: 2, OG: 2 },
  PPS: { OA: 1, OB: 1, OC: 1, OD: 1, BA: 2, OE: 2, OF: 2 },
};
function lokasi(r) {
  const d = r.departemen;
  if (d === "TANAMAN") return [RAYON[r.site]?.[r.afd_bagian] ? `RAYON ${RAYON[r.site][r.afd_bagian]}` : "", `Afdeling ${r.afd_bagian}`];
  if (d === "PABRIK") return ["PKS", "Other Station"];
  if (d === "TEKNIK") return ["TEKNIK", r.afd_bagian === "Fasilitas" ? "Infrastruktur" : r.afd_bagian];
  if (d === "ADMINISTRASI" || d === "STAFF ADM") return ["ADMIN", "Bangunan (Kerja)"];
  return [d, r.afd_bagian];
}
const kodeTemplate = (k, prefix) => (k ? prefix + Number(String(k).replace(/\D/g, "")) : "");
const pekerjaList = (r) => {
  try {
    const list = JSON.parse(r.pekerja_json || "[]");
    return list.length ? list : [null];
  } catch {
    return [null];
  }
};
const HEAD = ["NO", "SITE", "STATUS", "TGL_PELAKSANAAN", "BULAN", "TAHUN", "DEPT", "NPK ASKEP", "NAMA ASKEP", "NPK ASISTEN", "NAMA ASISTEN",
  "NAMA MANDOR/SPV", "LOKASI (L1)", "LOKASI (L2)", "LOKASI (L3)", "NAMA PEKERJA", "JABATAN PEKERJA"];
const HINT = ["", "[pilih]", "[pilih]", "[pilih]", "[pilih]", "[pilih]", "[pilih]", " (7 DIGIT)", "", " (7 DIGIT)", "", "", "[pilih]", "[pilih]", "[pilih]", "", ""];
const WIDTH = [8.7, 9.4, 13.1, 21.4, 12.4, 12.6, 10.4, 16.6, 30, 18.4, 30, 30, 16.4, 16.6, 16.6, 26, 24];
const EXTRA = ["ID Laporan", "Status Verifikasi", "Catatan Verifikasi"];
function dasar(r, p) {
  const [l1, l2] = lokasi(r);
  const [y, m, d] = r.tanggal.split("-").map(Number);
  return [null, SITE_CODE[r.site] ?? r.site, "Internal", d, `${m}.${BLN[m - 1]}`, y, DEPT_NAME[r.departemen] ?? r.departemen,
    r.askep_npk, r.askep_nama, r.asisten_npk, r.asisten_nama, r.mandor_nama, l1, l2, "", p?.nama ?? "", p?.jabatan ?? ""];
}
const extra = (r) => [r.id, r.status === "VERIFIED" ? "Verified" : r.status === "PERBAIKAN" ? "Perlu Perbaikan" : "Uploaded", r.catatan_verifikasi ?? ""];
const link = (k, label) => (k ? { text: label, hyperlink: `${location.origin}/foto/${encodeURIComponent(k)}` } : "");

const TEMPLATE_SHEETS = [
  {
    name: "2_CARAKERJA", type: "cka",
    head: ["Tema Materi Cara Kerja Aman", "NO JSA / IK /SOP", "JUDUL JSA / IK /SOP", "Dokumentasi Pelaksanaan"],
    hint: ["", "", "", "(Input Gambar)"], width: [45, 34, 40, 26],
    rows: (r) => pekerjaList(r).map((p) => [...dasar(r, p), r.tema_materi,
      r.referensi === "JSA" ? r.jsa_nomor : r.sop_nomor, r.referensi === "JSA" ? r.jsa_judul : r.sop_judul,
      r.video_key ? link(r.video_key, "Video CKA") : link(r.foto_jsa_key, "Foto JSA"), ...extra(r)]),
  },
  {
    name: "3_NEARMISS", type: "nearmiss",
    head: ["Code Nearmiss", "Code Kronologi Nearmiss", "Sumber Informasi", "Column1"],
    hint: ["[pilih]", "[pilih]", "[pilih]", ""], width: [16, 24, 22, 12],
    rows: (r) => {
      const ada = r.nearmiss === "ADA";
      const kat = r.kategori === "LINGKUNGAN" ? "Lingkungan" : r.kategori === "PERILAKU" ? "Perilaku" : "";
      return [[...dasar(r, null), ada ? kodeTemplate(r.kode_nearmiss, "NM") : "", ada ? kat : "", ada ? r.sumber_label ?? r.sumber_info : "", "",
        ...extra(r), link(r.foto_lokasi_key, "Foto Lokasi")]];
    },
    extraHead: ["Foto Lokasi"],
  },
  {
    name: "4_ATRISKBEHAVIOR", type: "atrisk",
    head: ["Code AT RISK BEHAVIOR", "Uraian Temuan", "Kategori Perilaku", "Rekomendasi Perbaikan", "Foto Pelaksanaan Pengamatan", "CEK1", "CEK2", "CEK3", "CEK4", "MONEV"],
    hint: ["[pilih]", "", "[rumus]", "[pilih]", "(Input Gambar)", "", "", "", "", ""], width: [22, 36, 23, 24, 30, 10, 11, 9, 9, 13],
    rows: (r) => {
      const ada = r.atrisk === "ADA";
      return pekerjaList(r).map((p) => [...dasar(r, ada ? p : null), ada ? kodeTemplate(r.kode_atrisk, "AR") : "AR0", ada ? r.uraian_temuan : "",
        ada ? "At Risk Behavior" : "Safe Behavior", ada ? "Couching & Conseling" : "", link(r.foto_key, "Foto Pengamatan"), "", "", "", "", "",
        ...extra(r), ada ? r.hasil_coaching ?? "" : ""]);
    },
    extraHead: ["Hasil Coaching"],
  },
];

let excelJsLoading = null;
function loadExcelJs() {
  if (window.ExcelJS) return Promise.resolve();
  excelJsLoading ??= new Promise((ok, fail) => {
    const s = document.createElement("script");
    s.src = "https://cdnjs.cloudflare.com/ajax/libs/exceljs/4.4.0/exceljs.min.js";
    s.onload = ok;
    s.onerror = () => {
      excelJsLoading = null;
      fail(new Error("Komponen Excel gagal dimuat, periksa koneksi lalu coba lagi."));
    };
    document.head.append(s);
  });
  return excelJsLoading;
}

const GOLD = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFFC000" } };
const GOLD_LIGHT = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFFF2CC" } };
const GREY = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE7E6E6" } };
const THIN = { style: "thin", color: { argb: "FF808080" } };
const BORDER = { top: THIN, left: THIN, bottom: THIN, right: THIN };

function addSheet(wb, name, head, hint, widths, rows, extraHead) {
  const ws = wb.addWorksheet(name, { views: [{ state: "frozen", ySplit: 2 }] });
  const allHead = [...head, ...extraHead];
  ws.columns = allHead.map((h, i) => ({ width: widths[i] ?? 22 }));
  ws.addRow(allHead);
  ws.addRow([...hint, ...extraHead.map(() => "")]);
  rows.forEach((row, i) => {
    row[0] = i + 1;
    ws.addRow(row);
  });
  const nTemplate = head.length;
  ws.eachRow((row, rn) => {
    for (let c = 1; c <= allHead.length; c++) {
      const cell = row.getCell(c);
      const isExtra = c > nTemplate;
      cell.border = BORDER;
      if (rn <= 2) {
        cell.fill = isExtra ? GREY : GOLD;
        cell.font = { bold: rn === 1, italic: rn === 2, color: { argb: "FF000000" } };
        cell.alignment = { horizontal: rn === 1 ? "center" : "left", vertical: "middle", wrapText: true };
      } else {
        if (!isExtra) cell.fill = GOLD_LIGHT;
        cell.alignment = { horizontal: c <= 8 || c === 10 ? "center" : "left", vertical: "middle", wrapText: false };
        if (cell.value && typeof cell.value === "object" && cell.value.hyperlink) cell.font = { color: { argb: "FF0563C1" }, underline: true };
      }
    }
  });
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: allHead.length } };
  return ws;
}

$("exportBtn").addEventListener("click", async () => {
  const btn = $("exportBtn");
  btn.disabled = true;
  try {
    await loadExcelJs();
    const wb = new ExcelJS.Workbook();
    for (const t of TEMPLATE_SHEETS) {
      const { rows } = await api("/api/dashboard/reports?" + filterParams({ type: t.type, limit: 5000 }));
      const data = [...rows].reverse().flatMap(t.rows); // urut tanggal lama -> baru
      addSheet(wb, t.name, [...HEAD, ...t.head], [...HINT, ...t.hint], [...WIDTH, ...t.width], data, [...EXTRA, ...(t.extraHead ?? [])]);
    }
    // RTW & APD: tidak ada di template, kolom seperti sebelumnya
    for (const type of ["kesehatan", "apd"]) {
      const { rows } = await api("/api/dashboard/reports?" + filterParams({ type, limit: 5000 }));
      const cols = EXPORT_COLS[type];
      const data = rows.map((r) => [null, ...cols.map(([, k]) => (/_key$/.test(k) ? link(r[k], "Foto") : r[k] ?? ""))]);
      const head = ["NO", ...cols.map(([h]) => h)];
      const ws = addSheet(wb, TYPE_NAME[type], head, head.map(() => ""), head.map((h) => Math.max(10, Math.min(40, h.length + 4))), data, []);
      ws.getRow(2).hidden = true;
    }
    const tgl = (v) => {
      if (!v) return "";
      const [y, m, d] = v.split("-").map(Number);
      return { d, m: BLN[m - 1], y };
    };
    const a = tgl($("fFrom").value);
    const b = tgl($("fTo").value);
    const nama = a && b ? `A Leader ${a.d} ${a.m}${a.y !== b.y ? " " + a.y : ""} - ${b.d} ${b.m} ${b.y}` : "A Leader";
    const buf = await wb.xlsx.writeBuffer();
    const url = URL.createObjectURL(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
    const aEl = Object.assign(document.createElement("a"), { href: url, download: `${nama}.xlsx` });
    document.body.append(aEl);
    aEl.click();
    aEl.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  } catch (err) {
    alert("Gagal membuat Excel: " + err.message);
  } finally {
    btn.disabled = false;
  }
});

// ---------- navigasi ----------
const TITLES = { ringkasan: "Ringkasan", laporan: "Data Laporan", kepatuhan: "Kepatuhan Lapor", user: "Kelola User", akun: "Ganti Password" };

function refresh() {
  const run = { ringkasan: loadSummary, laporan: loadReports, kepatuhan: loadKepatuhan, user: loadUsers }[view];
  run?.().catch((err) => console.error(err));
}

function showView(name) {
  if (!TITLES[name] || (name === "user" && me.role !== "admin")) name = isAskep() ? "laporan" : "ringkasan";
  if (isAskep() && !["laporan", "akun"].includes(name)) name = "laporan";
  view = name;
  for (const s of document.querySelectorAll(".view")) s.hidden = s.id !== "view-" + name;
  for (const a of document.querySelectorAll(".side-nav a")) a.classList.toggle("active", a.dataset.view === name);
  $("viewTitle").textContent = TITLES[name];
  $("filters").hidden = name === "user" || name === "akun";
  refresh();
}

window.addEventListener("hashchange", () => showView(location.hash.slice(1)));
$("presets").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-preset]");
  if (!b) return;
  applyPreset(b.dataset.preset);
  reportOffset = 0;
  refresh();
});
for (const id of ["fFrom", "fTo"]) {
  $(id).addEventListener("change", () => {
    for (const b of $("presets").children) b.classList.remove("active");
    reportOffset = 0;
    refresh();
  });
}
$("fSite").addEventListener("change", () => {
  refreshDeptAfd();
  reportOffset = 0;
  refresh();
});
$("fDept").addEventListener("change", () => {
  refreshDeptAfd();
  reportOffset = 0;
  refresh();
});
$("fAfd").addEventListener("change", () => {
  reportOffset = 0;
  refresh();
});
$("typeTabs").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-type]");
  if (!b) return;
  reportType = b.dataset.type;
  reportOffset = 0;
  for (const x of $("typeTabs").children) x.classList.toggle("active", x === b);
  loadReports();
});
$("roleTabs").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-role]");
  if (!b) return;
  kepRole = b.dataset.role;
  for (const x of $("roleTabs").children) x.classList.toggle("active", x === b);
  loadKepatuhan();
});
$("prevPage").addEventListener("click", () => {
  reportOffset = Math.max(0, reportOffset - PAGE);
  loadReports();
});
$("nextPage").addEventListener("click", () => {
  reportOffset += PAGE;
  loadReports();
});
$("reportTable").addEventListener("click", (e) => {
  if (e.target.closest("td.chk, th.chk")) {
    if (e.target.id === "pickAll") {
      for (const c of $("reportTable").querySelectorAll("input.pick")) c.checked = e.target.checked;
    }
    return updateVerifyBar();
  }
  const tr = e.target.closest("tr[data-i]");
  if (tr) showDetail(reportRows[Number(tr.dataset.i)]);
});
$("statusTabs").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-status]");
  if (!b) return;
  reportStatus = b.dataset.status;
  reportOffset = 0;
  for (const x of $("statusTabs").children) x.classList.toggle("active", x === b);
  loadReports();
});
$("verifyBtn").addEventListener("click", async () => {
  const picked = [...$("reportTable").querySelectorAll("input.pick:checked")].map((c) => reportRows[Number(c.dataset.i)]);
  if (!picked.length) return;
  if (!isAskep() && !confirm(`Verifikasi ${picked.length} laporan ${TYPE_NAME[reportType]}? Status di lapangan akan berubah menjadi Verified.`)) return;
  $("verifyBtn").disabled = true;
  try {
    const hasil = await aksiUtama(picked);
    if (hasil == null) return updateVerifyBar();
    $("verifyInfo").textContent = hasil;
    loadReports();
  } catch (err) {
    alert(err.message);
    updateVerifyBar();
  }
});
$("closeDetail").addEventListener("click", () => $("detail").close());
$("detail").addEventListener("close", () => $("detailBody").querySelectorAll("video").forEach((v) => v.pause()));
$("logoutBtn").addEventListener("click", async () => {
  await fetch("/api/auth/logout", { method: "POST" });
  location.replace("/login");
});

// ---------- mulai ----------
(async () => {
  const { user } = await api("/api/auth/me");
  if (user.must_change) return location.replace("/login");
  me = user;
  $("userName").textContent = user.nama;
  $("userEmail").textContent = user.email;
  $("userRole").textContent = user.role === "admin" ? "Admin" : user.role === "askep" ? "Askep" : "SHE Officer";
  for (const el of document.querySelectorAll("[data-admin]")) el.hidden = user.role !== "admin";
  const tabs = isAskep()
    ? [["", "Semua"], ["MENUNGGU", "Belum diotorisasi"], ["AUTHORIZED", "Sudah diotorisasi"], ["VERIFIED", "Verified"], ["PERBAIKAN", "Perlu Perbaikan"]]
    : [["", "Semua"], ["MENUNGGU", "Menunggu Asisten"], ["SIAP", "Siap Verifikasi"], ["VERIFIED", "Verified"], ["PERBAIKAN", "Perlu Perbaikan"]];
  $("statusTabs").innerHTML = tabs.map(([v, l]) => `<button type="button" data-status="${v}"${v ? "" : ' class="active"'}>${l}</button>`).join("");
  if (isAskep()) {
    for (const el of document.querySelectorAll("[data-staff]")) el.hidden = true;
    $("verifyBtn").textContent = "Otorisasi terpilih";
    $("verifyInfo").textContent = "Centang laporan yang sudah dicek, lalu klik Otorisasi terpilih.";
    $("matrixInfo").textContent = "Klik angka di tabel untuk melihat & mengotorisasi laporan hari itu.";
    asistenSaya = await api("/api/dashboard/asisten-saya").catch(() => []);
  }
  applyPreset("month");
  await loadBagian().catch(() => {});
  showView(location.hash.slice(1) || "ringkasan");
})();
