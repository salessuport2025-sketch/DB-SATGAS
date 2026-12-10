// Versi PPTX (bisa diedit) dari template Dokumentasi Satgas (sama dengan km306-pdf.js). Satu slide per SPBU.
// Foto ditempel satu-satu sebagai gambar terpisah, teks (judul, kategori, keterangan) berupa kotak teks asli.
// Posisi memakai persen dari ukuran slide. Pembuatan pptx lewat pptxgenjs yang dimuat di index.html.
import { CATEGORIES, mainPhoto } from "./core.js";
import { LOGO_DATA } from "./km306-logos.js";

// Ukuran slide sama dengan template PDF (297 x 167.06 mm), dalam inci.
const W = 297 / 25.4;
const H = 167.06 / 25.4;
const pct = (v, base) => v * base;

// Kotak gambar yang muat di dalam kotak (contain), ditaruh di tengah.
export function fitBox(nw, nh, box) {
  const s = Math.min(box.w / nw, box.h / nh);
  const w = nw * s;
  const h = nh * s;
  return { x: box.x + (box.w - w) / 2, y: box.y + (box.h - h) / 2, w, h };
}

// Logo: lebar tetap (persen dari slide), tinggi mengikuti rasio aslinya, ditaruh di (x, y) seperti di template.
const logoAt = (logo, x, y, w) => ({ x, y, w, h: (w * logo.h) / logo.w, data: logo.data });

// Ambil gambar sebagai data URL beserta ukuran aslinya. Null kalau gagal (CORS, jaringan, bukan gambar).
// Browser tidak boleh membaca Drive langsung (CORS), jadi kalau gagal, ambil lewat proxy /api/photo di server.
async function fetchBlob(url) {
  try {
    return await (await fetch(url)).blob();
  } catch {
    return await (await fetch(`/api/photo?url=${encodeURIComponent(url)}`)).blob();
  }
}

export async function loadImage(url) {
  try {
    const blob = await fetchBlob(url);
    const data = await new Promise((ok, no) => {
      const r = new FileReader();
      r.onload = () => ok(r.result);
      r.onerror = no;
      r.readAsDataURL(blob);
    });
    const img = new Image();
    img.src = data;
    await img.decode();
    return { data, w: img.naturalWidth, h: img.naturalHeight };
  } catch {
    return null;
  }
}

// Judul kategori di slide tanpa teks dalam kurung, mis. "Pra Ops (Terra, Commisioning)" jadi "Pra Ops".
const shortLabel = (label) => label.replace(/\s*\(.*\)$/, "");

export async function buildKm306Pptx(points, { PptxGenJS, title = "Dokumentasi SPBU", loader = loadImage } = {}) {
  const pptx = new PptxGenJS();
  pptx.defineLayout({ name: "SATGAS", width: W, height: H });
  pptx.layout = "SATGAS";
  pptx.title = title;

  const logos = {};
  for (const [key, url] of Object.entries(LOGO_DATA)) logos[key] = await loader(url);

  // Kotak grid 3 x 2 sama dengan km306-pdf.js: jarak kolom 3 mm, jarak baris 1 mm, keterangan 10pt di bawah foto.
  const gx = pct(0.0129, W), gy = pct(0.153, H), gw = pct(0.9728, W), gh = pct(0.756, H);
  const gap = 3 / 25.4, rowGap = 1 / 25.4, capH = 0.25;
  const cellW = (gw - 2 * gap) / 3, cellH = (gh - rowGap) / 2;

  for (const p of points) {
    const slide = pptx.addSlide();
    if (logos.headerLeft) slide.addImage(logoAt(logos.headerLeft, 0, 0, pct(0.2207, W)));
    if (logos.headerRight) slide.addImage(logoAt(logos.headerRight, pct(0.7704, W), pct(-0.008, H), pct(0.2295, W)));
    slide.addText(p.titik || "(tanpa nama)", { x: 0, y: pct(0.027, H), w: W, h: 0.5, align: "center", fontSize: 20, bold: true, color: "111111", fontFace: "Arial" });

    for (const [i, [key, label]] of CATEGORIES.entries()) {
      const x = gx + (i % 3) * (cellW + gap);
      const y = gy + Math.floor(i / 3) * (cellH + rowGap);
      const shot = { x, y, w: cellW, h: cellH - capH };
      const url = mainPhoto(p, key);
      const img = url ? await loader(url) : null;
      if (img) slide.addImage({ ...fitBox(img.w, img.h, shot), data: img.data });
      else if (url) slide.addText("Foto gagal dimuat (buka link)", { ...shot, hyperlink: { url }, align: "center", valign: "middle", fontSize: 9, italic: true, color: "777777", fontFace: "Arial" });
      else slide.addText("Belum ada dokumentasi", { ...shot, align: "center", valign: "middle", fontSize: 9, italic: true, color: "777777", fontFace: "Arial" });
      slide.addText(shortLabel(label), { x, y: y + cellH - capH, w: cellW, h: capH, align: "center", valign: "top", fontSize: 10, bold: true, color: "111111", fontFace: "Arial" });
    }

    if (logos.bannerBottom) slide.addImage(logoAt(logos.bannerBottom, 0, pct(0.918, H), pct(0.208, W)));
    slide.addText("www.pertaminaretail.com", { x: pct(0.0125, W), y: pct(0.939, H), w: 3, h: 0.25, fontSize: 9, bold: true, color: "FFFFFF", fontFace: "Arial" });
    if (logos.callCenter) slide.addImage(logoAt(logos.callCenter, pct(0.96, W), pct(0.929, H), pct(0.0396, W)));
  }
  return pptx;
}
