import { callScript, handle, HttpError, json, needText, readBody } from '../../../shared/forward.js';
import { requireStaff } from '../../../shared/auth.js';

// Hanya admin (master dan pusat HO) yang boleh menghapus foto. Form publik tidak punya jalur ini.
export const onRequestPost = ({ request, env }) => handle(async () => {
  const { token, adminSecret } = await requireStaff(request, env);
  const b = await readBody(request);
  if (!b || typeof b !== 'object') throw new HttpError(400, 'body tidak valid');
  return json(await callScript(env, 'adminDeletePhoto', {
    token,
    adminSecret,
    id: needText(b.id, 'id', 64),
    kategori: needText(b.kategori, 'kategori', 100),
    link: needText(b.link, 'link', 500),
  }));
});
