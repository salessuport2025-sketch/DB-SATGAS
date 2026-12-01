import { test } from "node:test";
import assert from "node:assert/strict";
import { OUT_W, OUT_H, coverRect, levelsFromHistogram, enhanceRgba } from "../js/photo-auto.js";

test("keluaran 16:9 1280x720", () => {
  assert.equal(OUT_W, 1280);
  assert.equal(OUT_H, 720);
});

test("coverRect memusatkan gambar dan menutup seluruh kotak 16:9", () => {
  // Gambar contoh sekitar 621x339 (hampir 16:9): tinggi pas, lebar dipotong di kiri dan kanan.
  const r = coverRect(621, 339);
  assert.ok(Math.abs(r.dh - 720) < 1e-9, JSON.stringify(r));
  assert.ok(r.dw >= 1280, JSON.stringify(r));
  assert.ok(Math.abs(r.dx - (1280 - r.dw) / 2) < 1e-9, "dx di tengah");
  assert.ok(Math.abs(r.dy) < 1e-9, "dy nol");
});

test("coverRect untuk foto portrait 3:4 memotong tinggi dari tengah", () => {
  const r = coverRect(3000, 4000);
  assert.ok(Math.abs(r.dw - 1280) < 1e-9, JSON.stringify(r));
  assert.ok(r.dh >= 720, JSON.stringify(r));
  assert.ok(Math.abs(r.dy - (720 - r.dh) / 2) < 1e-9, "dy di tengah");
  assert.equal(r.dx, 0);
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
