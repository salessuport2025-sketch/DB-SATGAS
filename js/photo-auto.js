// Foto untuk popup "Tambah dokumentasi": crop 16:9 (cover) dengan putar, balik, zoom, dan geser, lalu perbaikan otomatis
// (auto-levels, kontras dan saturasi ringan, penajaman ringan). Keluaran JPEG 1280x720 kualitas 0,85.
// Bagian hitungan dibuat murni supaya bisa dites di Node.

export const OUT_W = 1280;
export const OUT_H = 720;
const JPEG_QUALITY = 0.85;

// Pengeditan satu foto. rot: derajat putar (0/90/180/270). zoom 1..3 (1 = crop penuh). px, py -1..1: geser dari tengah.
export const NO_EDIT = { rot: 0, flipH: false, flipV: false, zoom: 1, px: 0, py: 0 };

// Letak gambar di kotak keluaran setelah diputar dan diperbesar. Gambar selalu menutup kotak (cover), sisi lebihnya dipotong.
// Dengan NO_EDIT, gambar dipusatkan dan sisi lebih dipotong dari tengah. s = skala, (cx, cy) = pusat gambar.
export function placeRect(srcW, srcH, t, outW = OUT_W, outH = OUT_H) {
  const sideways = t.rot % 180 !== 0;
  const w = sideways ? srcH : srcW;
  const h = sideways ? srcW : srcH;
  const s = Math.max(outW / w, outH / h) * t.zoom;
  const dw = w * s;
  const dh = h * s;
  const ox = Math.max(0, (dw - outW) / 2); // sisa gambar yang bisa digeser ke kiri atau kanan
  const oy = Math.max(0, (dh - outH) / 2);
  return { s, ox, oy, cx: outW / 2 + t.px * ox, cy: outH / 2 + t.py * oy };
}

// Batas level dari histogram luma (0..255). Membuang sekitar clip (0,5%) piksel paling gelap dan paling terang.
// Gambar hampir rata (rentang sempit) tidak dilebarkan, supaya noise tidak ikut menguat.
export function levelsFromHistogram(hist, clip = 0.005) {
  const total = hist.reduce((a, b) => a + b, 0);
  if (!total) return { lo: 0, hi: 255 };
  let acc = 0;
  let lo = 0;
  for (let i = 0; i < 256; i++) {
    acc += hist[i];
    if (acc > total * clip) { lo = i; break; }
  }
  acc = 0;
  let hi = 255;
  for (let i = 0; i < 256; i++) {
    acc += hist[i];
    if (acc >= total * (1 - clip)) { hi = i; break; }
  }
  if (hi - lo < 16) return { lo: 0, hi: 255 };
  return { lo, hi };
}

const clamp255 = (v) => (v < 0 ? 0 : v > 255 ? 255 : v);
const luma = (r, g, b) => Math.round(0.299 * r + 0.587 * g + 0.114 * b);

// Perbaikan piksel dalam tempat (RGBA dari canvas). Level dihitung dari luma supaya keseimbangan warna tetap.
export function enhanceRgba(d, w, h) {
  const hist = new Array(256).fill(0);
  for (let i = 0; i < d.length; i += 4) hist[luma(d[i], d[i + 1], d[i + 2])]++;
  const { lo, hi } = levelsFromHistogram(hist);
  const scale = 255 / (hi - lo);

  for (let i = 0; i < d.length; i += 4) {
    // auto-levels, lalu kontras 1,05 dan saturasi 1,08 di sekitar luma
    const r0 = (d[i] - lo) * scale;
    const g0 = (d[i + 1] - lo) * scale;
    const b0 = (d[i + 2] - lo) * scale;
    const gray = 0.299 * r0 + 0.587 * g0 + 0.114 * b0;
    d[i] = clamp255(((gray + (r0 - gray) * 1.08) - 128) * 1.05 + 128);
    d[i + 1] = clamp255(((gray + (g0 - gray) * 1.08) - 128) * 1.05 + 128);
    d[i + 2] = clamp255(((gray + (b0 - gray) * 1.08) - 128) * 1.05 + 128);
  }
  sharpen(d, w, h);
  return d;
}

// Penajaman ringan: kernel 3x3, tengah 2, tetangga -0.25 (jumlah bobot 1). Tepi gambar tidak diubah.
function sharpen(d, w, h) {
  const src = new Uint8ClampedArray(d);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      for (let ch = 0; ch < 3; ch++) {
        const i = (y * w + x) * 4 + ch;
        d[i] = src[i] * 2 - 0.25 * (src[i - 4] + src[i + 4] + src[i - w * 4] + src[i + w * 4]);
      }
    }
  }
}

export function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("Foto tidak bisa dibuka")); };
    img.src = url;
  });
}

// Gambar dengan pengeditan t jadi kanvas. enhance false untuk pratinjau yang cepat.
export function renderPhoto(img, t = NO_EDIT, { w = OUT_W, h = OUT_H, enhance = true } = {}) {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  const { s, cx, cy } = placeRect(img.naturalWidth, img.naturalHeight, t, w, h);
  const iw = img.naturalWidth * s;
  const ih = img.naturalHeight * s;
  ctx.translate(cx, cy);
  ctx.scale(t.flipH ? -1 : 1, t.flipV ? -1 : 1);
  ctx.rotate((t.rot * Math.PI) / 180);
  ctx.drawImage(img, -iw / 2, -ih / 2, iw, ih);
  if (enhance) {
    const px = ctx.getImageData(0, 0, w, h);
    enhanceRgba(px.data, w, h);
    ctx.putImageData(px, 0, 0);
  }
  return canvas;
}

export const toJpeg = (canvas) => canvas.toDataURL("image/jpeg", JPEG_QUALITY);
