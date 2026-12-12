import { test } from 'node:test';
import assert from 'node:assert/strict';
import { onRequestPost } from '../functions/api/submit.js';

const env = { APPS_SCRIPT_URL: 'https://script.test' };
const base = { modular: 'Sumut 1', titik: 'KM 41 A', uploader: 'u-1' };
const req = (body) => new Request('https://x.test/api/submit', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: typeof body === 'string' ? body : JSON.stringify(body),
});

async function withFetch(fn) {
  const realFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, opts) => {
    calls.push(JSON.parse(opts.body));
    return new Response(JSON.stringify({ id: 'x-1' }));
  };
  try {
    return await fn(calls);
  } finally {
    globalThis.fetch = realFetch;
  }
}

test('POST /api/submit meneruskan beberapa foto per kategori (array) dan satu foto (teks) ke Apps Script', async () => {
  await withFetch(async (calls) => {
    const res = await onRequestPost({ request: req({ ...base, photos: { modular: ['AAA', 'BBB'], tenda: 'CCC' } }), env });
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { id: 'x-1' });
    assert.equal(calls.length, 1);
    assert.equal(calls[0].action, 'submit');
    assert.deepEqual(calls[0].photos, { modular: ['AAA', 'BBB'], tenda: 'CCC' });
  });
});

test('POST /api/submit menerima 17 foto (11 + 6 di dua kategori) dalam satu kiriman, sama seperti klien', async () => {
  await withFetch(async (calls) => {
    const branding = Array.from({ length: 11 }, (_, i) => `B${i}`);
    const equipment = Array.from({ length: 6 }, (_, i) => `E${i}`);
    const res = await onRequestPost({ request: req({ ...base, photos: { branding, equipment } }), env });
    assert.equal(res.status, 200);
    assert.deepEqual(calls[0].photos, { branding, equipment });
  });
});

test('POST /api/submit menolak daftar kosong, dan isi selain teks tanpa memanggil Apps Script', async () => {
  await withFetch(async (calls) => {
    const bad = [
      await onRequestPost({ request: req({ ...base, photos: { modular: [] } }), env }),
      await onRequestPost({ request: req({ ...base, photos: { modular: ['1', 2] } }), env }),
      await onRequestPost({ request: req({ ...base, photos: { modular: 12 } }), env }),
    ];
    assert.deepEqual(bad.map((r) => r.status), [400, 400, 400]);
    assert.equal(calls.length, 0);
  });
});

test('POST /api/submit menolak foto satu kategori yang terlalu besar (413)', async () => {
  await withFetch(async (calls) => {
    const huge = 'A'.repeat(12 * 1024 * 1024 + 1);
    const res = await onRequestPost({ request: req({ ...base, photos: { modular: ['AAA', huge] } }), env });
    assert.equal(res.status, 413);
    assert.equal(calls.length, 0);
  });
});

test('POST /api/submit menolak total satu kiriman yang terlalu besar (413)', async () => {
  await withFetch(async (calls) => {
    const big = 'A'.repeat(11 * 1024 * 1024); // tiap foto di bawah batas per foto, total 44 MB di atas batas kiriman
    const res = await onRequestPost({ request: req({ ...base, photos: { modular: [big, big, big, big] } }), env });
    assert.equal(res.status, 413);
    assert.equal(calls.length, 0);
  });
});
