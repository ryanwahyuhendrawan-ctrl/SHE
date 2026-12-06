import { setupCommon, pekerjaPicker, validator, showError, showSuccess, hideSuccess, postJson, COMMON_FIELDS } from "./common.js";

const form = document.getElementById("form");
const f = form.elements;
const $ = (id) => document.getElementById(id);
const saveBtn = $("saveBtn");

// Assessment fatigue (sheet Cek Kesehatan): [field, pertanyaan, jawaban berisiko, jawaban aman]
const QUESTIONS = [
  ["q_sehat", "Apakah anda sehat dan tidak ada keluhan fisik yang mengganggu aktivitas?", "SAKIT", "SEHAT"],
  ["q_tidur", "Apakah anda tidur cukup lebih dari 6 jam?", "TIDAK", "CUKUP"],
  ["q_lelah", "Apakah anda merasa kelelahan dan mengantuk?", "LELAH / NGANTUK", "TIDAK"],
  ["q_obat", "Apakah anda mengonsumsi obat-obatan yang menyebabkan kantuk?", "MENGONSUMSI", "TIDAK"],
  ["q_alkohol", "Apakah anda mengonsumsi alkohol dalam 24 jam terakhir?", "MENGONSUMSI", "TIDAK"],
  ["q_masalah", "Apakah anda ada masalah pribadi yang mengganggu konsentrasi kerja?", "ADA MASALAH", "TIDAK"],
];
const SUHU_BATAS = 37;

$("questions").innerHTML = QUESTIONS.map(
  ([name, text, risk, safe], i) => `
  <div class="field question">
    <span>${i + 1}. ${text}</span>
    <div class="toggle" role="radiogroup">
      <label><input type="radio" name="${name}" value="${safe}"><span>${safe}</span></label>
      <label><input type="radio" name="${name}" value="${risk}"><span class="risk">${risk}</span></label>
    </div>
  </div>`
).join("");

const common = setupCommon(form, { onMaster: () => pekerja.reset() });
const pekerja = pekerjaPicker(
  $("pekerja"),
  () => f.site.value,
  () => common.master?.asisten.find((a) => a.npk === f.asisten_npk.value) ?? null,
  { max: 1, staff: false, onChange: fillItemKerja }
);

// Item Kerja = jabatan pekerja (terkunci). Kalau jabatan di data karyawan kosong, boleh diisi manual.
function fillItemKerja(items) {
  const p = items[0];
  const auto = !!p?.jabatan;
  f.item_kerja.value = p?.jabatan ?? "";
  f.item_kerja.readOnly = auto || !p;
  f.item_kerja.classList.toggle("locked", auto || !p);
  f.item_kerja.placeholder = p ? "Jabatan tidak ada di data, isi manual" : "Terisi otomatis setelah pilih pekerja";
  f.item_kerja.classList.remove("invalid");
}
f.mandor_npk.addEventListener("change", () => pekerja.prune());
f.asisten_npk.addEventListener("change", () => pekerja.prune());

// ---- tampil/sembunyi bagian sesuai pilihan ----
const radio = (name) => form.querySelector(`input[name="${name}"]:checked`)?.value ?? "";

// Alur fatigue:
//  - indikasi YA    -> langsung isi hasil test fatigue (tanpa 6 pertanyaan)
//  - indikasi TIDAK -> isi 6 pertanyaan assessment:
//      semua aman   -> LULUS
//      ada berisiko -> mandor pilih lanjut test (isi hasil) atau tidak (LULUS)
function flow() {
  const indikasi = radio("indikasi_fatigue");
  const answers = QUESTIONS.map(([name, , , safe]) => [radio(name), safe]);
  const lengkap = indikasi === "YA" || answers.every(([a]) => a);
  const berisiko = indikasi === "TIDAK" && answers.some(([a, safe]) => a && a !== safe);
  const perluPilihan = indikasi === "TIDAK" && lengkap && berisiko;
  const lanjut = radio("lanjut_test");
  const test = indikasi === "YA" || (perluPilihan && lanjut === "YA");
  let hasil = null;
  if (indikasi && lengkap) {
    if (test) hasil = radio("hasil_fatigue") || null;
    else if (indikasi === "TIDAK" && (!berisiko || lanjut === "TIDAK")) hasil = "LULUS";
  }
  return { indikasi, lengkap, berisiko, perluPilihan, lanjut, test, hasil };
}

function syncSections() {
  $("intiBox").hidden = radio("jenis") !== "INTI";
  $("kontraktorBox").hidden = radio("jenis") !== "KONTRAKTOR";
  const s = flow();
  $("assessmentBox").hidden = s.indikasi !== "TIDAK";
  $("risikoNote").hidden = !s.perluPilihan;
  $("lanjutBox").hidden = !s.perluPilihan;
  $("testBox").hidden = !s.test;
  const box = $("hasilBox");
  box.hidden = !s.hasil;
  if (!s.hasil) return;
  box.className = "hasil-box " + (s.hasil === "LULUS" ? "lulus" : "gagal");
  box.textContent = `Hasil Fatigue: ${s.hasil}`;
  const note = s.test ? "berdasarkan test fatigue" : s.berisiko ? "tanpa test fatigue (keputusan mandor)" : "semua jawaban assessment aman";
  const small = document.createElement("small");
  small.textContent = note;
  box.append(small);
}

function updateSuhu() {
  const v = parseFloat(f.suhu.value);
  const tinggi = v >= SUHU_BATAS;
  $("suhuWarning").hidden = !tinggi;
  f.suhu.classList.toggle("suhu-tinggi", tinggi);
}

form.addEventListener("change", (e) => {
  if (e.target.type === "radio") syncSections();
});
f.suhu.addEventListener("input", updateSuhu);

// ---- simpan ----
form.addEventListener("submit", async (e) => {
  e.preventDefault();
  const v = validator();
  for (const [name, label] of Object.entries(COMMON_FIELDS)) v.need(f[name], label);
  const toggleOf = (name) => form.querySelector(`input[name="${name}"]`).closest(".toggle");
  const jenis = radio("jenis");
  v.need(toggleOf("jenis"), "Jenis pekerja (INTI/KONTRAKTOR)", !!jenis);
  if (jenis === "INTI") {
    v.need(pekerja.input, "Nama Pekerja", pekerja.list.length === 1);
    v.need(f.item_kerja, "Item Kerja");
  } else if (jenis === "KONTRAKTOR") {
    v.need(f.nomor_po, "Nomor PO");
    v.need(f.nama_vendor, "Nama Vendor");
    v.need(f.jenis_pekerjaan, "Jenis Pekerjaan");
    v.need(f.pekerja_nama, "Nama Pekerja");
  }
  v.need(f.suhu, "Suhu");
  v.need(f.tensi_sys, "Tensi Sistol");
  v.need(f.tensi_dia, "Tensi Diastol");
  const indikasi = radio("indikasi_fatigue");
  v.need(toggleOf("indikasi_fatigue"), "Indikasi Fatigue", !!indikasi);
  if (indikasi) {
    if (indikasi === "TIDAK") QUESTIONS.forEach(([name], i) => v.need(toggleOf(name), `Pertanyaan ${i + 1}`, !!radio(name)));
    const s = flow();
    if (s.perluPilihan) v.need(toggleOf("lanjut_test"), "Lanjut test fatigue?", !!s.lanjut);
    if (s.test) v.need(toggleOf("hasil_fatigue"), "Hasil Test Fatigue", !!radio("hasil_fatigue"));
  }
  if (v.problems.length) return showError("Lengkapi dulu: " + v.problems.join(", "));
  showError("");

  const data = {
    ...common.values(),
    jenis,
    suhu: f.suhu.value,
    tensi_sys: Number(f.tensi_sys.value),
    tensi_dia: Number(f.tensi_dia.value),
    indikasi_fatigue: indikasi,
  };
  if (jenis === "INTI") Object.assign(data, { pekerja: pekerja.list, item_kerja: f.item_kerja.value.trim() });
  else {
    Object.assign(data, {
      nomor_po: f.nomor_po.value.trim(),
      nama_vendor: f.nama_vendor.value.trim(),
      jenis_pekerjaan: f.jenis_pekerjaan.value.trim(),
      pekerja_nama: f.pekerja_nama.value.trim(),
    });
  }
  if (indikasi === "TIDAK") for (const [name] of QUESTIONS) data[name] = radio(name);
  const s = flow();
  if (s.perluPilihan) data.lanjut_test = s.lanjut;
  if (s.test) data.hasil_fatigue = radio("hasil_fatigue");

  saveBtn.disabled = true;
  saveBtn.textContent = "Menyimpan…";
  try {
    const out = await postJson("/api/kesehatan", data);
    const nama = jenis === "INTI" ? pekerja.list[0].nama : data.pekerja_nama;
    const suhuNote = out.suhu >= SUHU_BATAS ? ` · ⚠ suhu ${out.suhu} °C` : "";
    showSuccess(form, `Cek kesehatan ${nama}: ${out.hasil_fatigue}${suhuNote}`, out);
  } catch (err) {
    showError("Gagal menyimpan: " + err.message);
  } finally {
    saveBtn.disabled = false;
    saveBtn.textContent = "Simpan Pemeriksaan";
  }
});

// Periksa pekerja berikutnya: data pemeriksaan & mandor dipertahankan, isian pekerja dikosongkan
$("newBtn").addEventListener("click", () => {
  for (const name of ["pekerja_nama", "suhu", "tensi_sys", "tensi_dia"]) f[name].value = "";
  for (const r of form.querySelectorAll('input[type=radio]:not([name="jenis"])')) r.checked = false;
  pekerja.reset();
  updateSuhu();
  syncSections();
  hideSuccess(form);
});
