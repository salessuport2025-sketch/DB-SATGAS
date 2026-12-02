import { callScript, handle, json } from '../../../shared/forward.js';
import { requireStaff } from '../../../shared/auth.js';

// Menyelesaikan koordinat semua titik sekaligus. Jalankan ulang kalau masih ada yang pending.
export const onRequestPost = ({ request, env }) => handle(async () => {
  const { token, adminSecret } = await requireStaff(request, env);
  return json(await callScript(env, 'warmCoords', { token, adminSecret }));
});
