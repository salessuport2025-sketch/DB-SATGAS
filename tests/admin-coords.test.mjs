import { test } from 'node:test';
import assert from 'node:assert/strict';
import { onRequestPost } from '../functions/api/admin/coords.js';

const env = { APPS_SCRIPT_URL: 'https://script.test', ADMIN_SHARED_SECRET: 'rahasia-uji' };
const req = (body, cookie = 'satgas_session=tok-1') => new Request('https://x.test/api/admin/coords', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) },
  body: typeof body === 'string' ? body : JSON.stringify(body),
});

// Mock fetch: sesi Petrol Patrol dicek di /api/auth/session, Apps Script di script.test.
function mockFetch(sent) {
  return async (url, opts = {}) => {
    if (String(url).includes('/api/auth/session')) {
      return new Response(JSON.stringify({ success: true, user: { role: 'MASTER_ADMIN' } }));
    }
    sent.push({ url: String(url), body: JSON.parse(opts.body) });
    return new Response(JSON.stringify({ received: 2, saved: 1 }));
  };
}

test('POST /api/admin/coords butuh login, lalu meneruskan item ke Apps Script', async () => {
  const realFetch = globalThis.fetch;
  const sent = [];
  globalThis.fetch = mockFetch(sent);
  try {
    const noLogin = await onRequestPost({ request: req({ items: [{ titik: 'KM 1', lat: 1, lng: 2 }] }, ''), env });
    assert.equal(noLogin.status, 401);
    assert.equal(sent.length, 0, 'tanpa login tidak ada panggilan ke Apps Script');

    const ok = await onRequestPost({ request: req({ items: [{ titik: 'KM 1', modular: 'A', lat: 1, lng: 2, extra: 'dibuang' }, null] }), env });
    assert.equal(ok.status, 200);
    assert.deepEqual(await ok.json(), { received: 2, saved: 1 });
    assert.equal(sent.length, 1);
    const call = sent[0].body;
    assert.equal(call.action, 'saveCoords');
    assert.equal(call.token, 'tok-1');
    assert.equal(call.adminSecret, 'rahasia-uji');
    assert.deepEqual(call.items, [
      { titik: 'KM 1', modular: 'A', maps: '', lat: 1, lng: 2 },
      { titik: '', modular: '', maps: '' },
    ]);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('POST /api/admin/coords menolak body yang bukan daftar atau lebih dari 200 item', async () => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = mockFetch([]);
  try {
    const bad = [
      await onRequestPost({ request: req({ items: 'KM 1' }), env }),
      await onRequestPost({ request: req({ items: [] }), env }),
      await onRequestPost({ request: req({ items: Array(201).fill({ titik: 'KM 1', lat: 1, lng: 2 }) }), env }),
      await onRequestPost({ request: req('bukan json'), env }),
    ];
    assert.deepEqual(bad.map((r) => r.status), [400, 400, 400, 400]);
  } finally {
    globalThis.fetch = realFetch;
  }
});
