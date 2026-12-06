import {
  setupCommon, fillSelect, mediaInput, uploadFile, validator, showError, showSuccess, hideSuccess, postJson, COMMON_FIELDS,
} from "./common.js";

const form = document.getElementById("form");
const f = form.elements;
const section2 = document.getElementById("section2");
const lingkungan = document.getElementById("lingkungan");
const perilaku = document.getElementById("perilaku");
const saveBtn = document.getElementById("saveBtn");

const common = setupCommon(form, {
  onMaster(master) {
    fillSelect(f.sumber_info, master?.sumberInfo ?? [], master ? "Pilih sumber informasi…" : "Pilih site dulu", (s) => [`${s.kode} – ${s.nama}`, s.kode]);
    fillSelect(f.kode_nearmiss, master?.nearmissCodes ?? [], master ? "Pilih kode…" : "Pilih site dulu", (c) => [`${c.kode} – ${c.deskripsi}`, c.kode]);
  },
});
const fotoLokasi = mediaInput(document.getElementById("fotoLokasiBox"));

const saveLabel = () => (f.nearmiss.value === "ADA" ? "Simpan Laporan" : "Simpan (Tidak Ada Nearmiss)");
for (const r of form.querySelectorAll('input[name="nearmiss"]')) {
  r.addEventListener("change", () => {
    section2.hidden = f.nearmiss.value !== "ADA";
    saveBtn.hidden = false;
    saveBtn.textContent = saveLabel();
  });
}
for (const r of form.querySelectorAll('input[name="kategori"]')) {
  r.addEventListener("change", () => {
    lingkungan.hidden = f.kategori.value !== "LINGKUNGAN";
    perilaku.hidden = f.kategori.value !== "PERILAKU";
  });
}

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  const v = validator();
  for (const [name, label] of Object.entries(COMMON_FIELDS)) v.need(f[name], label);
  const ada = f.nearmiss.value === "ADA";
  if (ada) {
    v.need(f.sumber_info, "Sumber Informasi");
    v.need(f.kode_nearmiss, "Kode Nearmiss");
    v.need(form.querySelector('input[name="kategori"]').closest(".toggle"), "Kategori Nearmiss", !!f.kategori.value);
    if (f.kategori.value === "LINGKUNGAN") {
      v.need(f.lokasi_kejadian, "Lokasi Kejadian");
      v.need(document.getElementById("fotoLokasiBox"), "Foto Verifikasi Lokasi", !!fotoLokasi.blob);
      v.need(f.plan_perbaikan, "Plan Perbaikan Lingkungan");
    } else if (f.kategori.value === "PERILAKU") {
      v.need(f.deskripsi_konseling, "Deskripsi Konseling");
    }
  }
  if (v.problems.length) return showError("Lengkapi dulu: " + v.problems.join(", "));
  showError("");

  saveBtn.disabled = true;
  try {
    const data = { ...common.values(), nearmiss: f.nearmiss.value };
    if (ada) {
      Object.assign(data, {
        sumber_info: f.sumber_info.value,
        kode_nearmiss: f.kode_nearmiss.value,
        kategori: f.kategori.value,
      });
      if (data.kategori === "LINGKUNGAN") {
        saveBtn.textContent = "Mengunggah foto…";
        data.foto_lokasi_key = await uploadFile(fotoLokasi.blob, "nearmiss", (p) => {
          saveBtn.textContent = `Mengunggah foto… ${Math.round(p * 100)}%`;
        });
        data.lokasi_kejadian = f.lokasi_kejadian.value.trim();
        data.plan_perbaikan = f.plan_perbaikan.value.trim();
      } else {
        data.deskripsi_konseling = f.deskripsi_konseling.value.trim();
      }
    }
    saveBtn.textContent = "Menyimpan…";
    const out = await postJson("/api/nearmiss", data);
    showSuccess(form, `Laporan Nearmiss (${data.nearmiss}${ada ? " · " + data.kategori : ""}) berhasil dikirim.`, out);
  } catch (err) {
    showError("Gagal menyimpan: " + err.message);
  } finally {
    saveBtn.disabled = false;
    saveBtn.textContent = saveLabel();
  }
});

// Isi laporan baru: site, tanggal, dan atasan dipertahankan
document.getElementById("newBtn").addEventListener("click", () => {
  for (const name of ["sumber_info", "kode_nearmiss", "lokasi_kejadian", "plan_perbaikan", "deskripsi_konseling"]) f[name].value = "";
  for (const r of form.querySelectorAll('input[name="nearmiss"], input[name="kategori"]')) r.checked = false;
  fotoLokasi.reset();
  section2.hidden = lingkungan.hidden = perilaku.hidden = true;
  saveBtn.hidden = true;
  hideSuccess(form);
});
