// Login memakai akun Petrol Patrol. Token sesi Petrol Patrol disimpan di cookie HttpOnly.
// Token itu acak dan disimpan ter-hash di Petrol Patrol, jadi cookie palsu ditolak di sana.
import { HttpError } from './forward.js';

export const PP_BASE = 'https://petrol-patrol-dnu.pages.dev';
const COOKIE = 'satgas_session';

export function sessionCookie(token, maxAge) {
  return `${COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${maxAge}`;
}

export function cookieToken(request) {
  const m = /(?:^|;\s*)satgas_session=([^;]+)/.exec(request.headers.get('Cookie') || '');
  return m ? m[1] : '';
}

export function requireToken(request) {
  const token = cookieToken(request);
  if (!token) throw new HttpError(401, 'Login diperlukan');
  return token;
}

// Hanya Master (MASTER_ADMIN) dan Pusat HO (PUSAT tanpa wilayah). Role lain ditolak.
export function staffRole(user) {
  const role = String(user?.role || '').toUpperCase();
  if (role === 'MASTER_ADMIN') return 'master';
  if (role === 'PUSAT' && !(user.regionIds || []).length) return 'pusatho';
  return null;
}

export async function ppSession(token) {
  const res = await fetch(`${PP_BASE}/api/auth/session`, { headers: { Authorization: `Bearer ${token}` } });
  const data = await res.json().catch(() => ({}));
  return data.success ? data.user : null;
}

// Verifikasi admin di Pages (bukan di Apps Script). Sesi Petrol Patrol dicek di sini, lalu Apps Script
// menerima ADMIN_SHARED_SECRET dari env Pages. Kalau secret belum diatur, tolak (fail closed).
export async function requireStaff(request, env) {
  const token = requireToken(request);
  const user = await ppSession(token);
  if (!staffRole(user)) throw new HttpError(401, 'Login master atau pusat HO diperlukan');
  const adminSecret = env.ADMIN_SHARED_SECRET || '';
  if (!adminSecret) throw new HttpError(503, 'ADMIN_SHARED_SECRET belum diatur di Cloudflare Pages');
  return { token, adminSecret };
}
