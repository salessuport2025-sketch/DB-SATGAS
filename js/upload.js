// Popup "Tambah dokumentasi" di dashboard. Alurnya:
// 1. Daftar 6 kategori. Baris yang sudah disimpan tampil hijau "Gambar tersimpan".
// 2. Klik satu kategori: sub-popup dengan contoh pengambilan gambar, tombol tambah foto (maks 5, crop 16:9 dan perbaikan otomatis),
//    lalu Simpan atau Batal. Simpan kembali ke daftar. Klik foto di daftar membuka editor (putar, balik, zoom, geser).
//    Tiap foto punya tanggal upload sendiri (default hari ini). Foto terbaru ditandai "Terbaru".
// 3. Tombol Kirim di bawah daftar mengirim semua kategori yang tersimpan sekaligus (satu submit).
import { CATEGORIES } from "./core.js";
import { NO_EDIT, OUT_W, loadImage, placeRect, renderPhoto, toJpeg } from "./photo-auto.js";
import { MAX_PHOTOS, countPhotos, payloadPhotos } from "../form/js/photos.js";

const $ = (id) => document.getElementById(id);
let st = null; // { loc, saved, view, cat, draft, edit, busy, msg, msgErr, submitted, onChange, lastFocus }
// Satu foto: { file (berkas asli), t (pengeditan), date (YYYY-MM-DD), url (JPEG hasil, dikirim) }.

export function isUploadOpen() {
  return !$("upload").hidden;
}

// loc = { modular, titik } dari kartu SPBU. Lokasi selalu terkunci ke titik itu.
export function openUpload(loc, handlers = {}) {
  st = {
    loc, saved: {}, view: "list", cat: null, draft: [], edit: null, busy: false,
    msg: "", msgErr: false, submitted: false,
    onChange: handlers.onChange ?? null, lastFocus: document.activeElement,
  };
  $("upload-sub").textContent = `${loc.modular} · ${loc.titik}`;
  $("upload").hidden = false;
  document.body.classList.add("modal-open");
  render();
  $("upload-close").focus();
}

export function closeUpload() {
  if (!isUploadOpen() || !st) return;
  const session = st;
  st = null;
  $("upload").hidden = true;
  $("upload-body").replaceChildren();
  document.body.classList.remove("modal-open");
  if (session.lastFocus && typeof session.lastFocus.focus === "function") session.lastFocus.focus();
  if (session.submitted && session.onChange) session.onChange(); // kartu SPBU menampilkan data terbaru
}

$("upload-close").addEventListener("click", closeUpload);

// ---------- Tampilan ----------
function el(tag, props = {}, ...kids) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k.includes("-")) node.setAttribute(k, v);
    else node[k] = v;
  }
  node.append(...kids);
  return node;
}

const labelOf = (key) => CATEGORIES.find(([k]) => k === key)[1];
// Nama file contoh di assets/contoh/ (16:9), satu per kategori.
const EXAMPLE = { pra_ops: "pra_ops", modular: "modular", tenda: "tenda", istirahat: "istirahat", branding: "branding", equipment: "equipment" };
const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

function render() {
  if (!st) return;
  const title = st.view === "edit" ? "Edit foto" : st.view === "cat" ? labelOf(st.cat) : st.view === "done" ? "Terima kasih" : "Tambah dokumentasi";
  $("upload-title").textContent = title;
  const body = st.view === "edit" ? editView() : st.view === "cat" ? catView() : st.view === "done" ? doneView() : listView();
  $("upload-body").replaceChildren(body);
}

function msgEl() {
  return el("p", { className: `up-msg${st.msg ? (st.msgErr ? " err" : " ok") : ""}`, role: "status", textContent: st.msg });
}

function listView() {
  const rows = CATEGORIES.map(([key, label]) => {
    const n = (st.saved[key] || []).length;
    const row = el("button", { type: "button", className: `up-row${n ? " is-saved" : ""}` },
      el("span", { className: "up-row-label", textContent: label }),
      n
        ? el("span", { className: "up-status ok", textContent: `Gambar tersimpan · ${n} foto` })
        : el("span", { className: "up-status", textContent: "Kosong" }));
    row.addEventListener("click", () => openCat(key));
    return row;
  });
  const total = countPhotos(st.saved);
  const send = el("button", {
    type: "button",
    className: "up-send",
    disabled: !total || st.busy,
    textContent: st.busy ? "Mengirim…" : total ? `Kirim ${total} foto` : "Kirim",
  });
  send.addEventListener("click", sendAll);
  return el("div", { className: "up-view" },
    el("div", { className: "up-list" }, ...rows),
    msgEl(),
    el("div", { className: "up-foot" }, send));
}

function catView() {
  const room = MAX_PHOTOS - st.draft.length;
  const full = room <= 0 || st.busy;
  const addCamera = el("label", { className: `up-add${full ? " disabled" : ""}` }, "📷 Kamera");
  for (const [label, multiple, capture] of [[addCamera, false, true]]) {
    const input = el("input", { type: "file", accept: "image/*", className: "sr", disabled: full, multiple });
    if (capture) input.setAttribute("capture", "environment");
    input.addEventListener("change", () => {
      const files = Array.from(input.files || []);
      input.value = "";
      addFiles(files);
    });
    label.append(input);
    // Sebelum kamera dibuka, tampil isyarat singkat: miringkan HP (sekitar 2 detik).
    label.addEventListener("click", (e) => {
      if (e.target === input || full) return;
      e.preventDefault();
      rotateHint(() => input.click());
    });
  }

  const thumbs = st.draft.map((photo, i) => {
    const open = el("button", { type: "button", className: "up-thumb", "aria-label": `Edit foto ${i + 1}` },
      el("img", { src: photo.url, alt: `Foto ${i + 1}` }));
    open.addEventListener("click", () => openEdit(i));
    const del = el("button", { type: "button", className: "thumb-x", textContent: "×" });
    del.setAttribute("aria-label", `Hapus foto ${i + 1}`);
    del.addEventListener("click", () => { st.draft.splice(i, 1); render(); });
    const latest = i === st.draft.length - 1;
    return el("div", { className: `up-photo${latest ? " is-latest" : ""}` },
      open, del, latest ? el("span", { className: "up-badge", textContent: "Terbaru" }) : "");
  });

  const back = el("button", { type: "button", className: "up-back", textContent: "‹ Kembali" });
  back.addEventListener("click", cancelCat);
  const save = el("button", { type: "button", className: "up-save", textContent: "Simpan", disabled: st.busy });
  save.addEventListener("click", saveCat);
  const cancel = el("button", { type: "button", className: "up-cancel", textContent: "Batal" });
  cancel.addEventListener("click", cancelCat);

  return el("div", { className: "up-view" },
    back,
    el("div", { className: "up-example" },
      el("p", { className: "up-example-title", textContent: "Contoh Pengambilan Gambar" }),
      el("img", { className: "up-example-img", src: `/assets/contoh/${EXAMPLE[st.cat]}.jpg`, alt: `Contoh pengambilan gambar ${labelOf(st.cat)}`, loading: "lazy" }),
      el("p", { className: "up-hint", textContent: "Ambil foto dalam posisi landscape (HP dimiringkan). Tidak perlu timestamp, cukup foto yang bagus dan jelas." })),
    el("div", { className: "up-add-row up-add-single" }, addCamera),
    el("p", { className: "up-hint", textContent: "Foto dipotong 16:9 dan dirapikan otomatis. Klik foto untuk putar, balik, atau atur crop." }),
    el("p", { className: "up-count", textContent: `${st.draft.length} dari ${MAX_PHOTOS} foto` }),
    thumbs.length
      ? el("div", { className: "up-thumbs" }, ...thumbs)
      : el("p", { className: "up-empty", textContent: "Belum ada foto di kategori ini." }),
    msgEl(),
    el("div", { className: "up-foot up-foot-2" }, cancel, save));
}

// Editor satu foto. Pratinjau dan geser diperbarui di tempat (tanpa render ulang), supaya seret slider tidak terputus.
function editView() {
  const e = st.edit;
  const host = el("div", { className: "up-preview" });
  const update = () => host.replaceChildren(renderPhoto(e.img, e.t, { w: 640, h: 360, enhance: false }));
  const tool = (text, label, fn) => {
    const b = el("button", { type: "button", className: "up-tool", textContent: text, "aria-label": label });
    b.addEventListener("click", () => { fn(); update(); });
    return b;
  };
  // Geser foto dengan seret (mouse, sentuh, pena). Jarak layar dikonversi ke piksel keluaran, lalu ke rentang -1..1.
  let drag = null;
  host.addEventListener("pointerdown", (ev) => { drag = { x: ev.clientX, y: ev.clientY }; host.setPointerCapture(ev.pointerId); });
  host.addEventListener("pointermove", (ev) => {
    if (!drag) return;
    const k = OUT_W / host.getBoundingClientRect().width;
    const { ox, oy } = placeRect(e.img.naturalWidth, e.img.naturalHeight, e.t);
    if (ox) e.t.px = Math.min(1, Math.max(-1, e.t.px + ((ev.clientX - drag.x) * k) / ox));
    if (oy) e.t.py = Math.min(1, Math.max(-1, e.t.py + ((ev.clientY - drag.y) * k) / oy));
    drag = { x: ev.clientX, y: ev.clientY };
    update();
  });
  const endDrag = () => { drag = null; };
  host.addEventListener("pointerup", endDrag);
  host.addEventListener("pointercancel", endDrag);
  // Zoom 1x sampai 3x, ditampilkan sebagai persen (100%-300%).
  const pct = (z) => `${Math.round(z * 100)}%`;
  const zoomValue = el("span", { textContent: pct(e.t.zoom) });
  const zoomInput = el("input", { type: "range", min: 1, max: 3, step: 0.01, value: e.t.zoom });
  zoomInput.addEventListener("input", () => { e.t.zoom = Number(zoomInput.value); zoomValue.textContent = pct(e.t.zoom); update(); });
  const zoom = el("label", { className: "up-ctl" }, el("span", { className: "up-ctl-row" }, el("span", { textContent: "Zoom crop" }), zoomValue), zoomInput);
  const reset = el("button", { type: "button", className: "up-back", textContent: "Reset" });
  reset.addEventListener("click", () => { e.t = { ...NO_EDIT }; render(); });
  const back = el("button", { type: "button", className: "up-back", textContent: "‹ Kembali" });
  back.addEventListener("click", cancelEdit);
  const cancel = el("button", { type: "button", className: "up-cancel", textContent: "Batal" });
  cancel.addEventListener("click", cancelEdit);
  const save = el("button", { type: "button", className: "up-save", textContent: "Simpan" });
  save.addEventListener("click", saveEdit);

  update();
  return el("div", { className: "up-view" },
    back,
    host,
    el("div", { className: "up-tools" },
      tool("⟲ Kiri", "Putar ke kiri", () => { e.t.rot = (e.t.rot + 270) % 360; }),
      tool("⟳ Kanan", "Putar ke kanan", () => { e.t.rot = (e.t.rot + 90) % 360; }),
      tool("⇆ Balik H", "Balik horizontal", () => { e.t.flipH = !e.t.flipH; }),
      tool("⇅ Balik V", "Balik vertikal", () => { e.t.flipV = !e.t.flipV; })),
    zoom,
    el("p", { className: "up-hint", textContent: "Crop tetap 16:9. Seret foto di pratinjau untuk menggeser." }),
    msgEl(),
    el("div", { className: "up-foot up-foot-2" }, cancel, save),
    reset);
}

function doneView() {
  const again = el("button", { type: "button", className: "up-cancel", textContent: "Kirim lagi" });
  again.addEventListener("click", () => { st.view = "list"; st.msg = ""; st.msgErr = false; render(); });
  const exit = el("button", { type: "button", className: "up-save", textContent: "Keluar" });
  exit.addEventListener("click", closeUpload);
  return el("div", { className: "up-done" },
    el("p", { className: "up-done-title", textContent: "Foto sudah terkirim." }),
    el("p", { className: "muted", textContent: "Terima kasih sudah mengirim dokumentasi." }),
    el("div", { className: "up-foot up-foot-2" }, again, exit));
}

function setMsg(text, isErr = false) {
  st.msg = text;
  st.msgErr = isErr;
}

// ---------- Aksi ----------
function openCat(key) {
  st.cat = key;
  st.draft = (st.saved[key] || []).map((p) => ({ ...p })); // salinan: Batal tidak mengubah isi yang sudah disimpan
  st.view = "cat";
  setMsg("");
  render();
}

function cancelCat() {
  st.view = "list";
  st.draft = [];
  setMsg("");
  render();
}

function saveCat() {
  if (st.draft.length) st.saved[st.cat] = st.draft.slice();
  else delete st.saved[st.cat];
  st.view = "list";
  st.draft = [];
  setMsg("");
  render();
}

// Buka editor untuk satu foto. Dimuat dari berkas asli, jadi putar dan crop tidak menumpuk di atas hasil sebelumnya.
async function openEdit(i) {
  const session = st;
  if (session.busy) return;
  session.busy = true;
  setMsg("");
  try {
    const img = await loadImage(session.draft[i].file);
    if (st !== session) return;
    session.edit = { i, img, t: { ...session.draft[i].t } };
    session.view = "edit";
  } catch {
    if (st !== session) return;
    setMsg("Foto tidak bisa dibuka. Coba foto lain.", true);
  } finally {
    if (st === session) session.busy = false;
    render();
  }
}

function cancelEdit() {
  st.edit = null;
  st.view = "cat";
  setMsg("");
  render();
}

function saveEdit() {
  const { i, img, t } = st.edit;
  const photo = st.draft[i];
  photo.t = { ...t };
  photo.url = toJpeg(renderPhoto(img, t));
  cancelEdit();
}

// Foto dipilih: tiap berkas dipotong 16:9 dan dirapikan, lalu masuk ke daftar sementara kategori dengan tanggal hari ini.
async function addFiles(files) {
  if (!st || st.busy || !files.length) return;
  const session = st;
  const room = MAX_PHOTOS - session.draft.length;
  if (room <= 0) return setMsg(`Maksimal ${MAX_PHOTOS} foto per kategori.`, true);
  if (files.length > room) setMsg(`Hanya ${room} foto yang ditambahkan (maksimal ${MAX_PHOTOS}).`, true);
  else setMsg("");
  session.busy = true;
  render();
  for (const file of files.slice(0, room)) {
    try {
      const img = await loadImage(file);
      if (st !== session) return; // popup sudah ditutup saat memuat
      if (session.draft.length < MAX_PHOTOS) {
        session.draft.push({ file, t: { ...NO_EDIT }, date: todayIso(), url: toJpeg(renderPhoto(img, NO_EDIT)) });
      }
    } catch (err) {
      if (st !== session) return;
      setMsg("Foto tidak bisa dibuka. Coba foto lain.", true);
    }
    render();
  }
  session.busy = false;
  render();
}

// Kirim semua kategori yang sudah disimpan dalam satu permintaan. dates urut sama dengan photos per kategori.
async function sendAll() {
  if (!st || st.busy) return;
  const total = countPhotos(st.saved);
  if (!total) return;
  const session = st;
  session.busy = true;
  setMsg("");
  render();
  try {
    const keys = CATEGORIES.map(([key]) => key);
    const urls = Object.fromEntries(Object.entries(session.saved).map(([k, list]) => [k, list.map((p) => p.url)]));
    const photos = payloadPhotos(urls, keys);
    // Tanggal diambil dari waktu submit, bukan dari kalender per foto.
    const today = todayIso();
    const dates = Object.fromEntries(keys.filter((k) => photos[k]).map((k) => [k, session.saved[k].map(() => today)]));
    const res = await fetch("/api/submit", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ modular: session.loc.modular, titik: session.loc.titik, uploader: uploaderId(), photos, dates }),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    if (st !== session) return;
    session.submitted = true;
    session.saved = {};
    session.view = "done";
  } catch (err) {
    if (st !== session) return;
    setMsg(`Gagal mengirim, coba lagi (${err.message}).`, true);
  } finally {
    if (st === session) {
      session.busy = false;
      render();
    }
  }
}

// ID pengunggah dipakai bersama form /form/ (kunci localStorage yang sama), supaya "Foto saya" tetap sama.
function uploaderId() {
  try {
    let id = localStorage.getItem("satgas_uploader");
    if (!id) {
      id = crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2);
      localStorage.setItem("satgas_uploader", id);
    }
    return id;
  } catch {
    return "anon-" + Math.random().toString(36).slice(2); // localStorage diblokir: ID baru tiap buka
  }
}

function rotateHint(done) {
  const hint = el("div", { className: "rotate-hint" }, el("div", { className: "rh-phone" }), el("p", { textContent: "Miringkan HP" }));
  document.body.append(hint);
  setTimeout(() => { hint.remove(); done(); }, 2000);
}
