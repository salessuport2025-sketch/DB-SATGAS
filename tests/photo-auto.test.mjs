import { test } from "node:test";
import assert from "node:assert/strict";
import { OUT_W, OUT_H, NO_EDIT, placeRect, levelsFromHistogram, enhanceRgba } from "../js/photo-auto.js";

test("keluaran 16:9 1280x720", () => {
  assert.equal(OUT_W, 1280);
  assert.equal(OUT_H, 720);
});

test("placeRect tanpa edit memusatkan gambar dan menutup seluruh kotak 16:9", () => {
  // Gambar contoh sekitar 621x339 (hampir 16:9): tinggi pas, lebar dipotong di kiri dan kanan.
  const r = placeRect(621, 339, NO_EDIT);
  assert.ok(Math.abs(r.s * 339 - 720) < 1e-9, JSON.stringify(r));
  assert.ok(r.s * 621 >= 1280, JSON.stringify(r));
  assert.equal(r.cx, 640);
  assert.equal(r.cy, 360);
});

test("placeRect untuk foto portrait 3:4 memotong tinggi dari tengah", () => {
  const r = placeRect(3000, 4000, NO_EDIT);
  assert.ok(Math.abs(r.s * 3000 - 1280) < 1e-9, JSON.stringify(r));
  assert.ok(r.s * 4000 >= 720, JSON.stringify(r));
  assert.equal(r.cx, 640);
});

test("placeRect: putar 90 derajat memakai sisi yang sudah ditukar", () => {
  const landscape = placeRect(4000, 3000, { ...NO_EDIT, rot: 90 });
  const portrait = placeRect(3000, 4000, NO_EDIT);
  assert.ok(Math.abs(landscape.s - portrait.s) < 1e-9, `${landscape.s} vs ${portrait.s}`);
});

test("placeRect: zoom 2 dan geser ke kanan menggeser pusat, tepi tetap tertutup", () => {
  const r = placeRect(621, 339, { ...NO_EDIT, zoom: 2, px: 1 });
  const dw = 621 * r.s;
  assert.ok(Math.abs(r.s / placeRect(621, 339, NO_EDIT).s - 2) < 1e-9, "skala dua kali");
  assert.ok(Math.abs(r.cx - (640 + (dw - 1280) / 2)) < 1e-9, `cx ${r.cx}`);
  // Geser tidak boleh membuka celah di tepi kiri: tepi kiri gambar tidak melewati 0.
  assert.ok(r.cx - dw / 2 <= 0 + 1e-9, "tepi kiri tertutup");
});

test("levelsFromHistogram membuang 0,5% ujung dan tidak melebarkan gambar yang rata", () => {
  const hist = new Array(256).fill(0);
  for (let v = 50; v <= 200; v++) hist[v] = 10;
  const { lo, hi } = levelsFromHistogram(hist);
  assert.ok(lo >= 49 && lo <= 52, `lo ${lo}`);
  assert.ok(hi >= 198 && hi <= 200, `hi ${hi}`);

  const flat = new Array(256).fill(0);
  flat[120] = 500;
  assert.deepEqual(levelsFromHistogram(flat), { lo: 0, hi: 255 });
});

test("enhanceRgba melebarkan rentang gelap-terang dan menjaga warna", () => {
  const w = 8, h = 8;
  const d = new Uint8ClampedArray(w * h * 4);
  for (let p = 0; p < w * h; p++) {
    const v = 100 + (p % 40); // rentang sempit 100..139
    d[p * 4] = v;
    d[p * 4 + 1] = v;
    d[p * 4 + 2] = v;
    d[p * 4 + 3] = 255;
  }
  enhanceRgba(d, w, h);
  let min = 255, max = 0;
  for (let p = 0; p < w * h; p++) { min = Math.min(min, d[p * 4]); max = Math.max(max, d[p * 4]); }
  assert.ok(min <= 10 && max >= 245, `rentang ${min}..${max}`);
  for (let p = 0; p < w * h; p++) assert.equal(d[p * 4 + 3], 255, "alpha tidak berubah");
});

test("enhanceRgba menjaga arah warna: merah tetap lebih merah", () => {
  const w = 6, h = 6;
  const d = new Uint8ClampedArray(w * h * 4);
  for (let p = 0; p < w * h; p++) {
    d[p * 4] = 180; d[p * 4 + 1] = 90; d[p * 4 + 2] = 60; d[p * 4 + 3] = 255;
  }
  enhanceRgba(d, w, h);
  const i = (2 * w + 2) * 4;
  assert.ok(d[i] > d[i + 1] && d[i + 1] > d[i + 2], `${d[i]},${d[i + 1]},${d[i + 2]}`);
});
