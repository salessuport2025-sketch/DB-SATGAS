import { test } from 'node:test';
import assert from 'node:assert/strict';
import { onRequestPost } from '../functions/api/submit.js';

const env = { APPS_SCRIPT_URL: 'https://script.test' };
const base = { modular: 'Sumut 1', titik: 'KM 41 A', uploader: 'u-1' };
const req = (body) => new Request('https://x.test/api/submit', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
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

test('POST /api/submit meneruskan tanggal per foto ke Apps Script', async () => {
  await withFetch(async (calls) => {
    const dates = { modular: ['2026-12-07', '2026-12-01'] };
    const res = await onRequestPost({ request: req({ ...base, photos: { modular: ['AAA', 'BBB'] }, dates }), env });
    assert.equal(res.status, 200);
    assert.deepEqual(calls[0].dates, dates);
  });
});

test('POST /api/submit tetap menerima kiriman tanpa dates (form lama)', async () => {
  await withFetch(async (calls) => {
    const res = await onRequestPost({ request: req({ ...base, photos: { modular: ['AAA'] } }), env });
    assert.equal(res.status, 200);
    assert.deepEqual(calls[0].dates, {});
  });
});

test('POST /api/submit menolak tanggal yang bukan YYYY-MM-DD atau tidak nyata, tanpa memanggil Apps Script', async () => {
  await withFetch(async (calls) => {
    const bad = [
      await onRequestPost({ request: req({ ...base, photos: { modular: ['A'] }, dates: { modular: ['07/12/2026'] } }), env }),
      await onRequestPost({ request: req({ ...base, photos: { modular: ['A'] }, dates: { modular: ['2026-13-45'] } }), env }),
      await onRequestPost({ request: req({ ...base, photos: { modular: ['A'] }, dates: { modular: 'x' } }), env }),
      await onRequestPost({ request: req({ ...base, photos: { modular: ['A'] }, dates: [] }), env }),
    ];
    assert.deepEqual(bad.map((r) => r.status), [400, 400, 400, 400]);
    assert.equal(calls.length, 0);
  });
});
