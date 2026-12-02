import { callScript, handle, HttpError, json, needText, readBody } from '../../../shared/forward.js';
import { requireStaff } from '../../../shared/auth.js';
import { diterimaSudahAda } from '../../../shared/kategori.js';

export const onRequestPost = ({ request, env }) => handle(async () => {
  const { token, adminSecret } = await requireStaff(request, env);
  const b = await readBody(request);
  const status = b.status == null ? '' : String(b.status);
  if (status !== 'diterima' && status !== 'ditolak') throw new HttpError(400, 'status harus "diterima" atau "ditolak"');
  const id = needText(b.id, 'id', 64);
  const kategori = needText(b.kategori, 'kategori', 100);
  if (status === 'diterima') {
    // Aturan: satu foto Diterima per kategori per SPBU. Dicek dulu ke daftar submisi.
    const list = await callScript(env, 'adminSubmissions', { token, adminSecret, modular: '', kategori: '' });
    const lain = diterimaSudahAda(Array.isArray(list) ? list : [], id, kategori);
    if (lain) throw new HttpError(409, `${lain.titik} sudah punya foto ${kategori} yang diterima. Tolak dulu foto itu.`);
  }
  return json(await callScript(env, 'adminAccept', { token, adminSecret, id, kategori, status }));
});
