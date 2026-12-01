// Helper bersama untuk Pages Functions: validasi input, kirim ke Apps Script, dan bentuk respons JSON.

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

// Error dari HttpError dikirim apa adanya. Error lain jadi 500 generik (detail hanya ke log).
export async function handle(run) {
  try {
    return await run();
  } catch (err) {
    if (err instanceof HttpError) return json({ error: err.message }, err.status);
    console.error(err);
    return json({ error: 'Server error' }, 500);
  }
}

export async function readBody(request) {
  try {
    return await request.json();
  } catch {
    throw new HttpError(400, 'Body harus JSON');
  }
}

export function needText(v, name, max = 200) {
  const s = typeof v === 'string' ? v.trim() : '';
  if (!s) throw new HttpError(400, `${name} wajib diisi`);
  if (s.length > max) throw new HttpError(400, `${name} terlalu panjang`);
  return s;
}

// Admin dicek di sini (header X-Admin-Password) dan diteruskan lagi ke Apps Script untuk dicek ulang.
export function requireAdmin(request, env) {
  const key = request.headers.get('X-Admin-Password') || '';
  if (!env.ADMIN_PASSWORD || key !== env.ADMIN_PASSWORD) throw new HttpError(401, 'Admin tidak valid');
  return key;
}

export async function callScript(env, action, payload = {}) {
  if (!env.APPS_SCRIPT_URL) throw new HttpError(500, 'APPS_SCRIPT_URL belum diisi');
  const res = await fetch(env.APPS_SCRIPT_URL, {
    method: 'POST',
    // text/plain menghindari preflight CORS; ini panggilan server ke server.
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ action, ...payload }),
  });
  let data;
  try {
    data = await res.json();
  } catch {
    throw new HttpError(502, 'Respons Apps Script tidak valid');
  }
  if (data && data.error) throw new HttpError(data.status || 500, data.error);
  return data;
}
