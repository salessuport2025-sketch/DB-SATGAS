// Template Dokumentasi Satgas (16:9): satu halaman per SPBU, judul hanya nama SPBU, header logo kiri-kanan,
// enam kategori dalam grid 3 x 2 dengan keterangan di bawah foto, pita merah dan logo Call Center di bawah.
// Posisi dihitung dalam persen dari ukuran slide template supaya susunannya sama. Fungsi murni (tanpa DOM) supaya bisa dites di Node.
import { CATEGORIES, mainPhoto } from "./core.js";
import { LOGO_DATA } from "./km306-logos.js";

export function esc(v) {
  return String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

function cell([key, label], p) {
  const url = mainPhoto(p, key);
  const shot = url
    ? `<img src="${esc(url)}" alt="${esc(label)}">`
    : `<div class="none">Belum ada dokumentasi</div>`;
  return `<div class="cell"><div class="shot">${shot}</div><div class="cap">${esc(label)}</div></div>`;
}

function page(p) {
  // Judul halaman = nama SPBU, seperti judul slide di template.
  return `<section class="page">
  <img class="hl" src="${LOGO_DATA.headerLeft}" alt="Logo Danantara Indonesia">
  <img class="hr" src="${LOGO_DATA.headerRight}" alt="Logo Pertamina Retail">
  <h1 class="title">${esc(p.titik)}</h1>
  <div class="grid">${CATEGORIES.map((c) => cell(c, p)).join("")}</div>
  <img class="banner" src="${LOGO_DATA.bannerBottom}" alt="">
  <div class="web">www.pertaminaretail.com</div>
  <img class="cc" src="${LOGO_DATA.callCenter}" alt="Logo Pertamina Call Center 135">
</section>`;
}

// Satu dokumen HTML berisi satu halaman per SPBU, urut sesuai daftar yang diberikan.
export function buildKm306Html(points, { title = "Dokumentasi SPBU" } = {}) {
  const pages = points.map((p) => page(p)).join("\n");
  return `<!doctype html>
<html lang="id">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<style>
  @page { size: 297mm 167.06mm; margin: 0; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: Arial, Helvetica, sans-serif; color: #111; background: #fff; }
  .page { position: relative; width: 297mm; height: 167.06mm; overflow: hidden; page-break-after: always; }
  .page:last-child { page-break-after: auto; }
  .page img { position: absolute; display: block; }
  .hl { left: 0; top: 0; width: 22.07%; }
  .hr { left: 77.04%; top: -0.8%; width: 22.95%; }
  .title { position: absolute; left: 0; right: 0; top: 2.7%; margin: 0; text-align: center; font-size: 20pt; font-weight: bold; }
  .grid { position: absolute; left: 1.29%; top: 15.3%; width: 97.28%; height: 75.6%; display: grid; grid-template-columns: 1fr 1fr 1fr; grid-template-rows: 1fr 1fr; column-gap: 3mm; row-gap: 1mm; }
  .cell { display: flex; flex-direction: column; min-height: 0; }
  .shot { flex: 1; display: flex; align-items: center; justify-content: center; min-height: 0; overflow: hidden; }
  .shot img { position: static; max-width: 100%; max-height: 100%; object-fit: contain; }
  .none { font-size: 9pt; color: #777; font-style: italic; }
  .cap { text-align: center; font-size: 10pt; font-weight: bold; padding-top: 1.5mm; }
  .banner { left: 0; top: 91.8%; width: 20.8%; }
  .web { position: absolute; left: 1.25%; top: 93.9%; color: #fff; font-size: 9pt; font-weight: bold; }
  .cc { left: 96%; top: 92.9%; width: 3.96%; }
</style>
</head>
<body>
${pages || '<section class="page"><p>Tidak ada SPBU yang dipilih.</p></section>'}
</body>
</html>`;
}
