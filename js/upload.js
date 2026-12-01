// Popup "Tambah foto": memuat /form/ (mode embed) di dalam iframe.
// Kode form cukup satu: halaman /form tetap dipakai langsung, dan dashboard memakainya lewat iframe.
import { uploadUrl } from "./core.js";

const $ = (id) => document.getElementById(id);
let onChange = null;
let submitted = false;
let lastFocus = null;

export function isUploadOpen() {
  return !$("upload").hidden;
}

// loc = { modular, titik } untuk mengunci lokasi, atau null untuk memilih lokasi di dalam form.
export function openUpload(loc, handlers = {}) {
  onChange = handlers.onChange ?? null;
  submitted = false;
  lastFocus = document.activeElement;
  $("upload-sub").textContent = loc ? `${loc.modular} · ${loc.titik}` : "Pilih lokasi di dalam form";
  $("upload-frame").src = uploadUrl(loc);
  $("upload").hidden = false;
  document.body.classList.add("modal-open");
  $("upload-close").focus();
}

export function closeUpload() {
  if (!isUploadOpen()) return;
  $("upload").hidden = true;
  $("upload-frame").src = "about:blank"; // kosongkan form setiap kali dibuka
  document.body.classList.remove("modal-open");
  if (lastFocus && typeof lastFocus.focus === "function") lastFocus.focus();
  const refresh = submitted && onChange;
  submitted = false;
  if (refresh) onChange();
}

// Pesan dari form di dalam iframe. Hanya terima dari origin yang sama dan dari iframe ini.
window.addEventListener("message", (e) => {
  const frame = $("upload-frame");
  if (e.origin !== location.origin || e.source !== frame.contentWindow) return;
  if (!e.data || e.data.type !== "satgas-form") return;
  if (e.data.action === "submitted") submitted = true;
  if (e.data.action === "close") closeUpload();
});

$("upload-close").addEventListener("click", closeUpload);
