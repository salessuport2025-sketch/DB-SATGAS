import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MAX_PHOTOS, REQUEST_PHOTOS, chunkPayloads, countPhotos, enqueueFiles, payloadPhotos, slotRoom } from '../form/js/photos.js';

test('tidak ada batas jumlah foto per kategori, dan kiriman bertahap 3 foto', () => {
  assert.equal(MAX_PHOTOS, Infinity);
  assert.equal(REQUEST_PHOTOS, 3);
});

test('slotRoom tidak membatasi', () => {
  assert.equal(slotRoom({ modular: ['a', 'b', 'c', 'd', 'e'] }, 'modular'), Infinity);
});

test('enqueueFiles memasukkan semua berkas tanpa yang dilewati', () => {
  const r = enqueueFiles([], { modular: ['a', 'b', 'c'] }, 'modular', ['f1', 'f2', 'f3', 'f4']);
  assert.equal(r.queue.length, 4);
  assert.equal(r.skipped, 0);
});

test('payloadPhotos membuang awalan data: dan mempertahankan urutan foto', () => {
  const photos = {
    modular: ['data:image/jpeg;base64,AAA', 'data:image/jpeg;base64,BBB'],
    tenda: ['data:image/jpeg;base64,CCC'],
  };
  assert.deepEqual(payloadPhotos(photos, ['modular', 'tenda', 'equipment']), { modular: ['AAA', 'BBB'], tenda: ['CCC'] });
});

test('payloadPhotos tidak menyertakan kategori kosong', () => {
  assert.deepEqual(payloadPhotos({ modular: [] }, ['modular', 'tenda']), {});
});

test('chunkPayloads memecah foto jadi kiriman bertahap berisi maksimal 3 foto, urutan dijaga', () => {
  const d = (x) => `data:image/jpeg;base64,${x}`;
  const photos = { pra_ops: [d('P1'), d('P2')], modular: [d('M1'), d('M2'), d('M3')], tenda: [d('T1')] };
  const parts = chunkPayloads(photos, ['pra_ops', 'modular', 'tenda', 'equipment']);
  assert.deepEqual(parts, [
    { pra_ops: ['P1', 'P2'], modular: ['M1'] },
    { modular: ['M2', 'M3'], tenda: ['T1'] },
  ]);
  assert.ok(parts.every((p) => Object.values(p).flat().length <= 3));
});

test('chunkPayloads tanpa foto menghasilkan daftar kosong', () => {
  assert.deepEqual(chunkPayloads({}, ['modular']), []);
});

test('countPhotos menjumlahkan foto dari semua kategori', () => {
  assert.equal(countPhotos({}), 0);
  assert.equal(countPhotos({ modular: ['a', 'b'], tenda: ['c'], equipment: [] }), 3);
});
