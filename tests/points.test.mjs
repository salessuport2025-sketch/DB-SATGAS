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

test('titik Japek II tanpa koordinat dipasang dari override, yang sudah ada tidak diubah', async () => {
  const realFetch = globalThis.fetch;
  const link = 'https://maps.app.goo.gl/wzgq8ocmkzEmoQ8E8';
  const rows = [
    { titik: 'Japek II', maps: link, lat: null, lng: null },
    { titik: 'Lain', maps: link, lat: 1, lng: 2 },
  ];
  globalThis.fetch = async () => new Response(JSON.stringify(rows));
  try {
    const out = await (await onRequestGet({ env: { APPS_SCRIPT_URL: 'https://script.test' } })).json();
    assert.deepEqual(out[0], { titik: 'Japek II', maps: link, lat: -6.4615314, lng: 107.3885963 });
    assert.deepEqual(out[1], rows[1]);
  } finally {
    globalThis.fetch = realFetch;
  }
});
