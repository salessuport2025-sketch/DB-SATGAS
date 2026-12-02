// Template KM 306 B: satu halaman A4 per SPBU, enam kategori dalam kotak, logo Danantara dan Pertamina Retail.
// Fungsi murni (tanpa DOM) supaya bisa dites di Node. Halaman dibuka di jendela baru lalu dicetak sebagai PDF.
import { CATEGORIES, mainPhoto } from "./core.js";

export const LOGO_FILES = { danantara: "assets/logo-danantara.png", pertamina: "assets/logo-pertamina-retail.png" };

export function esc(v) {
  return String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

// base: alamat absolut situs (halaman cetak dibuka sebagai about:blank, jadi path relatif tidak bisa dipakai).
function logo(file, name, cls, base) {
  // Kalau file logo belum ada, nama teksnya yang tampil.
  return `<span class="logo ${cls}"><img src="${esc(base + file)}" alt="Logo ${esc(name)}" onerror="this.style.display='none';this.nextElementSibling.style.display='block'"><b class="fb" style="display:none">${esc(name)}</b></span>`;
}

function cell([key, label], p) {
  const url = mainPhoto(p, key);
  const body = url
    ? `<img src="${esc(url)}" alt="${esc(label)}">`
    : `<div class="none">Belum ada dokumentasi</div>`;
  return `<div class="cell"><div class="cap">${esc(label)}</div><div class="shot">${body}</div></div>`;
}

function page(p, printedAt, base) {
  // Judul halaman = nama SPBU, seperti judul slide di template.
  const info = [
    ["Titik", p.titik],
    ["Lokasi Modular", p.modular],
    ["MOR", p.mor],
  ].map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v || "-")}</td></tr>`).join("");
  return `<section class="page">
  <header class="head">
    ${logo(LOGO_FILES.danantara, "Danantara", "left", base)}
    <div class="title"><h1>KM 306 B ${esc(p.titik)}</h1><p>${esc(p.modular || "")} · Dokumentasi SPBU Satgas</p></div>
    ${logo(LOGO_FILES.pertamina, "Pertamina Retail", "right", base)}
  </header>
  <table class="info">${info}</table>
  <div class="grid">${CATEGORIES.map((c) => cell(c, p)).join("")}</div>
  <footer class="foot">Dicetak ${esc(printedAt)}</footer>
</section>`;
}

// Satu dokumen HTML berisi satu halaman per SPBU, urut sesuai daftar yang diberikan.
export function buildKm306Html(points, { printedAt = "", base = "", title = "KM 306 B - Dokumentasi SPBU" } = {}) {
  const pages = points.map((p) => page(p, printedAt, base)).join("\n");
  return `<!doctype html>
<html lang="id">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<style>
  @page { size: A4; margin: 10mm; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: Arial, Helvetica, sans-serif; color: #111; background: #fff; }
  .page { width: 190mm; min-height: 277mm; margin: 0 auto; display: flex; flex-direction: column; gap: 6mm; page-break-after: always; }
  .page:last-child { page-break-after: auto; }
  .head { display: grid; grid-template-columns: 1fr 2fr 1fr; align-items: center; border-bottom: 2px solid #0a4f9e; padding-bottom: 4mm; }
  .logo { display: flex; align-items: center; min-height: 14mm; }
  .logo.right { justify-content: flex-end; }
  .logo img { max-height: 14mm; max-width: 100%; }
  .logo .fb { font-size: 12pt; color: #0a4f9e; }
  .title { text-align: center; }
  .title h1 { margin: 0; font-size: 18pt; color: #0a4f9e; }
  .title p { margin: 1mm 0 0; font-size: 10pt; color: #333; }
  .info { border-collapse: collapse; width: 100%; font-size: 10pt; }
  .info th, .info td { border: 1px solid #999; padding: 2mm 3mm; text-align: left; }
  .info th { width: 35mm; background: #eef3fa; }
  .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 4mm; flex: 1; }
  .cell { border: 1px solid #999; padding: 2.5mm; display: flex; flex-direction: column; min-height: 62mm; }
  .cap { font-size: 9pt; font-weight: bold; margin-bottom: 2mm; }
  .shot { flex: 1; display: flex; align-items: center; justify-content: center; background: #f4f4f4; overflow: hidden; }
  .shot img { width: 100%; height: 100%; object-fit: cover; display: block; }
  .none { font-size: 9pt; color: #777; font-style: italic; }
  .foot { font-size: 8pt; color: #555; text-align: right; }
</style>
</head>
<body>
${pages || '<section class="page"><p>Tidak ada SPBU yang dipilih.</p></section>'}
</body>
</html>`;
}
