import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MAX_PHOTOS, REQUEST_PHOTOS, chunkPayloads, countPhotos, enqueueFiles, payloadPhotos, slotRoom } from '../form/js/photos.js';

test('MAX_PHOTOS per kategori adalah 3, dan satu permintaan maksimal 3 foto', () => {
  assert.equal(MAX_PHOTOS, 3);
  assert.equal(REQUEST_PHOTOS, 3);
});

test('slotRoom menghitung sisa tempat per kategori', () => {
  const photos = { modular: ['a', 'b'] };
  assert.equal(slotRoom(photos, 'modular'), 1);
  assert.equal(slotRoom(photos, 'tenda'), 3);
  assert.equal(slotRoom({ modular: ['a', 'b', 'c', 'd'] }, 'modular'), 0);
});

test('enqueueFiles hanya memasukkan sampai sisa tempat dan menghitung yang dilewati', () => {
  const photos = { modular: ['a'] };
  const r = enqueueFiles([], photos, 'modular', ['f1', 'f2', 'f3']);
  assert.deepEqual(r.queue, [{ slot: 'modular', file: 'f1' }, { slot: 'modular', file: 'f2' }]);
  assert.equal(r.skipped, 1);
});

test('enqueueFiles memperhitungkan foto yang sudah menunggu di antrean untuk kategori yang sama', () => {
  const photos = { modular: ['a'] };
  const queue = [{ slot: 'modular', file: 'x' }];
  const r = enqueueFiles(queue, photos, 'modular', ['f1', 'f2']);
  assert.deepEqual(r.queue, [{ slot: 'modular', file: 'x' }, { slot: 'modular', file: 'f1' }]);
  assert.equal(r.skipped, 1);
});

test('antrean kategori lain tidak mengurangi sisa tempat', () => {
  const queue = [{ slot: 'tenda', file: 'x' }];
  const r = enqueueFiles(queue, {}, 'modular', ['f1', 'f2', 'f3', 'f4']);
  assert.equal(r.queue.filter((q) => q.slot === 'modular').length, 3);
  assert.equal(r.skipped, 1);
});

test('enqueueFiles dengan kategori penuh tidak menambah apa pun', () => {
  const photos = { modular: ['a', 'b', 'c'] };
  const r = enqueueFiles([], photos, 'modular', ['f1']);
  assert.deepEqual(r.queue, []);
  assert.equal(r.skipped, 1);
});

test('payloadPhotos membuang awalan data: dan mempertahankan urutan foto', () => {
  const photos = {
    modular: ['data:image/jpeg;base64,AAA', 'data:image/jpeg;base64,BBB'],
    tenda: ['data:image/jpeg;base64,CCC'],
  };
  assert.deepEqual(payloadPhotos(photos, ['modular', 'tenda', 'equipment']), {
    modular: ['AAA', 'BBB'],
    tenda: ['CCC'],
  });
});

test('payloadPhotos tidak menyertakan kategori kosong', () => {
  assert.deepEqual(payloadPhotos({ modular: [] }, ['modular', 'tenda']), {});
});

test('chunkPayloads memecah foto jadi permintaan berisi maksimal 3 foto, urutan dijaga', () => {
  const d = (x) => `data:image/jpeg;base64,${x}`;
  const photos = {
    pra_ops: [d('P1'), d('P2')],
    modular: [d('M1'), d('M2'), d('M3')],
    tenda: [d('T1')],
  };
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
