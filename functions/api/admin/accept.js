import { callScript, handle, HttpError, json, needText, readBody, requireAdmin } from '../../../shared/forward.js';

export const onRequestPost = ({ request, env }) => handle(async () => {
  const adminKey = requireAdmin(request, env);
  const b = await readBody(request);
  const status = b.status == null ? '' : String(b.status);
  if (status !== '' && status !== 'diterima') throw new HttpError(400, 'status harus "diterima" atau kosong');
  return json(await callScript(env, 'adminAccept', {
    adminKey,
    id: needText(b.id, 'id', 64),
    kategori: needText(b.kategori, 'kategori', 32),
    status,
  }));
});
