import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseMapsLink, parseMapsLinkResolved } from '../shared/maps.js';

test('link pendek dibuka lalu dibaca dari alamat akhirnya', async () => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url) => ({ url: 'https://www.google.com/maps/place/X/@-6.2,106.8,17z' });
  try {
    assert.deepEqual(await parseMapsLinkResolved('https://maps.app.goo.gl/abc'), { lat: -6.2, lng: 106.8 });
    assert.deepEqual(await parseMapsLinkResolved('https://maps.google.com/?q=4.9,97.7'), { lat: 4.9, lng: 97.7 });
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('link panjang dengan pin !3d !4d', () => {
  const url = 'https://www.google.com/maps/place/SPBU/@4.9,97.7,17z/data=!3m1!4b1!4m6!3m5!1s0x0:0x0!8m2!3d4.9396673!4d97.77965';
  assert.deepEqual(parseMapsLink(url), { lat: 4.9396673, lng: 97.77965 });
});

test('tampilan peta @lat,lng,zoom', () => {
  assert.deepEqual(parseMapsLink('https://www.google.com/maps/@-6.2088,106.8456,17z'), { lat: -6.2088, lng: 106.8456 });
});

test('parameter ?q= dan link ter-encode', () => {
  assert.deepEqual(parseMapsLink('https://maps.google.com/?q=4.9396673,97.77965'), { lat: 4.9396673, lng: 97.77965 });
  assert.deepEqual(parseMapsLink('https://www.google.com/maps?q=-6.2%2C106.8'), { lat: -6.2, lng: 106.8 });
});

test('teks biasa lat, lng', () => {
  assert.deepEqual(parseMapsLink(' -6.2, 106.8 '), { lat: -6.2, lng: 106.8 });
});

test('input yang tidak bisa dibaca menghasilkan null', () => {
  assert.equal(parseMapsLink(null), null);
  assert.equal(parseMapsLink(''), null);
  assert.equal(parseMapsLink('https://maps.app.goo.gl/abc123'), null);
  assert.equal(parseMapsLink('https://maps.google.com/?q=Pom+Bensin+Tanoh'), null);
  assert.equal(parseMapsLink('-95.5, 106.8'), null); // lintang di luar -90..90
});

test('link pendek yang alamat akhirnya tanpa koordinat dibaca dari isi halaman', async () => {
  const realFetch = globalThis.fetch;
  const body = '<html><a href="https://www.google.com/maps/place/SPBU/data=!3d4.9396673!4d97.77965">x</a></html>';
  globalThis.fetch = async () => ({ url: 'https://maps.app.goo.gl/abc', text: async () => body });
  try {
    assert.deepEqual(await parseMapsLinkResolved('https://maps.app.goo.gl/abc'), { lat: 4.9396673, lng: 97.77965 });
  } finally {
    globalThis.fetch = realFetch;
  }
});
