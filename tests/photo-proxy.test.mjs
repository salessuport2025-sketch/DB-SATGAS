import { test } from 'node:test';
import assert from 'node:assert/strict';
import { onRequestGet } from '../functions/api/photo.js';

const call = (u) => onRequestGet({ request: new Request(`https://app.test/api/photo?u=${encodeURIComponent(u)}`) });

test('hanya host Drive yang diteruskan, selain itu 400', async () => {
  assert.equal((await call('https://evil.test/x.jpg')).status, 400);
  assert.equal((await call('http://drive.google.com/thumbnail?id=a')).status, 400);
  assert.equal((await call('bukan url')).status, 400);
});

test('gambar dari Drive diteruskan dengan tipe aslinya, bukan HTML', async () => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(new Uint8Array([1, 2, 3]), { headers: { 'content-type': 'image/jpeg' } });
  try {
    const ok = await call('https://drive.google.com/thumbnail?id=abc&sz=w1000');
    assert.equal(ok.status, 200);
    assert.equal(ok.headers.get('content-type'), 'image/jpeg');
    globalThis.fetch = async () => new Response('<html>login</html>', { headers: { 'content-type': 'text/html' } });
    assert.equal((await call('https://drive.google.com/thumbnail?id=abc')).status, 502);
  } finally {
    globalThis.fetch = realFetch;
  }
});
