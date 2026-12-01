import { test } from 'node:test';
import assert from 'node:assert/strict';
import { onRequestGet } from '../functions/api/public/points.js';

test('titik tanpa koordinat tetap dikirim dengan lat/lng null', async () => {
  const realFetch = globalThis.fetch;
  const rows = [
    { titik: 'A', maps: 'https://maps.google.com/?q=4.9,97.7' },
    { titik: 'B', maps: 'https://maps.google.com/?q=Pom+Bensin' },
  ];
  globalThis.fetch = async () => new Response(JSON.stringify(rows));
  try {
    const res = await onRequestGet({ env: { APPS_SCRIPT_URL: 'https://script.test' } });
    const out = await res.json();
    assert.equal(out.length, 2);
    assert.deepEqual([out[0].lat, out[0].lng], [4.9, 97.7]);
    assert.deepEqual([out[1].lat, out[1].lng], [null, null]);
  } finally {
    globalThis.fetch = realFetch;
  }
});
