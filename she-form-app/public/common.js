// Komponen bersama untuk form ATRISK, NEARMISS, dan CKA

export const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);

// Item yang punya field `grup` ditampilkan dalam <optgroup> sesuai urutan dari server
export function fillSelect(select, items, placeholder, toOption) {
  select.innerHTML = "";
  select.append(new Option(placeholder, ""));
  let group = null;
  for (const it of items) {
    const [label, value] = toOption(it);
    if (it.grup && it.grup !== group?.label) {
      group = document.createElement("optgroup");
      group.label = it.grup;
      select.append(group);
    }
    (it.grup ? group : select).append(new Option(label, value));
  }
  select.disabled = items.length === 0;
}

const personOption = (p) => [`${p.nama} (${p.npk})${p.jabatan ? " – " + p.jabatan : ""}`, p.npk];

const COMMON_HTML = `
  <label class="field"><span>Site</span>
    <select name="site"><option value="">Pilih site…</option><option value="BIM">BIM</option><option value="PPS">PPS</option></select>
  </label>
  <label class="field"><span>Tanggal</span><input type="date" name="tanggal">
    <small class="muted">Boleh tanggal sebelumnya, tidak bisa tanggal ke depan</small></label>
  <label class="field"><span>Departemen</span><select name="departemen" disabled><option value="">Pilih site dulu</option></select></label>
  <label class="field"><span>Afd / Bagian</span><select name="afd_bagian" disabled><option value="">Pilih departemen dulu</option></select></label>
  <label class="field"><span>Nama Mandor</span><select name="mandor_npk" disabled><option value="">Pilih afd/bagian dulu</option></select></label>
  <div class="atasan" id="atasanBox">
    <p class="atasan-note" id="atasanNote" hidden></p>
    <label class="field" id="spvField" hidden><span>Nama Supervisor</span><input type="text" id="spvNama" readonly class="locked"></label>
    <label class="field"><span>Nama Asisten</span><select name="asisten_npk" disabled><option value="">Pilih mandor dulu</option></select></label>
    <label class="field"><span>Nama Askep</span><select name="askep_npk" disabled><option value="">Pilih mandor dulu</option></select></label>
  </div>`;

export const COMMON_FIELDS = {
  site: "Site", tanggal: "Tanggal", departemen: "Departemen", afd_bagian: "Afd/Bagian",
  mandor_npk: "Nama Mandor", asisten_npk: "Nama Asisten", askep_npk: "Nama Askep",
};

// Mengisi field umum ke dalam #commonFields.
// Urutan: Site > Tanggal > Departemen > Afd/Bagian > Mandor; Supervisor, Asisten, Askep terisi otomatis
// dari sheet struktur (DB Askep to Mandor). Mandor di luar struktur -> Asisten & Askep dipilih manual.
export function setupCommon(form, { onMaster } = {}) {
  document.getElementById("commonFields").innerHTML = COMMON_HTML;
  const f = form.elements;
  const note = document.getElementById("atasanNote");
  const spvField = document.getElementById("spvField");
  const spvNama = document.getElementById("spvNama");

  // Tanggal boleh mundur, tapi tidak boleh melewati hari ini. Batas diperbarui kalau halaman dibiarkan terbuka lewat tengah malam.
  const updateMax = () => {
    f.tanggal.max = today();
  };
  updateMax();
  f.tanggal.value = today();
  document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && updateMax());
  // Sebagian HP tetap mengizinkan mengetik tanggal di atas batas max
  f.tanggal.addEventListener("change", () => {
    updateMax();
    if (f.tanggal.value > f.tanggal.max) f.tanggal.value = f.tanggal.max;
  });
  const state = { master: null };

  const resetAtasan = (placeholder = "Pilih mandor dulu") => {
    fillSelect(f.asisten_npk, [], placeholder, () => []);
    fillSelect(f.askep_npk, [], placeholder, () => []);
    spvField.hidden = true;
    spvNama.value = "";
    note.hidden = true;
  };

  // Baris struktur untuk mandor/supervisor terpilih (utamakan yang Afd/Bagian-nya sama)
  const findStruktur = (npk) => {
    const rows = state.master?.struktur ?? [];
    const afd = f.afd_bagian.value;
    const pick = (col) => rows.find((r) => r[col] === npk && r.afd_bagian === afd) ?? rows.find((r) => r[col] === npk);
    const asMandor = pick("mandor_npk");
    if (asMandor) return { row: asMandor, asMandor: true };
    const asSpv = pick("spv_npk");
    return asSpv ? { row: asSpv, asMandor: false } : null;
  };

  const fillMandor = () => {
    const m = state.master;
    const afd = f.afd_bagian.value;
    resetAtasan();
    if (!m || !afd) return fillSelect(f.mandor_npk, [], "Pilih afd/bagian dulu", () => []);
    const rows = m.struktur.filter((r) => r.afd_bagian === afd);
    const items = [];
    const seen = new Set();
    for (const r of rows) {
      if (seen.has(r.mandor_npk)) continue;
      seen.add(r.mandor_npk);
      items.push({ npk: r.mandor_npk, nama: r.mandor_nama, jabatan: r.mandor_jabatan, grup: "Mandor" });
    }
    for (const r of rows) {
      if (!r.spv_npk || seen.has(r.spv_npk)) continue;
      seen.add(r.spv_npk);
      items.push({ npk: r.spv_npk, nama: r.spv_nama, jabatan: r.spv_jabatan, grup: "Supervisor" });
    }
    // Afd/Bagian yang belum punya struktur (mis. Staff ADM): tampilkan semua mandor site dari struktur.
    // Orang di luar struktur (Bidan, Perawat, Guru, dll.) tidak ditampilkan.
    if (!rows.length) {
      for (const r of m.struktur) {
        if (seen.has(r.mandor_npk)) continue;
        seen.add(r.mandor_npk);
        items.push({ npk: r.mandor_npk, nama: r.mandor_nama, jabatan: r.mandor_jabatan, grup: "Semua mandor site" });
      }
    }
    fillSelect(f.mandor_npk, items, items.length ? "Pilih mandor…" : "Belum ada mandor untuk bagian ini", personOption);
  };

  f.mandor_npk.addEventListener("change", () => {
    const m = state.master;
    const npk = f.mandor_npk.value;
    if (!m || !npk) return resetAtasan();
    const found = findStruktur(npk);
    if (found) {
      const { row, asMandor } = found;
      const one = (sel, n, nama, jabatan) => {
        fillSelect(sel, [{ npk: n, nama, jabatan }], "", personOption);
        sel.value = n;
        sel.disabled = true;
      };
      one(f.asisten_npk, row.asisten_npk, row.asisten_nama, row.asisten_jabatan);
      one(f.askep_npk, row.askep_npk, row.askep_nama, row.askep_jabatan);
      spvField.hidden = !(asMandor && row.spv_nama);
      spvNama.value = asMandor && row.spv_nama ? `${row.spv_nama} (${row.spv_npk})` : "";
      note.textContent = "Terisi otomatis sesuai struktur";
      note.className = "atasan-note auto";
    } else {
      fillSelect(f.asisten_npk, m.asisten, "Pilih asisten…", personOption);
      fillSelect(f.askep_npk, m.askep, "Pilih askep…", personOption);
      spvField.hidden = true;
      spvNama.value = "";
      note.textContent = "Mandor ini belum ada di struktur, pilih Asisten & Askep secara manual";
      note.className = "atasan-note manual";
    }
    note.hidden = false;
    for (const s of [f.asisten_npk, f.askep_npk]) s.classList.remove("invalid");
  });

  f.site.addEventListener("change", async () => {
    const site = f.site.value;
    state.master = null;
    for (const s of [f.departemen, f.afd_bagian, f.mandor_npk]) {
      fillSelect(s, [], site ? "Memuat…" : "Pilih site dulu", () => []);
    }
    resetAtasan();
    onMaster?.(null);
    if (!site) return;

    const master = await fetch(`/api/master?site=${encodeURIComponent(site)}`).then((r) => r.json());
    if (f.site.value !== site) return; // site sudah diganti lagi
    state.master = master;
    const depts = [...new Set(master.bagian.map((b) => b.departemen))];
    fillSelect(f.departemen, depts, "Pilih departemen…", (d) => [d, d]);
    fillSelect(f.afd_bagian, [], "Pilih departemen dulu", () => []);
    fillSelect(f.mandor_npk, [], "Pilih afd/bagian dulu", () => []);
    onMaster?.(master);
  });

  f.departemen.addEventListener("change", () => {
    const items = state.master ? state.master.bagian.filter((b) => b.departemen === f.departemen.value) : [];
    fillSelect(f.afd_bagian, items, items.length ? "Pilih afd/bagian…" : "Pilih departemen dulu", (b) => [b.kode, b.kode]);
    fillMandor();
  });
  f.afd_bagian.addEventListener("change", fillMandor);

  return {
    get master() { return state.master; },
    values: () => {
      updateMax();
      if (f.tanggal.value > f.tanggal.max) f.tanggal.value = f.tanggal.max;
      return Object.fromEntries(Object.keys(COMMON_FIELDS).map((k) => [k, f[k].value]));
    },
  };
}

// ---- Foto / video ----
const ICON_CAMERA =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/></svg>';
const ICON_GALLERY =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="18" height="18" x="3" y="3" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/></svg>';

export async function compressImage(file, maxSide = 1600, quality = 0.8) {
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
  } catch {
    return file;
  }
}

// Kotak upload foto/video. box berisi <input type=file>, <img>/<video> preview, dan <span> petunjuk.
// Di bawah kotak ditambahkan dua tombol: Kamera (langsung rekam/foto) dan Galeri (pilih file yang sudah ada).
export function mediaInput(box, { video = false } = {}) {
  const input = box.querySelector("input[type=file]");
  const preview = box.querySelector(video ? "video" : "img");
  const hint = box.querySelector("span");
  const defaultHint = hint.textContent;
  const state = { blob: null };

  // Tanpa atribut capture, HP menawarkan pilihan galeri/file (dan biasanya kamera juga)
  input.removeAttribute("capture");
  const camera = input.cloneNode();
  camera.setAttribute("capture", "environment");
  camera.hidden = true;

  const actions = document.createElement("div");
  actions.className = "media-actions";
  const button = (label, target) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "media-btn";
    b.innerHTML = label;
    b.addEventListener("click", () => target.click());
    return b;
  };
  actions.append(
    button(`${ICON_CAMERA} ${video ? "Rekam Video" : "Kamera"}`, camera),
    button(`${ICON_GALLERY} Galeri`, input),
    camera
  );
  box.after(actions);

  const onPick = async (picked) => {
    const file = picked.files[0];
    if (!file) return;
    state.blob = video ? file : await compressImage(file);
    preview.src = URL.createObjectURL(state.blob);
    preview.hidden = false;
    const mb = (state.blob.size / 1048576).toFixed(1);
    hint.textContent = video ? `${file.name} · ${mb} MB — ketuk untuk ganti` : "Ketuk untuk ganti foto";
    box.classList.remove("invalid");
  };
  input.addEventListener("change", () => onPick(input));
  camera.addEventListener("change", () => onPick(camera));

  return {
    get blob() { return state.blob; },
    reset() {
      state.blob = null;
      input.value = "";
      camera.value = "";
      preview.hidden = true;
      preview.removeAttribute("src");
      hint.textContent = defaultHint;
    },
  };
}

// Upload file ke R2 lewat /api/upload, dengan progres (0..1)
export function uploadFile(blob, kind, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `/api/upload?kind=${kind}`);
    xhr.setRequestHeader("content-type", blob.type || "application/octet-stream");
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress?.(e.loaded / e.total);
    xhr.onload = () => {
      let out = {};
      try { out = JSON.parse(xhr.responseText); } catch {}
      if (xhr.status >= 200 && xhr.status < 300) resolve(out.key);
      else reject(new Error(out.error || `Upload gagal (${xhr.status})`));
    };
    xhr.onerror = () => reject(new Error("Koneksi terputus saat upload"));
    xhr.send(blob);
  });
}

// ---- Pencarian dengan dropdown hasil (pekerja / SOP) ----
export function searchBox(root, { fetchItems, renderItem, onPick }) {
  const input = root.querySelector("input[type=search]");
  const list = root.querySelector(".results");
  let timer;
  let seq = 0;

  input.addEventListener("input", () => {
    clearTimeout(timer);
    const q = input.value.trim();
    if (q.length < 2) {
      list.hidden = true;
      return;
    }
    timer = setTimeout(async () => {
      const mySeq = ++seq;
      const rows = await fetchItems(q);
      if (mySeq !== seq) return; // hasil pencarian lama, abaikan
      list.innerHTML = "";
      if (!rows.length) list.innerHTML = "<li><small>Tidak ditemukan</small></li>";
      for (const r of rows) {
        const li = document.createElement("li");
        const [title, sub] = renderItem(r);
        li.innerHTML = "<strong></strong><br><small></small>";
        li.querySelector("strong").textContent = title;
        li.querySelector("small").textContent = sub;
        li.addEventListener("click", () => {
          onPick(r);
          input.value = "";
          list.hidden = true;
        });
        list.append(li);
      }
      list.hidden = false;
    }, 250);
  });
  document.addEventListener("click", (e) => {
    if (!root.contains(e.target)) list.hidden = true;
  });
  return input;
}

// Pilih banyak pekerja (chips). Kolom pencarian sekaligus dropdown: ketuk untuk melihat daftar,
// ketik nama/NPK untuk menyaring. Daftar dikunci ke karyawan asisten laporan (+ STAFF).
// getAsisten() -> objek asisten dari master (punya karyawan_afd) atau null kalau belum terisi.
// opts.max: batas jumlah pekerja (mis. 1 untuk Cek Kesehatan); setelah penuh kolom pencarian disembunyikan.
// opts.onChange(items): dipanggil setiap daftar pekerja terpilih berubah.
// staff: false = karyawan STAFF tidak ditampilkan (form RTW)
export function pekerjaPicker(root, getSite, getAsisten = () => null, { max = Infinity, onChange, staff = true } = {}) {
  const chips = root.querySelector(".chips");
  const input = root.querySelector("input[type=search]");
  const list = root.querySelector(".results");
  const wrap = root.querySelector(".search");
  wrap.classList.add("combo");
  input.placeholder = "Ketik atau pilih nama / NPK karyawan";
  let items = [];
  let cache = { site: null, rows: [], loading: null };
  let active = -1;
  const MAX_SHOWN = 150;

  const render = () => {
    chips.innerHTML = "";
    items.forEach((p, i) => {
      const chip = document.createElement("span");
      chip.className = "chip";
      chip.textContent = `${p.npk} - ${p.nama}`;
      const x = document.createElement("button");
      x.type = "button";
      x.textContent = "×";
      x.setAttribute("aria-label", `Hapus ${p.nama}`);
      x.addEventListener("click", () => {
        items.splice(i, 1);
        render();
      });
      chip.append(x);
      chips.append(chip);
    });
    wrap.hidden = items.length >= max;
    onChange?.(items);
  };

  const load = async () => {
    const site = getSite();
    if (!site) return [];
    if (cache.site !== site) {
      cache = { site, rows: [], loading: fetch(`/api/pekerja?site=${encodeURIComponent(site)}&all=1`).then((r) => r.json()) };
      cache.rows = await cache.loading;
    } else if (cache.loading) {
      await cache.loading;
    }
    return cache.rows;
  };

  const close = () => {
    list.hidden = true;
    active = -1;
  };

  const addHeader = (text) => {
    const li = document.createElement("li");
    li.className = "results-head";
    li.textContent = text;
    list.append(li);
  };

  const show = async () => {
    if (!getSite()) {
      list.innerHTML = "<li class='results-head'>Pilih site dulu</li>";
      list.hidden = false;
      return;
    }
    if (cache.site !== getSite()) {
      list.innerHTML = "<li class='results-head'>Memuat daftar karyawan…</li>";
      list.hidden = false;
    }
    const asisten = getAsisten();
    if (!asisten) {
      list.innerHTML = "<li class='results-head'>Pilih mandor dulu — daftar pekerja mengikuti asistennya</li>";
      list.hidden = false;
      return;
    }
    const rows = await load();
    const q = input.value.trim().toLowerCase();
    const allowed = allowedFor(asisten, staff);
    const chosen = new Set(items.map((p) => p.npk));
    const match = rows.filter(
      (r) => allowed(r) && !chosen.has(r.npk) && (!q || r.nama.toLowerCase().includes(q) || r.npk.includes(q))
    );
    const mine = match.filter((r) => r.afd !== "STAFF");
    const others = match.filter((r) => r.afd === "STAFF");

    list.innerHTML = "";
    active = -1;
    if (!match.length) {
      addHeader(q ? "Tidak ditemukan" : "Semua karyawan sudah dipilih");
    }
    let shown = 0;
    const addRows = (rs, header) => {
      if (!rs.length || shown >= MAX_SHOWN) return;
      if (header) addHeader(header);
      for (const r of rs) {
        if (shown >= MAX_SHOWN) break;
        const li = document.createElement("li");
        li.className = "option";
        li.innerHTML = "<strong></strong><br><small></small>";
        li.querySelector("strong").textContent = `${r.npk} - ${r.nama}`;
        li.querySelector("small").textContent = [r.afd, r.jabatan].filter(Boolean).join(" · ");
        // mousedown supaya terpilih sebelum input kehilangan fokus
        li.addEventListener("mousedown", (e) => {
          e.preventDefault();
          pick(r);
        });
        list.append(li);
        shown++;
      }
    };
    const afds = [].concat(asisten.karyawan_afd ?? []);
    addRows(mine, afds.length > 1 ? `Karyawan ${afds.join(" & ")}` : `Karyawan ${asisten.jabatan ?? ""}`.trim());
    addRows(others, "Staff");
    if (match.length > shown) addHeader(`… ${match.length - shown} lainnya, ketik nama untuk mencari`);
    list.hidden = false;
  };

  const pick = (r) => {
    items.push({ npk: r.npk, nama: r.nama, afd: r.afd, jabatan: r.jabatan });
    render();
    input.value = "";
    input.classList.remove("invalid");
    if (items.length >= max) close();
    else show(); // daftar tetap terbuka supaya bisa langsung pilih orang berikutnya
  };

  let timer;
  input.addEventListener("focus", show);
  input.addEventListener("click", () => list.hidden && show());
  input.addEventListener("input", () => {
    clearTimeout(timer);
    timer = setTimeout(show, 120);
  });
  input.addEventListener("blur", () => setTimeout(close, 150));
  input.addEventListener("keydown", (e) => {
    const opts = [...list.querySelectorAll("li.option")];
    if (e.key === "Escape") return close();
    if (!opts.length || list.hidden) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      active = (active + (e.key === "ArrowDown" ? 1 : -1) + opts.length) % opts.length;
      opts.forEach((o, i) => o.classList.toggle("active", i === active));
      opts[active].scrollIntoView({ block: "nearest" });
    } else if (e.key === "Enter") {
      e.preventDefault();
      opts[Math.max(active, 0)].dispatchEvent(new MouseEvent("mousedown"));
    }
  });

  return {
    get list() { return items; },
    input,
    reset() {
      items = [];
      render();
      close();
    },
    // Setelah asisten berganti: buang pekerja yang bukan karyawan asisten baru
    prune() {
      const asisten = getAsisten();
      const allowed = asisten ? allowedFor(asisten, staff) : () => false;
      const before = items.length;
      items = items.filter(allowed);
      if (items.length !== before) render();
      close();
    },
  };
}

// Karyawan yang boleh dipilih untuk asisten: afd karyawan asisten itu + STAFF (jabatan tak dikenal = semua)
// karyawan_afd: daftar afd yang dipegang asisten (bisa lebih dari satu, mis. OA & OC); null = tidak dibatasi
const allowedFor = (asisten, staff = true) => {
  const afds = asisten.karyawan_afd == null ? null : [].concat(asisten.karyawan_afd);
  return (r) => (r.afd === "STAFF" ? staff : !afds || afds.includes(r.afd));
};

// ---- Validasi & status ----
export function validator() {
  const problems = [];
  return {
    problems,
    need(el, label, ok = String(el.value || "").trim() !== "") {
      el.classList.toggle("invalid", !ok);
      if (!ok) problems.push(label);
    },
  };
}

export function showError(msg) {
  const box = document.getElementById("error");
  box.textContent = msg;
  box.hidden = !msg;
}

const fmtTanggal = (d) => new Date(d + "T00:00:00").toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" });

// Layar "Tersimpan": ringkasan laporan + status Uploaded (menunggu verifikasi SHE)
export function showSuccess(form, text, saved) {
  form.hidden = true;
  document.getElementById("successText").textContent = text;
  const box = document.getElementById("savedSummary");
  if (box && saved) {
    const person = (p) => (p?.nama ? `${p.nama} (${p.npk})` : "–");
    const rows = [
      ["No. Laporan", `#${saved.id}`],
      ["Tanggal", fmtTanggal(saved.tanggal)],
      ["Mandor", person(saved.mandor)],
      ["Supervisor", person(saved.supervisor)],
      ["Asisten", person(saved.asisten)],
      ["Askep", person(saved.askep)],
    ];
    box.innerHTML =
      '<div class="status-pill uploaded">✓ Uploaded <small>menunggu verifikasi SHE</small></div><dl class="summary"></dl>';
    const dl = box.querySelector("dl");
    for (const [k, v] of rows) {
      const dt = document.createElement("dt");
      const dd = document.createElement("dd");
      dt.textContent = k;
      dd.textContent = v;
      dl.append(dt, dd);
    }
    // Diingat supaya halaman Cek Status langsung menampilkan mandor ini
    try {
      localStorage.setItem("she_status_pilihan", JSON.stringify({ site: form.elements.site.value, asisten: saved.asisten.npk }));
    } catch {}
  }
  document.getElementById("success").hidden = false;
  window.scrollTo(0, 0);
}

export function hideSuccess(form) {
  document.getElementById("success").hidden = true;
  form.hidden = false;
  showError("");
  window.scrollTo(0, 0);
}

export async function postJson(url, data) {
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(data) });
  const out = await res.json();
  if (!res.ok) throw new Error(out.missing ? `${out.error}: ${out.missing.join(", ")}` : out.error);
  return out;
}
