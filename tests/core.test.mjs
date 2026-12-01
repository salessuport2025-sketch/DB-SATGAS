import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizePoints, safeUrl, pageOf } from "../js/core.js";

test("safeUrl hanya menerima http dan https", () => {
  assert.equal(safeUrl("https://a.id/x.jpg"), "https://a.id/x.jpg");
  assert.equal(safeUrl("javascript:alert(1)"), null);
  assert.equal(safeUrl("data:text/html,x"), null);
  assert.equal(safeUrl(""), null);
  assert.equal(safeUrl(null), null);
});

test("normalizePoints tetap menyimpan titik tanpa koordinat, dengan lat/lng null", () => {
  const out = normalizePoints([
    { titik: "A", lat: "-6.2", lng: 106.8, areas: { pra_ops: ["https://x/1.jpg", "javascript:x"] } },
    { titik: "B", lat: null, lng: 106.8 },
    { titik: "C", lat: 200, lng: 10 },
    null,
  ]);
  assert.equal(out.length, 3);
  assert.equal(out[0].lat, -6.2);
  assert.deepEqual(out[0].areas.pra_ops, ["https://x/1.jpg"]);
  assert.deepEqual(out[0].areas.tenda, []);
  assert.equal(out[1].lat, null);
  assert.equal(out[2].lat, null);
  assert.equal(normalizePoints("bukan array").length, 0);
});

test("pageOf membagi 6 per halaman dan menjepit nomor halaman", () => {
  const items = Array.from({ length: 13 }, (_, i) => i);
  assert.equal(pageOf(items, 1).items.length, 6);
  assert.equal(pageOf(items, 3).items.length, 1);
  assert.equal(pageOf(items, 3).pages, 3);
  assert.equal(pageOf(items, 99).page, 3);
  assert.equal(pageOf([], 1).pages, 1);
});

test("path relatif dan file mock diterima kalau base http", () => {
  const out = normalizePoints([{ titik: "M", lat: 1, lng: 2, snapshot_url: "mock/img/a.svg" }], "http://localhost:8080/index.html");
  assert.equal(out[0].snapshot, "http://localhost:8080/mock/img/a.svg");
});
