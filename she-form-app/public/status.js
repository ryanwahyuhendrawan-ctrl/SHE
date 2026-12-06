// Cek Status Laporan (tanpa login), model tabel monitoring:
// baris = mandor & supervisor di bawah asisten, kolom = tanggal, isi = jumlah laporan per hari.
// Ketuk angka untuk melihat isi laporan (termasuk foto/video).
import { fillSelect, today } from "./common.js";

const $ = (id) => document.getElementById(id);
const KEY = "she_status_pilihan";
const MAX_HARI = 62;

const TYPE_LABEL = { cka: "CKA", nearmiss: "Nearmiss", atrisk: "At Risk", kesehatan: "Cek Kesehatan", apd: "APD" };
const GRUP = {
  lk3: { nama: "LK3 Leader", types: ["cka", "nearmiss", "atrisk"] },
  rtw: { nama: "RTW", types: ["kesehatan", "apd"] },
};
const grupKey = new URLSearchParams(location.search).get("grup");
const grup = GRUP[grupKey] ?? null;
const TYPES = grup ? grup.types : ["cka", "nearmiss", "atrisk", "kesehatan", "apd"];
if (grup) {
  const back = document.querySelector("a.back");
  back.href = `${grupKey}.html`;
  back.setAttribute("aria-label", `Kembali ke ${grup.nama}`);
  document.querySelector(".subtitle").textContent = `Cek Status — ${grup.nama}`;
}

let saved = {};
try {
  saved = JSON.parse(localStorage.getItem(KEY) || "{}");
} catch {}
function remember() {
  try {
    saved = { ...saved, site: $("site").value, asisten: $("asisten").value, ["type_" + (grupKey ?? "all")]: type() };
    localStorage.setItem(KEY, JSON.stringify(saved));
  } catch {}
}

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const addDays = (iso, n) => {
  const d = new Date(iso + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const dayOf = (iso) => new Date(iso + "T00:00:00Z").getUTCDay(); // 0 = Minggu
const HARI = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];
const BULAN = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];

// ---- jenis laporan ----
const preferType = saved["type_" + (grupKey ?? "all")];
$("typeToggle").style.gridTemplateColumns = `repeat(${TYPES.length}, 1fr)`;
$("typeToggle").innerHTML = TYPES.map(
  (t, i) =>
    `<label><input type="radio" name="type" value="${t}"${(preferType ? preferType === t : i === 0) ? " checked" : ""}><span>${TYPE_LABEL[t]}</span></label>`
).join("");
if (!document.querySelector('input[name="type"]:checked')) document.querySelector('input[name="type"]').checked = true;
const type = () => document.querySelector('input[name="type"]:checked').value;

// ---- tanggal: default 30 hari terakhir ----
function initDates() {
  const t = today();
  $("to").value = $("to").max = $("from").max = t;
  $("from").value = addDays(t, -29);
}
initDates();
function fixDates(changed) {
  const t = today();
  if ($("to").value > t) $("to").value = t;
  if ($("from").value > $("to").value) {
    if (changed === "from") $("to").value = $("from").value;
    else $("from").value = $("to").value;
  }
  // Batasi rentang supaya tabel tetap ringan
  if ((new Date($("to").value) - new Date($("from").value)) / 864e5 >= MAX_HARI) {
    if (changed === "from") $("to").value = addDays($("from").value, MAX_HARI - 1);
    else $("from").value = addDays($("to").value, -(MAX_HARI - 1));
    if ($("to").value > t) $("to").value = t;
  }
}

function clearTable() {
  $("tableWrap").hidden = true;
  $("summary").hidden = true;
  $("error").hidden = true;
}

async function loadAsisten() {
  const site = $("site").value;
  clearTable();
  if (!site) return fillSelect($("asisten"), [], "Pilih site dulu", () => []);
  fillSelect($("asisten"), [], "Memuat…", () => []);
  const m = await fetch(`/api/master?site=${encodeURIComponent(site)}`).then((r) => r.json());
  // Hanya asisten yang punya mandor di struktur, urutan & grup sama seperti di form
  const ada = new Set(m.struktur.map((r) => r.asisten_npk));
  const items = m.asisten.filter((a) => ada.has(a.npk));
  fillSelect($("asisten"), items, "Pilih asisten…", (a) => [`${a.nama}${a.jabatan ? " – " + a.jabatan : ""}`, a.npk]);
}

// ---- tabel ----
let current = null; // { site, type, people }
let loadSeq = 0;

async function loadMatrix() {
  const site = $("site").value;
  const asisten = $("asisten").value;
  const from = $("from").value;
  const to = $("to").value;
  clearTable();
  if (!site || !asisten || !from || !to) return;
  remember();
  const seq = ++loadSeq;
  $("summary").textContent = "Memuat…";
  $("summary").hidden = false;
  try {
    const q = new URLSearchParams({ site, asisten, type: type(), from, to });
    const res = await fetch(`/api/status/matrix?${q}`);
    const out = await res.json();
    if (!res.ok) throw new Error(out.error);
    if (seq !== loadSeq) return;
    render(out, from, to, site);
  } catch (err) {
    $("summary").hidden = true;
    $("error").textContent = "Gagal memuat status: " + err.message;
    $("error").hidden = false;
  }
}

function render({ people, cells }, from, to, site) {
  const dates = [];
  for (let d = from; d <= to; d = addDays(d, 1)) dates.push(d);
  const kerja = dates.filter((d) => dayOf(d) !== 0).length || 1;
  current = { site, type: type(), people };

  const table = $("table");
  const head =
    `<thead><tr><th class="who" rowspan="2">Mandor / Supervisor</th><th class="ach" rowspan="2">ACH</th>` +
    dates.map((d) => `<th class="day${dayOf(d) === 0 ? " sun" : ""}">${HARI[dayOf(d)]}</th>`).join("") +
    `</tr><tr>` +
    dates.map((d) => `<th class="date${dayOf(d) === 0 ? " sun" : ""}">${Number(d.slice(8))}<small>${BULAN[Number(d.slice(5, 7)) - 1]}</small></th>`).join("") +
    `</tr></thead>`;

  let totalAch = 0;
  let totalLaporan = 0;
  const body = people
    .map((p, i) => {
      const row = cells[p.npk] ?? {};
      const hariLapor = Object.keys(row).length;
      const ach = Math.min(100, Math.round((hariLapor / kerja) * 100));
      totalAch += ach;
      const tds = dates
        .map((d) => {
          const c = row[d];
          const sun = dayOf(d) === 0 ? " sun" : "";
          if (!c) return `<td class="none${sun}">–</td>`;
          const [n, v, pb = 0, w = 0, au = 0] = c;
          totalLaporan += n;
          const cls = pb ? "p" : v === n ? "v" : w || !au ? "u" : "a";
          const label = `${p.nama}, ${d}: ${n} laporan, ${pb ? `${pb} perlu perbaikan` : v === n ? "semua verified" : w ? `${w} menunggu otorisasi Asisten` : `${n - v} menunggu verifikasi SHE`}`;
          return `<td class="${sun}"><button type="button" class="mx-cell ${cls}" data-i="${i}" data-d="${d}" aria-label="${esc(label)}">${n}</button></td>`;
        })
        .join("");
      const achCls = ach >= 80 ? "hi" : ach >= 50 ? "mid" : "lo";
      return `<tr><td class="who"><strong>${esc(p.nama)}</strong><small>${esc(p.peran)} · ${esc(p.npk)}</small></td><td class="ach ${achCls}">${ach}%</td>${tds}</tr>`;
    })
    .join("");
  table.innerHTML = head + `<tbody>${body}</tbody>`;

  const fmt = (d) => `${Number(d.slice(8))} ${BULAN[Number(d.slice(5, 7)) - 1]}`;
  $("summary").textContent = people.length
    ? `${TYPE_LABEL[type()]} · ${fmt(from)} – ${fmt(to)} · ${totalLaporan} laporan · rata-rata ACH ${Math.round(totalAch / people.length)}% (hari lapor ÷ ${kerja} hari kerja tanpa Minggu)`
    : "Belum ada mandor di bawah asisten ini.";
  $("summary").hidden = false;
  $("tableWrap").hidden = !people.length;
  // Geser ke tanggal terbaru
  $("tableWrap").scrollLeft = $("tableWrap").scrollWidth;
}

// ---- rincian laporan ----
const tanggalPanjang = (d) =>
  new Date(d + "T00:00:00").toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
const jam = (createdAt) =>
  new Date(createdAt.replace(" ", "T") + "Z").toLocaleString("id-ID", { hour: "2-digit", minute: "2-digit", day: "numeric", month: "short" });
const lines = (s) => (s ?? "").split("; ").filter(Boolean);

function fieldsOf(t, r) {
  const pekerja = r.pekerja_npk ? `${r.pekerja_nama} (${r.pekerja_npk})` : r.pekerja_nama;
  const kontraktor = r.jenis === "KONTRAKTOR" ? [["Vendor", `${r.nama_vendor ?? ""} · PO ${r.nomor_po ?? ""}`], ["Jenis Pekerjaan", r.jenis_pekerjaan]] : [];
  switch (t) {
    case "atrisk":
      return r.atrisk === "ADA"
        ? [["At Risk", "ADA"], ["Perilaku", `${r.kode_atrisk} – ${r.kode_label ?? ""}`], ["Uraian Temuan", r.uraian_temuan], ["Pekerja", lines(r.pekerja).join("\n")], ["Hasil Coaching", r.hasil_coaching]]
        : [["At Risk", "TIDAK ADA"]];
    case "nearmiss": {
      if (r.nearmiss !== "ADA") return [["Nearmiss", "TIDAK ADA"]];
      const f = [["Nearmiss", "ADA"], ["Sumber Informasi", r.sumber_label ?? r.sumber_info], ["Jenis", `${r.kode_nearmiss} – ${r.kode_label ?? ""}`], ["Kategori", r.kategori]];
      if (r.kategori === "LINGKUNGAN") f.push(["Lokasi Kejadian", r.lokasi_kejadian], ["Plan Perbaikan", r.plan_perbaikan]);
      else f.push(["Deskripsi Konseling", r.deskripsi_konseling]);
      return f;
    }
    case "cka":
      return [
        ["Tema Materi", r.tema_materi],
        ["Peserta", lines(r.pekerja).join("\n")],
        r.referensi === "SOP/IK" ? ["SOP / IK", `${r.sop_nomor} – ${r.sop_judul ?? ""}`] : ["JSA", `${r.jsa_nomor} – ${r.jsa_judul ?? ""}`],
      ];
    case "kesehatan":
      return [
        ["Pekerja", `${pekerja}${r.jenis === "KONTRAKTOR" ? " · kontraktor" : ""}`],
        ...kontraktor,
        ["Suhu", `${r.suhu} °C${r.suhu >= 37 ? " ⚠" : ""}`],
        ["Tensi", `${r.tensi_sys}/${r.tensi_dia} mmHg`],
        ["Indikasi Fatigue", r.indikasi_fatigue],
        ["Hasil Fatigue", r.hasil_fatigue],
      ];
    case "apd":
      return [
        ["Pekerja", `${pekerja}${r.jenis === "KONTRAKTOR" ? " · kontraktor" : ""}`],
        ...kontraktor,
        ["Item Kerja", r.item_kerja],
        ["Kondisi APD", lines(r.kondisi_apd).map((x) => (x.endsWith(": LAYAK") || x.endsWith(": N/A") ? x : "⚠ " + x)).join("\n")],
        ["Hasil", r.hasil],
      ];
  }
  return [];
}

const FILE_LABEL = { foto_key: "Foto", foto_lokasi_key: "Foto Lokasi", video_key: "Video CKA", foto_jsa_key: "Foto JSA" };

async function openDetail(p, d) {
  const t = current.type;
  $("detailTitle").textContent = `${TYPE_LABEL[t]} · ${p.nama}`;
  $("detailBody").innerHTML = `<p class="muted">${esc(tanggalPanjang(d))}</p><p class="muted">Memuat…</p>`;
  $("detail").showModal();
  try {
    const q = new URLSearchParams({ site: current.site, type: t, npk: p.npk, tanggal: d });
    const res = await fetch(`/api/status/detail?${q}`);
    const rows = await res.json();
    if (!res.ok) throw new Error(rows.error);
    $("detailBody").innerHTML =
      `<p class="muted">${esc(tanggalPanjang(d))} · ${rows.length} laporan</p>` +
      rows
        .map((r) => {
          const verified = r.status === "VERIFIED";
          const perbaikan = r.status === "PERBAIKAN";
          const authorized = r.status === "AUTHORIZED";
          const kv = fieldsOf(t, r)
            .map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v ?? "–")}</dd>`)
            .join("");
          const files = r.files
            .map((f) =>
              f.video
                ? `<figure><figcaption>${esc(FILE_LABEL[f.col] ?? "Video")}</figcaption><video src="${f.url}" controls playsinline preload="metadata"></video></figure>`
                : `<figure><figcaption>${esc(FILE_LABEL[f.col] ?? "Foto")}</figcaption><a href="${f.url}" target="_blank" rel="noopener"><img src="${f.url}" alt="${esc(FILE_LABEL[f.col] ?? "Foto")}" loading="lazy"></a></figure>`
            )
            .join("");
          return `<article class="detail-item">
            <div class="detail-meta"><span class="status-pill ${verified ? "verified" : perbaikan ? "perbaikan" : authorized ? "authorized" : "uploaded"}">${verified ? "✓✓ Verified" : perbaikan ? "⚠ Perlu Perbaikan" : authorized ? "✓ Authorized Asisten" : "✓ Uploaded"}</span>
              <small class="muted">#${r.id} · dikirim ${esc(jam(r.created_at))}</small></div>
            ${r.authorized_at ? `<small class="muted">Diotorisasi Asisten ${esc(r.authorized_by ?? "")}</small>` : ""}
            ${perbaikan && r.catatan_verifikasi ? `<div class="catatan-note"><b>Catatan SHE Officer:</b> ${esc(r.catatan_verifikasi)}</div>` : ""}
            <dl class="kv">${kv}</dl>
            ${files ? `<div class="detail-media">${files}</div>` : ""}
          </article>`;
        })
        .join("");
  } catch (err) {
    $("detailBody").innerHTML = `<p class="error">Gagal memuat: ${esc(err.message)}</p>`;
  }
}

$("table").addEventListener("click", (e) => {
  const b = e.target.closest("button.mx-cell");
  if (b) openDetail(current.people[Number(b.dataset.i)], b.dataset.d);
});
$("detailClose").addEventListener("click", () => $("detail").close());
$("detail").addEventListener("click", (e) => {
  if (e.target === $("detail")) $("detail").close();
});
// Hentikan video saat rincian ditutup
$("detail").addEventListener("close", () => ($("detailBody").innerHTML = ""));

// ---- event ----
$("site").addEventListener("change", async () => {
  await loadAsisten();
  remember();
});
$("asisten").addEventListener("change", loadMatrix);
$("typeToggle").addEventListener("change", loadMatrix);
$("from").addEventListener("change", () => {
  fixDates("from");
  loadMatrix();
});
$("to").addEventListener("change", () => {
  fixDates("to");
  loadMatrix();
});

// Buka langsung pilihan terakhir (mis. setelah mengirim laporan)
(async () => {
  if (!saved.site) return;
  $("site").value = saved.site;
  await loadAsisten();
  if (saved.asisten && [...$("asisten").options].some((o) => o.value === saved.asisten)) {
    $("asisten").value = saved.asisten;
    loadMatrix();
  }
})();
