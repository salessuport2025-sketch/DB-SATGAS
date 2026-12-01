import { test } from 'node:test';
import assert from 'node:assert/strict';
import { callScript, HttpError } from '../shared/forward.js';

test('callScript meneruskan penolakan admin dari Apps Script sebagai 401', async () => {
  const realFetch = globalThis.fetch;
  let sent;
  globalThis.fetch = async (url, opts) => {
    sent = JSON.parse(opts.body);
    return new Response(JSON.stringify({ error: 'Admin tidak valid', status: 401 }));
  };
  try {
    await assert.rejects(callScript({}, 'adminSubmissions', { adminKey: 'salah' }), (e) => e instanceof HttpError && e.status === 401);
    assert.equal(sent.adminKey, 'salah');
  } finally {
    globalThis.fetch = realFetch;
  }
});
