// Foto otomatis untuk popup "Tambah dokumentasi": crop tengah 16:9 (cover), lalu perbaikan otomatis
// (auto-levels, kontras dan saturasi ringan, penajaman ringan). Tidak ada langkah manual.
// Keluaran JPEG 1280x720 dengan kualitas 0,85. Bagian hitungan dibuat murni supaya bisa dites di Node.

export const OUT_W = 1280;
export const OUT_H = 720;
const JPEG_QUALITY = 0.85;

// Kotak sumber di tengah: gambar diperbesar sampai menutup seluruh kotak keluaran, sisi lebihnya dipotong dari tengah.
export function coverRect(srcW, srcH, outW = OUT_W, outH = OUT_H) {
  const s = Math.max(outW / srcW, outH / srcH);
  const dw = srcW * s;
  const dh = srcH * s;
  return { dx: (outW - dw) / 2, dy: (outH - dh) / 2, dw, dh };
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

// Ubah satu berkas gambar jadi data URL JPEG 1280x720 (crop 16:9 di tengah, lalu perbaikan otomatis).
// Reject kalau berkas tidak bisa dibuka sebagai gambar.
export function autoPhoto(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      try {
        const canvas = document.createElement("canvas");
        canvas.width = OUT_W;
        canvas.height = OUT_H;
        const ctx = canvas.getContext("2d");
        const r = coverRect(img.naturalWidth, img.naturalHeight);
        ctx.drawImage(img, r.dx, r.dy, r.dw, r.dh);
        const px = ctx.getImageData(0, 0, OUT_W, OUT_H);
        enhanceRgba(px.data, OUT_W, OUT_H);
        ctx.putImageData(px, 0, 0);
        resolve(canvas.toDataURL("image/jpeg", JPEG_QUALITY));
      } catch (err) {
        reject(err);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Foto tidak bisa dibuka"));
    };
    img.src = url;
  });
}
