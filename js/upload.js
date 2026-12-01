// Popup "Tambah dokumentasi" di dashboard. Alurnya:
// 1. Daftar 6 kategori. Baris yang sudah disimpan tampil hijau "Gambar tersimpan".
// 2. Klik satu kategori: sub-popup dengan contoh pengambilan gambar, tombol tambah foto (maks 5, crop 16:9 dan perbaikan otomatis),
//    lalu Simpan atau Batal. Simpan kembali ke daftar.
// 3. Tombol Kirim di bawah daftar mengirim semua kategori yang tersimpan sekaligus (satu submit).
import { CATEGORIES } from "./core.js";
import { autoPhoto } from "./photo-auto.js";
import { MAX_PHOTOS, countPhotos, payloadPhotos } from "../form/js/photos.js";

const $ = (id) => document.getElementById(id);
let st = null; // { loc, saved, view, cat, draft, busy, msg, msgErr, submitted, onChange, lastFocus }

export function isUploadOpen() {
  return !$("upload").hidden;
}

// loc = { modular, titik } dari kartu SPBU. Lokasi selalu terkunci ke titik itu.
export function openUpload(loc, handlers = {}) {
  st = {
    loc, saved: {}, view: "list", cat: null, draft: [], busy: false,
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

function render() {
  if (!st) return;
  const title = st.view === "cat" ? labelOf(st.cat) : st.view === "done" ? "Terima kasih" : "Tambah dokumentasi";
  $("upload-title").textContent = title;
  const body = st.view === "cat" ? catView() : st.view === "done" ? doneView() : listView();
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
  const addGallery = el("label", { className: `up-add${full ? " disabled" : ""}` }, "🖼 Galeri");
  for (const [label, multiple, capture] of [[addCamera, false, true], [addGallery, true, false]]) {
    const input = el("input", { type: "file", accept: "image/*", className: "sr", disabled: full, multiple });
    if (capture) input.setAttribute("capture", "environment");
    input.addEventListener("change", () => {
      const files = Array.from(input.files || []);
      input.value = "";
      addFiles(files);
    });
    label.append(input);
  }

  const thumbs = st.draft.map((url, i) => {
    const del = el("button", { type: "button", className: "thumb-x", textContent: "×" });
    del.setAttribute("aria-label", `Hapus foto ${i + 1}`);
    del.addEventListener("click", () => { st.draft.splice(i, 1); render(); });
    return el("div", { className: "up-thumb" }, el("img", { src: url, alt: `Foto ${i + 1}` }), del);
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
      el("img", { className: "up-example-img", src: `/assets/contoh/${EXAMPLE[st.cat]}.jpg`, alt: `Contoh pengambilan gambar ${labelOf(st.cat)}`, loading: "lazy" })),
    el("div", { className: "up-add-row" }, addCamera, addGallery),
    el("p", { className: "up-hint", textContent: "Foto dipotong 16:9 dan dirapikan otomatis." }),
    el("p", { className: "up-count", textContent: `${st.draft.length} dari ${MAX_PHOTOS} foto` }),
    thumbs.length
      ? el("div", { className: "up-thumbs" }, ...thumbs)
      : el("p", { className: "up-empty", textContent: "Belum ada foto di kategori ini." }),
    msgEl(),
    el("div", { className: "up-foot up-foot-2" }, cancel, save));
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
  st.draft = (st.saved[key] || []).slice(); // buka lagi kategori yang sudah disimpan: lanjut dari isinya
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

// Foto dipilih: dibuka satu per satu di editor crop (4:3, enhance), lalu masuk ke daftar sementara kategori.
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
      const url = await autoPhoto(file);
      if (st !== session) return; // popup sudah ditutup saat mengedit
      if (url && session.draft.length < MAX_PHOTOS) session.draft.push(url);
    } catch (err) {
      if (st !== session) return;
      setMsg("Foto tidak bisa dibuka. Coba foto lain.", true);
    }
    render();
  }
  session.busy = false;
  render();
}

// Kirim semua kategori yang sudah disimpan dalam satu permintaan.
async function sendAll() {
  if (!st || st.busy) return;
  const total = countPhotos(st.saved);
  if (!total) return;
  const session = st;
  session.busy = true;
  setMsg("");
  render();
  try {
    const photos = payloadPhotos(session.saved, CATEGORIES.map(([key]) => key));
    const res = await fetch("/api/submit", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ modular: session.loc.modular, titik: session.loc.titik, uploader: uploaderId(), photos }),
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
