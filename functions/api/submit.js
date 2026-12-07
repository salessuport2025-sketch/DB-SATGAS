import { callScript, handle, HttpError, json, needText, readBody } from '../../shared/forward.js';

// Maks foto per kategori. Sama dengan MAX_PHOTOS di form/js/photos.js dan MAX_PHOTOS_PER_KATEGORI di Apps Script.
const MAX_PHOTOS = 5;
// Batas karakter base64 per foto (sekitar 9 MB JPEG). Apps Script mengecek ulang kategori.
const MAX_PHOTO_CHARS = 12 * 1024 * 1024;
// Batas total karakter satu kiriman (semua kategori), supaya satu request tidak terlalu besar.
const MAX_TOTAL_CHARS = 40 * 1024 * 1024;

export const onRequestPost = ({ request, env }) => handle(async () => {
  const b = await readBody(request);
  if (!b.photos || typeof b.photos !== 'object' || Array.isArray(b.photos)) {
    throw new HttpError(400, 'photos wajib berupa objek');
  }
  // Tiap kategori: satu foto (teks base64) atau daftar 1 sampai MAX_PHOTOS foto.
  let total = 0;
  for (const [kategori, isi] of Object.entries(b.photos)) {
    const list = Array.isArray(isi) ? isi : [isi];
    if (Array.isArray(isi) && (isi.length < 1 || isi.length > MAX_PHOTOS)) {
      throw new HttpError(400, `foto ${kategori} harus 1 sampai ${MAX_PHOTOS} berkas`);
    }
    for (const foto of list) {
      if (typeof foto !== 'string') throw new HttpError(400, `foto ${kategori} harus teks base64`);
      if (foto.length > MAX_PHOTO_CHARS) throw new HttpError(413, `foto ${kategori} terlalu besar`);
      total += foto.length;
    }
  }
  if (total > MAX_TOTAL_CHARS) throw new HttpError(413, 'total foto dalam satu kiriman terlalu besar');
  // Tanggal upload per foto (YYYY-MM-DD), urut sama dengan photos. Opsional: kiriman tanpa dates tetap diterima.
  const dates = b.dates ?? {};
  if (typeof dates !== 'object' || Array.isArray(dates)) throw new HttpError(400, 'dates wajib berupa objek');
  for (const [kategori, list] of Object.entries(dates)) {
    if (!Array.isArray(list) || list.some((d) => typeof d !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(d) || isNaN(Date.parse(d)))) {
      throw new HttpError(400, `tanggal ${kategori} harus YYYY-MM-DD`);
    }
  }
  return json(await callScript(env, 'submit', {
    modular: needText(b.modular, 'modular'),
    titik: needText(b.titik, 'titik'),
    uploader: needText(b.uploader, 'uploader', 100),
    photos: b.photos,
    dates,
  }));
});
