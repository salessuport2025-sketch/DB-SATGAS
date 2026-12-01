import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MAX_PHOTOS, countPhotos, enqueueFiles, payloadPhotos, slotRoom } from '../form/js/photos.js';

test('MAX_PHOTOS per kategori adalah 5', () => {
  assert.equal(MAX_PHOTOS, 5);
});

test('slotRoom menghitung sisa tempat per kategori', () => {
  const photos = { modular: ['a', 'b', 'c'] };
  assert.equal(slotRoom(photos, 'modular'), 2);
  assert.equal(slotRoom(photos, 'tenda'), 5);
  assert.equal(slotRoom({ modular: ['a', 'b', 'c', 'd', 'e'] }, 'modular'), 0);
});

test('enqueueFiles hanya memasukkan sampai sisa tempat dan menghitung yang dilewati', () => {
  const photos = { modular: ['a', 'b', 'c'] };
  const r = enqueueFiles([], photos, 'modular', ['f1', 'f2', 'f3']);
  assert.deepEqual(r.queue, [{ slot: 'modular', file: 'f1' }, { slot: 'modular', file: 'f2' }]);
  assert.equal(r.skipped, 1);
});

test('enqueueFiles memperhitungkan foto yang sudah menunggu di antrean untuk kategori yang sama', () => {
  const photos = { modular: ['a', 'b', 'c'] };
  const queue = [{ slot: 'modular', file: 'x' }];
  const r = enqueueFiles(queue, photos, 'modular', ['f1', 'f2']);
  assert.deepEqual(r.queue, [{ slot: 'modular', file: 'x' }, { slot: 'modular', file: 'f1' }]);
  assert.equal(r.skipped, 1);
});

test('antrean kategori lain tidak mengurangi sisa tempat', () => {
  const queue = [{ slot: 'tenda', file: 'x' }];
  const r = enqueueFiles(queue, {}, 'modular', ['f1', 'f2', 'f3', 'f4', 'f5', 'f6']);
  assert.equal(r.queue.filter((q) => q.slot === 'modular').length, 5);
  assert.equal(r.skipped, 1);
});

test('enqueueFiles dengan kategori penuh tidak menambah apa pun', () => {
  const photos = { modular: ['a', 'b', 'c', 'd', 'e'] };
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

test('countPhotos menjumlahkan foto dari semua kategori', () => {
  assert.equal(countPhotos({}), 0);
  assert.equal(countPhotos({ modular: ['a', 'b'], tenda: ['c'], equipment: [] }), 3);
});
