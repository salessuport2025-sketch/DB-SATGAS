import { callScript, handle, json } from '../../../shared/forward.js';
import { requireToken } from '../../../shared/auth.js';

export const onRequestGet = ({ request, env }) => handle(async () => {
  const token = requireToken(request);
  const q = new URL(request.url).searchParams;
  return json(await callScript(env, 'adminSubmissions', {
    token,
    modular: q.get('modular') || '',
    kategori: q.get('kategori') || '',
  }));
});
