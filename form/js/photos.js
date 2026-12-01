// Aturan daftar foto per kategori, dipisah dari DOM supaya bisa dites. Dipakai form/js/app.js.
// Satu kategori boleh berisi beberapa foto (maks MAX_PHOTOS). Setiap foto sudah di-crop 4:3 dan di-enhance di editor.

export const MAX_PHOTOS = 5;

// Berapa foto lagi yang masih boleh masuk ke satu kategori (tanpa antrean).
export function slotRoom(photos, slot) {
  return Math.max(0, MAX_PHOTOS - (photos[slot] || []).length);
}

// Masukkan berkas ke antrean crop untuk satu kategori, sampai batas sisa. Foto yang melewati batas dilewati.
export function enqueueFiles(queue, photos, slot, files) {
  const queued = queue.filter((q) => q.slot === slot).length;
  const take = Math.max(0, Math.min(files.length, slotRoom(photos, slot) - queued));
  return {
    queue: queue.concat(files.slice(0, take).map((file) => ({ slot, file }))),
    skipped: files.length - take,
  };
}

// Isi yang dikirim: per kategori, daftar base64 JPEG (tanpa awalan data:). Kategori kosong tidak ikut.
export function payloadPhotos(photos, slots) {
  const out = {};
  for (const key of slots) {
    const list = (photos[key] || []).map((url) => url.split(',')[1]).filter(Boolean);
    if (list.length) out[key] = list;
  }
  return out;
}

// Jumlah semua foto di semua kategori.
export function countPhotos(photos) {
  return Object.values(photos).reduce((n, list) => n + list.length, 0);
}
