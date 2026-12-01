import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cookieToken, requireToken, staffRole, sessionCookie } from '../shared/auth.js';
import { HttpError } from '../shared/forward.js';
import { onRequestPost as login } from '../functions/api/auth/login.js';

test('staffRole hanya menerima Master dan Pusat HO', () => {
  assert.equal(staffRole({ role: 'MASTER_ADMIN' }), 'master');
  assert.equal(staffRole({ role: 'PUSAT', regionIds: [] }), 'pusatho');
  assert.equal(staffRole({ role: 'PUSAT', regionIds: ['R1'] }), null);
  assert.equal(staffRole({ role: 'ABH', stationIds: ['1'] }), null);
  assert.equal(staffRole(null), null);
});

test('cookieToken dan requireToken membaca cookie sesi', () => {
  const req = (cookie) => new Request('https://x', cookie ? { headers: { Cookie: cookie } } : {});
  assert.equal(cookieToken(req('a=1; satgas_session=abc-123; b=2')), 'abc-123');
  assert.equal(cookieToken(req('satgas_session_lain=x')), '');
  assert.equal(requireToken(req('satgas_session=tok')), 'tok');
  assert.throws(() => requireToken(req('')), (e) => e instanceof HttpError && e.status === 401);
});

test('sessionCookie memakai HttpOnly, Secure, dan SameSite=Strict', () => {
  const c = sessionCookie('tok', 3600);
  for (const part of ['HttpOnly', 'Secure', 'SameSite=Strict', 'Path=/', 'Max-Age=3600']) assert.ok(c.includes(part), part);
});

test('login menolak akun yang bukan Master atau Pusat HO, dan memberi cookie untuk Master', async () => {
  const realFetch = globalThis.fetch;
  let user = { role: 'ABH', stationIds: ['1'] };
  globalThis.fetch = async (url) => {
    if (url.endsWith('/api/auth/login')) return new Response(JSON.stringify({ success: true, user, token: 'tok-1' }));
    return new Response('{}');
  };
  const body = (email = 'a@b.co', password = 'x') => new Request('https://x/api/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) });
  try {
    const denied = await login({ request: body() });
    assert.equal(denied.status, 403);
    assert.equal(denied.headers.get('Set-Cookie'), null);

    user = { role: 'MASTER_ADMIN', name: 'Master' };
    const ok = await login({ request: body() });
    assert.equal(ok.status, 200);
    assert.match(ok.headers.get('Set-Cookie'), /satgas_session=tok-1; .*HttpOnly/);
    assert.deepEqual(await ok.json(), { success: true, name: 'Master', role: 'master' });
  } finally {
    globalThis.fetch = realFetch;
  }
});
