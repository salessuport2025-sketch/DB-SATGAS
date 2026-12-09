// Export PDF yang langsung diunduh (landscape): cover, halaman ringkasan, lalu satu halaman per SPBU.
// Tata letak dan posisi (mm) sama dengan km306-ppt.js. Pustaka jsPDF dimuat di index.html.
import { CATEGORIES, mainPhoto, completeness, progressByCategory } from "./core.js";
import { LOGO_DATA } from "./km306-logos.js";
import { COVER_BG } from "./km306-cover-bg.js";
import { loadImage, fitBox } from "./km306-ppt.js";

// Ukuran halaman sama dengan template Dokumentasi Satgas (297 x 167.06 mm).
const W = 297, H = 167.06;
const RED = [192, 0, 0], INK = [17, 17, 17], GREY = [119, 119, 119], LIGHT = [235, 235, 235];
const shortLabel = (label) => label.replace(/\s*\(.*\)$/, "");

// Jumlah SPBU per tingkat kelengkapan, untuk halaman ringkasan.
export function summaryStats(points) {
  const levels = points.map((p) => completeness(p).level);
  const count = (lvl) => levels.filter((l) => l === lvl).length;
  return { total: points.length, full: count("full"), partial: count("partial"), none: count("none") };
}

const placeLogo = (doc, key, x, y, w) => {
  const src = LOGO_DATA[key];
  const { width, height } = doc.getImageProperties(src);
  doc.addImage(src, x, y, w, (w * height) / width);
};

function footer(doc) {
  placeLogo(doc, "bannerBottom", 0, 0.918 * H, 0.208 * W);
  doc.setFont("helvetica", "bold"); doc.setFontSize(9); doc.setTextColor(255, 255, 255);
  doc.text("www.pertaminaretail.com", 0.0125 * W, 0.939 * H + 3);
  placeLogo(doc, "callCenter", 0.96 * W, 0.929 * H, 0.0396 * W);
}

function header(doc, title) {
  placeLogo(doc, "headerLeft", 0, 0, 0.2207 * W);
  placeLogo(doc, "headerRight", 0.7704 * W, -0.008 * H, 0.2295 * W);
  doc.setFont("helvetica", "bold"); doc.setFontSize(20); doc.setTextColor(...INK);
  doc.text(title, W / 2, 0.027 * H + 7, { align: "center" });
}

// Judul laporan dibuat otomatis; subjudul memuat cakupan (nama SPBU atau "Semua SPBU"), jumlah, dan tanggal cetak.
const COVER_TITLE = ["LAPORAN DOKUMENTASI SATGAS", "NATARU 2026/2027"];

// Cover bergaya benchmark: latar malam, judul putih tebal, logo di pita putih atas, pita merah di bawah.
function cover(doc, { scope, count, date }) {
  doc.addImage(COVER_BG, 0, 0, W, H);
  doc.setFillColor(255, 255, 255); doc.rect(0, 0, W, 24, "F");
  placeLogo(doc, "headerLeft", 10, 5, 0.2207 * W);
  placeLogo(doc, "headerRight", W - 80, 5, 0.2 * W);
  doc.setFont("helvetica", "bold"); doc.setFontSize(38); doc.setTextColor(255, 255, 255);
  doc.text(COVER_TITLE[0], W / 2, 0.5 * H, { align: "center" });
  doc.text(COVER_TITLE[1], W / 2, 0.5 * H + 16, { align: "center" });
  doc.setFont("helvetica", "normal"); doc.setFontSize(16);
  doc.text(scope, W / 2, 0.5 * H + 32, { align: "center" });
  doc.setFontSize(12);
  doc.text(`${count} SPBU  ·  Dicetak ${date}`, W / 2, 0.5 * H + 42, { align: "center" });
  doc.setFillColor(...RED); doc.rect(0, H - 14, W, 14, "F");
  doc.setFont("helvetica", "bold"); doc.setFontSize(9); doc.setTextColor(255, 255, 255);
  doc.text("www.pertaminaretail.com", 10, H - 5.5);
  placeLogo(doc, "callCenter", W - 22, H - 13, 0.0396 * W);
}

function summary(doc, points) {
  header(doc, "Ringkasan");
  const s = summaryStats(points);
  const gap = 4, boxW = (0.9728 * W - 3 * gap) / 4, boxY = 0.27 * H, boxH = 26;
  [["Total SPBU", s.total], ["SPBU lengkap", s.full], ["SPBU sebagian", s.partial], ["SPBU belum ada foto", s.none]]
    .forEach(([label, n], i) => {
      const x = 0.0129 * W + i * (boxW + gap);
      doc.setFillColor(...LIGHT); doc.rect(x, boxY, boxW, boxH, "F");
      doc.setFont("helvetica", "bold"); doc.setFontSize(26); doc.setTextColor(...RED);
      doc.text(String(n), x + boxW / 2, boxY + 13, { align: "center", baseline: "middle" });
      doc.setFont("helvetica", "normal"); doc.setFontSize(10); doc.setTextColor(...INK);
      doc.text(label, x + boxW / 2, boxY + 21, { align: "center", baseline: "middle" });
    });

  doc.setFont("helvetica", "bold"); doc.setFontSize(12); doc.setTextColor(...INK);
  doc.text("Progres per kategori", 0.0129 * W, 0.56 * H);
  const barX = 0.0129 * W + 85, barW = 120;
  progressByCategory(points).forEach((c, i) => {
    const y = 0.56 * H + 6 + i * 9;
    doc.setFont("helvetica", "normal"); doc.setFontSize(10); doc.setTextColor(...INK);
    doc.text(shortLabel(c.label), 0.0129 * W, y + 3);
    doc.setFillColor(...LIGHT); doc.rect(barX, y, barW, 4, "F");
    doc.setFillColor(...RED); doc.rect(barX, y, (barW * c.pct) / 100, 4, "F");
    doc.text(`${c.filled}/${c.target} SPBU (${c.pct}%)`, barX + barW + 3, y + 3);
  });
  footer(doc);
}

// Foto hanya bisa dipasang kalau format JPEG atau PNG (format yang dikenal jsPDF). Selain itu dianggap gagal.
function addPhoto(doc, img, box) {
  if (!/^data:image\/(jpe?g|png);/.test(img.data)) return false;
  const b = fitBox(img.w, img.h, box);
  doc.addImage(img.data, b.x, b.y, b.w, b.h);
  return true;
}

async function spbuPage(doc, p, loader) {
  header(doc, p.titik || "(tanpa nama)");
  // Kotak grid 3 x 2 sama dengan km306-ppt.js: jarak kolom 3 mm, jarak baris 1 mm, keterangan di bawah foto.
  const gx = 0.0129 * W, gy = 0.153 * H, gw = 0.9728 * W, gh = 0.756 * H;
  const gap = 3, rowGap = 1, capH = 6.35;
  const cellW = (gw - 2 * gap) / 3, cellH = (gh - rowGap) / 2;

  for (const [i, [key, label]] of CATEGORIES.entries()) {
    const x = gx + (i % 3) * (cellW + gap);
    const y = gy + Math.floor(i / 3) * (cellH + rowGap);
    const shot = { x, y, w: cellW, h: cellH - capH };
    const url = mainPhoto(p, key);
    const img = url ? await loader(url) : null;
    doc.setFont("helvetica", "italic"); doc.setFontSize(9); doc.setTextColor(...GREY);
    const mid = { align: "center", baseline: "middle" };
    if (img && addPhoto(doc, img, shot)) { /* foto sudah dipasang */ }
    else if (url) { doc.text("Foto gagal dimuat (buka link)", x + cellW / 2, y + shot.h / 2, mid); doc.link(x, y, cellW, shot.h, { url }); }
    else doc.text("Belum ada dokumentasi", x + cellW / 2, y + shot.h / 2, mid);
    doc.setFont("helvetica", "bold"); doc.setFontSize(10); doc.setTextColor(...INK);
    doc.text(shortLabel(label), x + cellW / 2, y + cellH - capH / 2, mid);
  }
  footer(doc);
}

// Satu dokumen PDF: cover, ringkasan, lalu satu halaman per SPBU. Mengembalikan dokumen jsPDF (belum diunduh).
export async function buildKm306Pdf(points, { jsPDF, title = "Dokumentasi SPBU", scope = title, loader = loadImage, now = new Date() } = {}) {
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: [W, H] });
  doc.setProperties({ title });
  const date = now.toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" });
  cover(doc, { scope, count: points.length, date });
  doc.addPage(); summary(doc, points);
  for (const p of points) { doc.addPage(); await spbuPage(doc, p, loader); }
  return doc;
}
