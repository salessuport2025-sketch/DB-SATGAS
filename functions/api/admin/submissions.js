import { callScript, handle, json, requireAdmin } from '../../../shared/forward.js';

export const onRequestGet = ({ request, env }) => handle(async () => {
  const adminKey = requireAdmin(request, env);
  const q = new URL(request.url).searchParams;
  return json(await callScript(env, 'adminSubmissions', {
    adminKey,
    modular: q.get('modular') || '',
    kategori: q.get('kategori') || '',
  }));
});
