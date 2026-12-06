import {
  setupCommon, fillSelect, mediaInput, pekerjaPicker, validator, showError, showSuccess, hideSuccess, COMMON_FIELDS,
} from "./common.js";

const form = document.getElementById("form");
const f = form.elements;
const section2 = document.getElementById("section2");
const saveBtn = document.getElementById("saveBtn");
const kodeInfo = document.getElementById("kodeInfo");

const common = setupCommon(form, {
  onMaster(master) {
    pekerja.reset();
    fillSelect(f.kode_atrisk, master?.atriskCodes ?? [], master ? "Pilih kode…" : "Pilih site dulu", (c) => [`${c.kode} – ${c.perilaku}`, c.kode]);
    kodeInfo.textContent = "";
  },
});
const foto = mediaInput(document.getElementById("fotoBox"));
const pekerja = pekerjaPicker(
  document.getElementById("pekerja"),
  () => f.site.value,
  () => common.master?.asisten.find((a) => a.npk === f.asisten_npk.value) ?? null
);
// Pekerja dikunci ke asisten; kalau mandor (dan asistennya) berganti, pilihan lama disesuaikan
f.mandor_npk.addEventListener("change", () => pekerja.prune());
f.asisten_npk.addEventListener("change", () => pekerja.prune());

f.kode_atrisk.addEventListener("change", () => {
  const c = common.master?.atriskCodes.find((x) => x.kode === f.kode_atrisk.value);
  kodeInfo.textContent = c ? `${c.perilaku_diamati} · ${c.kategori}` : "";
});

const saveLabel = () => (f.atrisk.value === "ADA" ? "Simpan Laporan" : "Simpan (Tidak Ada Temuan)");
for (const r of form.querySelectorAll('input[name="atrisk"]')) {
  r.addEventListener("change", () => {
    section2.hidden = f.atrisk.value !== "ADA";
    saveBtn.hidden = false;
    saveBtn.textContent = saveLabel();
  });
}

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  const v = validator();
  for (const [name, label] of Object.entries(COMMON_FIELDS)) v.need(f[name], label);
  v.need(document.getElementById("fotoBox"), "Foto Pengamatan", !!foto.blob);
  if (f.atrisk.value === "ADA") {
    v.need(f.kode_atrisk, "Kode At Risk Behavior");
    v.need(f.uraian_temuan, "Uraian Temuan");
    v.need(f.hasil_coaching, "Hasil Coaching Konseling");
    v.need(pekerja.input, "Pekerja (minimal 1)", pekerja.list.length > 0);
  }
  if (v.problems.length) return showError("Lengkapi dulu: " + v.problems.join(", "));
  showError("");

  const data = { ...common.values(), atrisk: f.atrisk.value };
  if (data.atrisk === "ADA") {
    Object.assign(data, {
      kode_atrisk: f.kode_atrisk.value,
      uraian_temuan: f.uraian_temuan.value.trim(),
      hasil_coaching: f.hasil_coaching.value.trim(),
      pekerja: pekerja.list,
    });
  }
  const body = new FormData();
  body.append("data", JSON.stringify(data));
  body.append("foto", foto.blob, "foto.jpg");

  saveBtn.disabled = true;
  saveBtn.textContent = "Menyimpan…";
  try {
    const res = await fetch("/api/atrisk", { method: "POST", body });
    const out = await res.json();
    if (!res.ok) throw new Error(out.missing ? `${out.error}: ${out.missing.join(", ")}` : out.error);
    showSuccess(form, `Laporan At Risk Behavior (${data.atrisk}) berhasil dikirim.`, out);
  } catch (err) {
    showError("Gagal menyimpan: " + err.message);
  } finally {
    saveBtn.disabled = false;
    saveBtn.textContent = saveLabel();
  }
});

// Isi laporan baru: site, tanggal, dan atasan dipertahankan supaya input berikutnya cepat
document.getElementById("newBtn").addEventListener("click", () => {
  for (const name of ["kode_atrisk", "uraian_temuan", "hasil_coaching"]) f[name].value = "";
  for (const r of form.querySelectorAll('input[name="atrisk"]')) r.checked = false;
  kodeInfo.textContent = "";
  foto.reset();
  pekerja.reset();
  section2.hidden = true;
  saveBtn.hidden = true;
  hideSuccess(form);
});
