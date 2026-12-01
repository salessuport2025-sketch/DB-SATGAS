import { test } from 'node:test';
import assert from 'node:assert/strict';
import { onRequestGet } from '../functions/api/public/points.js';

test('titik dari Apps Script diteruskan apa adanya, termasuk yang lat/lng null', async () => {
  const realFetch = globalThis.fetch;
  const rows = [
    { titik: 'A', lat: 4.9, lng: 97.7 },
    { titik: 'B', lat: null, lng: null },
  ];
  globalThis.fetch = async () => new Response(JSON.stringify(rows));
  try {
    const out = await (await onRequestGet({ env: { APPS_SCRIPT_URL: 'https://script.test' } })).json();
    assert.deepEqual(out, rows);
  } finally {
    globalThis.fetch = realFetch;
  }
});
