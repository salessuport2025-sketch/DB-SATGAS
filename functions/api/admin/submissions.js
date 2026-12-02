import { callScript, handle, json } from '../../../shared/forward.js';
import { requireStaff } from '../../../shared/auth.js';

export const onRequestGet = ({ request, env }) => handle(async () => {
  const { token, adminSecret } = await requireStaff(request, env);
  const q = new URL(request.url).searchParams;
  return json(await callScript(env, 'adminSubmissions', {
    token,
    adminSecret,
    modular: q.get('modular') || '',
    kategori: q.get('kategori') || '',
  }));
});
