import { callScript, handle, HttpError, json, needText, readBody } from '../../shared/forward.js';

// Batas karakter base64 per foto (sekitar 9 MB JPEG). Apps Script mengecek ulang kategori.
const MAX_PHOTO_CHARS = 12 * 1024 * 1024;

export const onRequestPost = ({ request, env }) => handle(async () => {
  const b = await readBody(request);
  if (!b.photos || typeof b.photos !== 'object' || Array.isArray(b.photos)) {
    throw new HttpError(400, 'photos wajib berupa objek');
  }
  for (const [kategori, foto] of Object.entries(b.photos)) {
    if (typeof foto !== 'string') throw new HttpError(400, `foto ${kategori} harus teks base64`);
    if (foto.length > MAX_PHOTO_CHARS) throw new HttpError(413, `foto ${kategori} terlalu besar`);
  }
  return json(await callScript(env, 'submit', {
    modular: needText(b.modular, 'modular'),
    titik: needText(b.titik, 'titik'),
    uploader: needText(b.uploader, 'uploader', 100),
    photos: b.photos,
  }));
});
