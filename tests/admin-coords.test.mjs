import { test } from 'node:test';
import assert from 'node:assert/strict';
import { onRequestPost } from '../functions/api/admin/coords.js';

const env = { APPS_SCRIPT_URL: 'https://script.test' };
const req = (body, cookie = 'satgas_session=tok-1') => new Request('https://x.test/api/admin/coords', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) },
  body: typeof body === 'string' ? body : JSON.stringify(body),
});

test('POST /api/admin/coords butuh login, lalu meneruskan item ke Apps Script', async () => {
  const realFetch = globalThis.fetch;
  let sent = null;
  globalThis.fetch = async (url, opts) => {
    sent = JSON.parse(opts.body);
    return new Response(JSON.stringify({ received: 2, saved: 1 }));
  };
  try {
    const noLogin = await onRequestPost({ request: req({ items: [{ titik: 'KM 1', lat: 1, lng: 2 }] }, ''), env });
    assert.equal(noLogin.status, 401);
    assert.equal(sent, null, 'tanpa login tidak ada panggilan ke Apps Script');

    const ok = await onRequestPost({ request: req({ items: [{ titik: 'KM 1', modular: 'A', lat: 1, lng: 2, extra: 'dibuang' }, null] }), env });
    assert.equal(ok.status, 200);
    assert.deepEqual(await ok.json(), { received: 2, saved: 1 });
    assert.equal(sent.action, 'saveCoords');
    assert.equal(sent.token, 'tok-1');
    assert.deepEqual(sent.items, [
      { titik: 'KM 1', modular: 'A', maps: '', lat: 1, lng: 2 },
      { titik: '', modular: '', maps: '' },
    ]);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('POST /api/admin/coords menolak body yang bukan daftar atau lebih dari 200 item', async () => {
  const bad = [
    await onRequestPost({ request: req({ items: 'KM 1' }), env }),
    await onRequestPost({ request: req({ items: [] }), env }),
    await onRequestPost({ request: req({ items: Array(201).fill({ titik: 'KM 1', lat: 1, lng: 2 }) }), env }),
    await onRequestPost({ request: req('bukan json'), env }),
  ];
  assert.deepEqual(bad.map((r) => r.status), [400, 400, 400, 400]);
});
