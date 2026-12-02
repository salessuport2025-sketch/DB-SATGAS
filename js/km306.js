// Template KM 306 B: satu halaman A4 landscape per SPBU, judul "KM 306 B <nama SPBU>", logo Danantara kiri atas
// dan Pertamina Retail kanan atas, enam kategori dalam grid 3 x 2 dengan keterangan di bawah setiap foto.
// Fungsi murni (tanpa DOM) supaya bisa dites di Node. Halaman dibuka di jendela baru lalu dicetak sebagai PDF.
import { CATEGORIES, mainPhoto } from "./core.js";
import { LOGO_DATA } from "./km306-logos.js";

export function esc(v) {
  return String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

// Logo dari data URI. Kalau gagal dimuat, nama teksnya yang tampil.
function logo(src, name, cls) {
  return `<span class="logo ${cls}"><img src="${src}" alt="Logo ${esc(name)}" onerror="this.style.display='none';this.nextElementSibling.style.display='block'"><b class="fb" style="display:none">${esc(name)}</b></span>`;
}

function cell([key, label], p) {
  const url = mainPhoto(p, key);
  const shot = url
    ? `<img src="${esc(url)}" alt="${esc(label)}">`
    : `<div class="none">Belum ada dokumentasi</div>`;
  return `<div class="cell"><div class="shot">${shot}</div><div class="cap">${esc(label)}</div></div>`;
}

function page(p, printedAt) {
  // Judul halaman = nama SPBU, seperti judul slide di template.
  return `<section class="page">
  <header class="head">
    ${logo(LOGO_DATA.danantara, "Danantara", "left")}
    <h1 class="title">KM 306 B ${esc(p.titik)}</h1>
    ${logo(LOGO_DATA.pertamina, "Pertamina Retail", "right")}
  </header>
  <div class="grid">${CATEGORIES.map((c) => cell(c, p)).join("")}</div>
  <footer class="foot">${esc(p.modular || "")}${p.mor ? " · " + esc(p.mor) : ""} · Dicetak ${esc(printedAt)}</footer>
</section>`;
}

// Satu dokumen HTML berisi satu halaman per SPBU, urut sesuai daftar yang diberikan.
export function buildKm306Html(points, { printedAt = "", title = "KM 306 B - Dokumentasi SPBU" } = {}) {
  const pages = points.map((p) => page(p, printedAt)).join("\n");
  return `<!doctype html>
<html lang="id">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<style>
  @page { size: A4 landscape; margin: 8mm; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: Arial, Helvetica, sans-serif; color: #111; background: #fff; }
  .page { width: 281mm; height: 194mm; margin: 0 auto; display: flex; flex-direction: column; page-break-after: always; }
  .page:last-child { page-break-after: auto; }
  .head { display: grid; grid-template-columns: 1fr 2fr 1fr; align-items: center; height: 18mm; }
  .logo { display: flex; align-items: center; height: 14mm; }
  .logo.right { justify-content: flex-end; }
  .logo img { max-height: 14mm; max-width: 100%; }
  .logo .fb { font-size: 12pt; color: #0a4f9e; }
  .title { margin: 0; text-align: center; font-size: 20pt; font-weight: bold; }
  .grid { display: grid; grid-template-columns: 1fr 1fr 1fr; grid-template-rows: 1fr 1fr; gap: 0; flex: 1; border: 1px solid #222; }
  .cell { border: 1px solid #222; margin: -0.5px; display: flex; flex-direction: column; padding: 3mm; min-height: 0; }
  .shot { flex: 1; display: flex; align-items: center; justify-content: center; min-height: 0; overflow: hidden; }
  .shot img { max-width: 100%; max-height: 100%; object-fit: contain; display: block; }
  .none { font-size: 9pt; color: #777; font-style: italic; }
  .cap { text-align: center; font-size: 10pt; font-weight: bold; padding-top: 2mm; }
  .foot { font-size: 8pt; color: #555; text-align: right; padding-top: 1mm; }
</style>
</head>
<body>
${pages || '<section class="page"><p>Tidak ada SPBU yang dipilih.</p></section>'}
</body>
</html>`;
}
