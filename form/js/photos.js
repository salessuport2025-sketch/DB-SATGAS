// Aturan daftar foto per kategori, dipisah dari DOM supaya bisa dites. Dipakai form/js/app.js.
// Satu kategori boleh berisi berapa pun foto. Setiap foto sudah di-crop 4:3 dan di-enhance di editor.
// Pengiriman dipecah bertahap (REQUEST_PHOTOS foto per permintaan) hanya supaya tiap kiriman ringan. Ini tidak membatasi jumlah foto.

export const MAX_PHOTOS = Infinity;
export const REQUEST_PHOTOS = 3;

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

// Pecah isi per kategori jadi beberapa permintaan kirim bertahap, masing-masing REQUEST_PHOTOS foto. Urutan kategori dijaga.
export function chunkPayloads(photos, slots, size = REQUEST_PHOTOS) {
  const flat = [];
  for (const key of slots) {
    for (const url of photos[key] || []) {
      const b64 = url.split(',')[1];
      if (b64) flat.push({ key, b64 });
    }
  }
  const out = [];
  for (let i = 0; i < flat.length; i += size) {
    const part = {};
    for (const { key, b64 } of flat.slice(i, i + size)) (part[key] = part[key] || []).push(b64);
    out.push(part);
  }
  return out;
}

// Jumlah semua foto di semua kategori.
export function countPhotos(photos) {
  return Object.values(photos).reduce((n, list) => n + list.length, 0);
}
