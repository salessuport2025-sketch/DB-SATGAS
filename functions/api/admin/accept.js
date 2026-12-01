import { callScript, handle, HttpError, json, needText, readBody } from '../../../shared/forward.js';
import { requireToken } from '../../../shared/auth.js';

export const onRequestPost = ({ request, env }) => handle(async () => {
  const token = requireToken(request);
  const b = await readBody(request);
  const status = b.status == null ? '' : String(b.status);
  // Hanya satu arah: foto ditandai Diterima. Tidak ada cabut.
  if (status !== 'diterima') throw new HttpError(400, 'status harus "diterima"');
  return json(await callScript(env, 'adminAccept', {
    token,
    id: needText(b.id, 'id', 64),
    kategori: needText(b.kategori, 'kategori', 32),
    status,
  }));
});
