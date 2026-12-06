import {
  setupCommon, mediaInput, uploadFile, pekerjaPicker, validator, showError, showSuccess, hideSuccess, postJson, COMMON_FIELDS,
} from "./common.js";

const form = document.getElementById("form");
const f = form.elements;
const $ = (id) => document.getElementById(id);
const saveBtn = $("saveBtn");

const KONDISI = [
  ["LAYAK", "Layak", ""],
  ["RUSAK", "Rusak", "risk"],
  ["TIDAK MEMBAWA", "Tidak Bawa", "risk"],
  ["N/A", "N/A", "na"],
];

// Jabatan di data karyawan yang namanya berbeda dengan Item Kerja di DB APD
const ALIAS_JABATAN = {
  "PEMANEN": "PANEN",
  "PEMANEN KEMITRAAN": "PANEN",
  "MANDOR PANEN KEMITRAAN": "MANDOR PANEN",
  "MANDOR RAWAT KEMITRAAN": "MANDOR RAWAT",
  "SUPERVISOR AFDELING KEMITRAAN": "SUPERVISOR AFDELING",
  "OPERATOR PENGANGKONG": "PENGANGKONG",
  "KRANI TANAMAN": "KRANI",
};

let items = []; // master apd_items
const common = setupCommon(form, {
  onMaster: (m) => {
    items = m?.apdItems ?? [];
    pekerja.reset();
    fillItems();
  },
});
const foto = mediaInput($("fotoBox"));
const pekerja = pekerjaPicker(
  $("pekerja"),
  () => f.site.value,
  () => common.master?.asisten.find((a) => a.npk === f.asisten_npk.value) ?? null,
  { max: 1, staff: false, onChange: suggestItem }
);
f.mandor_npk.addEventListener("change", () => pekerja.prune());
f.asisten_npk.addEventListener("change", () => pekerja.prune());

// ---- Item Kerja: dikelompokkan per departemen/bagian, departemen terpilih di atas ----
function fillItems() {
  const keep = f.item_id.value;
  const dept = f.departemen.value.toUpperCase();
  const sel = f.item_id;
  sel.innerHTML = "";
  const ph = new Option(items.length ? "Pilih Item Kerja" : "Pilih site dulu", "");
  sel.add(ph);
  const groups = new Map();
  const sorted = [...items].sort((a, b) => (b.departemen === dept) - (a.departemen === dept) || a.id - b.id);
  for (const it of sorted) {
    const label = it.departemen === it.bagian ? it.departemen : `${it.departemen} · ${it.bagian}`;
    if (!groups.has(label)) groups.set(label, []);
    groups.get(label).push(it);
  }
  for (const [label, list] of groups) {
    const g = document.createElement("optgroup");
    g.label = label;
    for (const it of list) g.append(new Option(it.item_kerja, it.id));
    sel.append(g);
  }
  sel.disabled = !items.length;
  if (keep && items.some((it) => String(it.id) === keep)) sel.value = keep;
  renderApd();
}
f.departemen.addEventListener("change", fillItems);

// Pilih Item Kerja otomatis bila jabatan pekerja cocok (masih bisa diganti)
function suggestItem(list) {
  const jab = (list[0]?.jabatan ?? "").toUpperCase().trim();
  const nama = ALIAS_JABATAN[jab] ?? jab;
  const dept = f.departemen.value.toUpperCase();
  const cocok = items.filter((it) => it.item_kerja === nama);
  const pilih = cocok.find((it) => it.departemen === dept) ?? cocok[0];
  $("itemNote").textContent = list[0]
    ? pilih
      ? `Otomatis dari jabatan "${list[0].jabatan}" — ganti bila pekerjaannya berbeda`
      : `Jabatan "${list[0].jabatan || "-"}" tidak ada di DB APD — pilih Item Kerja sesuai pekerjaannya`
    : "Daftar APD wajib muncul sesuai Item Kerja (DB APD)";
  if (pilih) {
    f.item_id.value = String(pilih.id);
    f.item_id.classList.remove("invalid");
    renderApd();
  }
}

const currentItem = () => items.find((it) => String(it.id) === f.item_id.value) ?? null;
const apdName = (i) => `kondisi_${i}`;

// Checklist APD wajib, tiap APD: Layak / Rusak / Tidak Bawa. Pilihan yang sudah diisi dipertahankan bila APD sama.
function renderApd() {
  const prev = Object.fromEntries(
    [...$("apdList").querySelectorAll("input:checked")].map((r) => [r.closest(".question").dataset.apd, r.value])
  );
  const it = currentItem();
  const list = it ? it.apd.split("|") : [];
  $("apdList").innerHTML = list
    .map(
      (apd, i) => `
    <div class="field question" data-apd="${apd}">
      <span>${i + 1}. ${apd}</span>
      <div class="toggle four" role="radiogroup" aria-label="${apd}">
        ${KONDISI.map(
          ([v, label, cls]) =>
            `<label><input type="radio" name="${apdName(i)}" value="${v}"${prev[apd] === v ? " checked" : ""}><span class="${cls}">${label}</span></label>`
        ).join("")}
      </div>
    </div>`
    )
    .join("");
  updateHasil();
}
f.item_id.addEventListener("change", () => {
  f.item_id.classList.remove("invalid");
  renderApd();
});

function kondisiList() {
  return [...$("apdList").querySelectorAll(".question")].map((q) => [q.dataset.apd, q.querySelector("input:checked")?.value ?? ""]);
}

function updateHasil() {
  const list = kondisiList();
  const box = $("hasilBox");
  const lengkap = list.length > 0 && list.every(([, k]) => k);
  box.hidden = !lengkap;
  if (!lengkap) return;
  const rusak = list.filter(([, k]) => k === "RUSAK").length;
  const tidak = list.filter(([, k]) => k === "TIDAK MEMBAWA").length;
  const ok = rusak + tidak === 0;
  box.className = "hasil-box " + (ok ? "lulus" : "gagal");
  box.textContent = ok ? "APD SESUAI" : "APD TIDAK SESUAI";
  const small = document.createElement("small");
  const na = list.filter(([, k]) => k === "N/A").length;
  small.textContent = ok
    ? `${list.length - na} APD layak${na ? ` · ${na} N/A` : ""}`
    : [rusak && `${rusak} rusak`, tidak && `${tidak} tidak dibawa`].filter(Boolean).join(" · ");
  box.append(small);
}

const radio = (name) => form.querySelector(`input[name="${name}"]:checked`)?.value ?? "";
form.addEventListener("change", (e) => {
  if (e.target.name === "jenis") {
    $("intiBox").hidden = radio("jenis") !== "INTI";
    $("kontraktorBox").hidden = radio("jenis") !== "KONTRAKTOR";
  }
  if (e.target.name?.startsWith("kondisi_")) {
    e.target.closest(".toggle").classList.remove("invalid");
    updateHasil();
  }
});

// ---- simpan ----
form.addEventListener("submit", async (e) => {
  e.preventDefault();
  const v = validator();
  for (const [name, label] of Object.entries(COMMON_FIELDS)) v.need(f[name], label);
  const jenis = radio("jenis");
  v.need(form.querySelector('input[name="jenis"]').closest(".toggle"), "Jenis pekerja (INTI/KONTRAKTOR)", !!jenis);
  if (jenis === "INTI") {
    v.need(pekerja.input, "Nama Pekerja", pekerja.list.length === 1);
  } else if (jenis === "KONTRAKTOR") {
    v.need(f.nomor_po, "Nomor PO");
    v.need(f.nama_vendor, "Nama Vendor");
    v.need(f.jenis_pekerjaan, "Jenis Pekerjaan");
    v.need(f.pekerja_nama, "Nama Pekerja");
  }
  v.need(f.item_id, "Item Kerja");
  const kondisi = kondisiList();
  kondisi.forEach(([apd, k], i) => v.need(form.querySelector(`input[name="${apdName(i)}"]`).closest(".toggle"), `Kondisi ${apd}`, !!k));
  if (v.problems.length) return showError("Lengkapi dulu: " + v.problems.join(", "));
  showError("");

  const data = {
    ...common.values(),
    jenis,
    item_id: Number(f.item_id.value),
    kondisi: Object.fromEntries(kondisi),
  };
  if (jenis === "INTI") data.pekerja = pekerja.list;
  else {
    Object.assign(data, {
      nomor_po: f.nomor_po.value.trim(),
      nama_vendor: f.nama_vendor.value.trim(),
      jenis_pekerjaan: f.jenis_pekerjaan.value.trim(),
      pekerja_nama: f.pekerja_nama.value.trim(),
    });
  }

  saveBtn.disabled = true;
  try {
    if (foto.blob) {
      data.foto_key = await uploadFile(foto.blob, "apd", (p) => {
        saveBtn.textContent = `Mengunggah foto… ${Math.round(p * 100)}%`;
      });
    }
    saveBtn.textContent = "Menyimpan…";
    const out = await postJson("/api/apd", data);
    const nama = jenis === "INTI" ? pekerja.list[0].nama : data.pekerja_nama;
    const detail = out.hasil === "SESUAI" ? "" : ` (${[out.rusak && `${out.rusak} rusak`, out.tidak_bawa && `${out.tidak_bawa} tidak dibawa`].filter(Boolean).join(", ")})`;
    showSuccess(form, `APD ${nama}: ${out.hasil}${detail}`, out);
  } catch (err) {
    showError("Gagal menyimpan: " + err.message);
  } finally {
    saveBtn.disabled = false;
    saveBtn.textContent = "Simpan Pemeriksaan";
  }
});

// Periksa pekerja berikutnya: data pemeriksaan, mandor, dan Item Kerja dipertahankan; kondisi APD dikosongkan
$("newBtn").addEventListener("click", () => {
  for (const name of ["pekerja_nama"]) f[name].value = "";
  for (const r of $("apdList").querySelectorAll("input")) r.checked = false;
  pekerja.reset();
  foto.reset();
  updateHasil();
  hideSuccess(form);
});
