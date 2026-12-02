import { test } from 'node:test';
import assert from 'node:assert/strict';
import { diterimaSudahAda } from '../shared/kategori.js';

const row = (id, status, kategori = 'pra_ops', titik = 'KM 10 A') => ({ id, modular: 'Tol Medan', titik, kategori, status });

test('foto kedua di kategori sama untuk SPBU yang sama ditolak', () => {
  const list = [row('a', 'diterima'), row('b', 'menunggu')];
  assert.equal(diterimaSudahAda(list, 'b', 'Pra Ops (Terra, Commisioning)').id, 'a');
});

test('kategori lain, SPBU lain, atau foto yang sama tidak dihitung konflik', () => {
  const list = [row('a', 'diterima'), row('b', 'menunggu', 'modular'), row('c', 'menunggu', 'pra_ops', 'KM 11')];
  assert.equal(diterimaSudahAda(list, 'b', 'Pra Ops (Terra, Commisioning)'), null);
  assert.equal(diterimaSudahAda([row('a', 'diterima')], 'a', 'pra_ops'), null);
});

test('label panjang dipetakan ke kunci yang sama', () => {
  const list = [row('a', 'diterima', 'branding'), row('b', 'menunggu', 'branding')];
  assert.equal(diterimaSudahAda(list, 'b', 'Branding & Signed (Totem, Sign Jarak, Spanduk Roll Banner)').id, 'a');
});
