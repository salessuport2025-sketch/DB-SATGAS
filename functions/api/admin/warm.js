import { callScript, handle, json } from '../../../shared/forward.js';
import { requireToken } from '../../../shared/auth.js';

// Menyelesaikan koordinat semua titik sekaligus. Jalankan ulang kalau masih ada yang pending.
export const onRequestPost = ({ request, env }) => handle(async () =>
  json(await callScript(env, 'warmCoords', { token: requireToken(request) })));
