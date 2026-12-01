import { handle, json } from '../../../shared/forward.js';
import { PP_BASE, cookieToken, sessionCookie } from '../../../shared/auth.js';

export const onRequestPost = ({ request }) => handle(async () => {
  const token = cookieToken(request);
  if (token) await fetch(`${PP_BASE}/api/auth/logout`, { method: 'POST', headers: { Authorization: `Bearer ${token}` } }).catch(() => {});
  return new Response(JSON.stringify({ success: true }), {
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Set-Cookie': sessionCookie('', 0) },
  });
});
