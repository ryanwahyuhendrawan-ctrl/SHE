import {
  setupCommon, mediaInput, uploadFile, pekerjaPicker, searchBox, validator, showError, showSuccess, hideSuccess, postJson, COMMON_FIELDS,
} from "./common.js";

const form = document.getElementById("form");
const f = form.elements;
const saveBtn = document.getElementById("saveBtn");
const sopBox = document.getElementById("sopBox");
const jsaBox = document.getElementById("jsaBox");
const sopPicked = document.getElementById("sopPicked");
const sopSearchWrap = document.querySelector("#sopSearch .search");

const common = setupCommon(form, { onMaster: () => pekerja.reset() });
const video = mediaInput(document.getElementById("videoBox"), { video: true });
const fotoJsa = mediaInput(document.getElementById("fotoJsaBox"));
const pekerja = pekerjaPicker(
  document.getElementById("pekerja"),
  () => f.site.value,
  () => common.master?.asisten.find((a) => a.npk === f.asisten_npk.value) ?? null
);
// Pekerja dikunci ke asisten; kalau mandor (dan asistennya) berganti, pilihan lama disesuaikan
f.mandor_npk.addEventListener("change", () => pekerja.prune());
f.asisten_npk.addEventListener("change", () => pekerja.prune());

// ---- SOP/IK ----
let sop = null;
function setSop(item) {
  sop = item;
  sopPicked.hidden = !item;
  sopSearchWrap.hidden = !!item;
  if (item) {
    sopPicked.querySelector("strong").textContent = item.judul;
    sopPicked.querySelector("small").textContent = `${item.nomor} · ${item.dept}`;
    sopPicked.classList.remove("invalid");
  }
}
const sopInput = searchBox(document.getElementById("sopSearch"), {
  fetchItems: (q) => fetch(`/api/sop?q=${encodeURIComponent(q)}&dept=${encodeURIComponent(f.departemen.value)}`).then((r) => r.json()),
  renderItem: (s) => [s.judul, `${s.nomor} · ${s.dept}`],
  onPick: setSop,
});
sopPicked.querySelector("button").addEventListener("click", () => {
  setSop(null);
  sopInput.focus();
});

for (const r of form.querySelectorAll('input[name="referensi"]')) {
  r.addEventListener("change", () => {
    sopBox.hidden = f.referensi.value !== "SOP/IK";
    jsaBox.hidden = f.referensi.value !== "JSA";
  });
}

// ---- Simpan ----
const MAX_VIDEO = 95 * 1024 * 1024;

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  const v = validator();
  for (const [name, label] of Object.entries(COMMON_FIELDS)) v.need(f[name], label);
  v.need(document.getElementById("videoBox"), "Video CKA", !!video.blob);
  v.need(pekerja.input, "Pekerja (minimal 1)", pekerja.list.length > 0);
  v.need(f.tema_materi, "Tema Materi");
  v.need(form.querySelector('input[name="referensi"]').closest(".toggle"), "Referensi (SOP/IK atau JSA)", !!f.referensi.value);
  if (f.referensi.value === "SOP/IK") {
    v.need(sop ? sopPicked : sopInput, "Judul SOP/IK", !!sop);
  } else if (f.referensi.value === "JSA") {
    v.need(f.jsa_nomor, "Nomor JSA");
    v.need(f.jsa_judul, "Judul JSA");
    v.need(document.getElementById("fotoJsaBox"), "Foto JSA", !!fotoJsa.blob);
  }
  if (v.problems.length) return showError("Lengkapi dulu: " + v.problems.join(", "));
  if (video.blob.size > MAX_VIDEO) {
    return showError(`Video terlalu besar (${(video.blob.size / 1048576).toFixed(0)} MB). Maksimal 95 MB — rekam lebih pendek atau turunkan resolusi kamera.`);
  }
  showError("");

  saveBtn.disabled = true;
  try {
    const data = {
      ...common.values(),
      tema_materi: f.tema_materi.value.trim(),
      referensi: f.referensi.value,
      pekerja: pekerja.list,
    };
    data.video_key = await uploadFile(video.blob, "cka", (p) => {
      saveBtn.textContent = `Mengunggah video… ${Math.round(p * 100)}%`;
    });
    if (data.referensi === "SOP/IK") {
      data.sop_nomor = sop.nomor;
    } else {
      data.jsa_nomor = f.jsa_nomor.value.trim();
      data.jsa_judul = f.jsa_judul.value.trim();
      data.foto_jsa_key = await uploadFile(fotoJsa.blob, "cka", (p) => {
        saveBtn.textContent = `Mengunggah foto JSA… ${Math.round(p * 100)}%`;
      });
    }
    saveBtn.textContent = "Menyimpan…";
    const out = await postJson("/api/cka", data);
    showSuccess(form, "Laporan CKA berhasil dikirim.", out);
  } catch (err) {
    showError("Gagal menyimpan: " + err.message);
  } finally {
    saveBtn.disabled = false;
    saveBtn.textContent = "Simpan Laporan";
  }
});

// Isi laporan baru: site, tanggal, dan atasan dipertahankan
document.getElementById("newBtn").addEventListener("click", () => {
  for (const name of ["tema_materi", "jsa_nomor", "jsa_judul"]) f[name].value = "";
  for (const r of form.querySelectorAll('input[name="referensi"]')) r.checked = false;
  video.reset();
  fotoJsa.reset();
  pekerja.reset();
  setSop(null);
  sopBox.hidden = jsaBox.hidden = true;
  hideSuccess(form);
});
