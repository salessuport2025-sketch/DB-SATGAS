import { handle, HttpError, json, needText, readBody } from '../../../shared/forward.js';
import { PP_BASE, sessionCookie, staffRole } from '../../../shared/auth.js';

// Email dan password diteruskan ke login Petrol Patrol. Tidak disimpan di sini.
export const onRequestPost = ({ request }) => handle(async () => {
  const b = await readBody(request);
  const email = needText(b.email, 'email', 200).toLowerCase();
  const password = needText(b.password, 'password', 120);
  const res = await fetch(`${PP_BASE}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const data = await res.json().catch(() => ({}));
  if (!data.success || !data.token) throw new HttpError(401, 'Email atau password tidak valid.');
  const role = staffRole(data.user);
  if (!role) {
    // Sesi yang tidak dipakai langsung diakhiri.
    await fetch(`${PP_BASE}/api/auth/logout`, { method: 'POST', headers: { Authorization: `Bearer ${data.token}` } }).catch(() => {});
    throw new HttpError(403, 'Halaman ini hanya untuk Master dan Pusat HO.');
  }
  return new Response(JSON.stringify({ success: true, name: data.user.name, role }), {
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Set-Cookie': sessionCookie(data.token, 12 * 3600) },
  });
});
