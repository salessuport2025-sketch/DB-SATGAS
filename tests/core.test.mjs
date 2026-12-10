import { test } from "node:test";
import assert from "node:assert/strict";
import { galleryCards, morNames, inMor, inKategori, progressByCategory, progressByMor, normalizePoints, safeUrl, pageOf, completeness, hasPhotosIn, sortPoints, searchPoints, spbuUrl, spbuFromSearch, findSpbu, pointLabel, findPoint, CATEGORIES, driveFullUrl, canTakeMapFocus, mapKeyAction } from "../js/core.js";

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
  assert.deepEqual(out[0].areas.pra_ops, [{ url: "https://x/1.jpg", diterima: false }]);
  assert.deepEqual(out[0].areas.tenda, []);
  assert.equal(out[1].lat, null);
  assert.equal(out[2].lat, null);
  assert.equal(normalizePoints("bukan array").length, 0);
});

test("normalizePoints membawa MOR, kategori, dan jumlah Modular/Tenda, dan null kalau kosong", () => {
  const [a, b] = normalizePoints([
    { titik: "A", mor: "MOR III", kategori: "2. Modular+T.Kemasan", jumlah_modular: 1, jumlah_tenda: 0 },
    { titik: "B" },
  ]);
  assert.equal(a.mor, "MOR III");
  assert.equal(a.kategori, "2. Modular+T.Kemasan");
  assert.equal(a.jumlahModular, 1);
  assert.equal(a.jumlahTenda, 0);
  assert.equal(b.mor, "");
  assert.equal(b.jumlahModular, null);
  assert.equal(b.jumlahTenda, null);
});

test("normalizePoints menandai foto Diterima dan Menunggu dari objek { url, status }", () => {
  const [a] = normalizePoints([
    { titik: "A", areas: { pra_ops: [{ url: "https://x/1.jpg", status: "diterima" }, { url: "https://x/2.jpg", status: "menunggu" }] } },
  ]);
  assert.deepEqual(a.areas.pra_ops, [
    { url: "https://x/1.jpg", diterima: true },
    { url: "https://x/2.jpg", diterima: false },
  ]);
});

test("pageOf membagi 12 per halaman dan menjepit nomor halaman", () => {
  const items = Array.from({ length: 25 }, (_, i) => i);
  assert.equal(pageOf(items, 1).items.length, 12);
  assert.equal(pageOf(items, 3).items.length, 1);
  assert.equal(pageOf(items, 3).pages, 3);
  assert.equal(pageOf(items, 99).page, 3);
  assert.equal(pageOf([], 1).pages, 1);
});

test("path relatif dan file mock diterima kalau base http", () => {
  const out = normalizePoints([{ titik: "M", lat: 1, lng: 2, snapshot_url: "mock/img/a.svg" }], "http://localhost:8080/index.html");
  assert.equal(out[0].snapshot, "http://localhost:8080/mock/img/a.svg");
});

const pt = (modular, titik, areas = {}) => ({
  modular, titik, maps: null, lat: null, lng: null, snapshot: null,
  areas: { pra_ops: [], modular: [], tenda: [], istirahat: [], branding: [], equipment: [], ...areas },
});

test("completeness: 0 kategori = none, 6 kategori = full, sebagian = partial", () => {
  assert.deepEqual(completeness(pt("M", "A")), { filled: 0, total: 6, level: "none" });
  assert.equal(completeness(pt("M", "A", { tenda: ["u"] })).level, "partial");
  const full = Object.fromEntries(CATEGORIES.map(([k]) => [k, ["u"]]));
  assert.deepEqual(completeness(pt("M", "A", full)), { filled: 6, total: 6, level: "full" });
});

test("hasPhotosIn: kategori kosong meloloskan semua titik", () => {
  const p = pt("M", "A", { tenda: ["u"] });
  assert.equal(hasPhotosIn(p, ""), true);
  assert.equal(hasPhotosIn(p, "tenda"), true);
  assert.equal(hasPhotosIn(p, "pra_ops"), false);
});

test("sortPoints mengurutkan modular lalu titik tanpa mengubah array asli", () => {
  const input = [pt("B", "2"), pt("A", "10"), pt("A", "9")];
  const out = sortPoints(input).map((p) => `${p.modular}${p.titik}`);
  assert.deepEqual(out, ["A9", "A10", "B2"]);
  assert.equal(input[0].modular, "B");
});

test("searchPoints mencari semua kata di modular dan titik, tanpa huruf besar/kecil", () => {
  const list = [pt("Sumut 1", "KM 41 Binjai"), pt("Riau", "Dumai Center")];
  assert.equal(searchPoints(list, "").length, 2);
  assert.equal(searchPoints(list, "  binjai  ").length, 1);
  assert.equal(searchPoints(list, "sumut dumai").length, 0);
  assert.equal(searchPoints(list, "RIAU").length, 1);
});

test("spbuUrl dan spbuFromSearch saling cocok, dan findSpbu mencocokkan titik dan modular tanpa huruf besar/kecil", () => {
  const p = { modular: "Sumut 1", titik: "KM 41 B" };
  const url = spbuUrl(p);
  assert.equal(url, "/?spbu=KM+41+B&modular=Sumut+1");
  assert.deepEqual(spbuFromSearch(url.slice(1)), { titik: "KM 41 B", modular: "Sumut 1" });
  assert.equal(spbuFromSearch("?modular=Sumut+1"), null);
  const list = [{ modular: "Riau 1", titik: "KM 41 B" }, p];
  assert.equal(findSpbu(list, { titik: "km 41 b", modular: "SUMUT 1" }), p);
  assert.equal(findSpbu(list, { titik: "KM 41 B", modular: "" }), list[0]);
  assert.equal(findSpbu(list, { titik: "KM 99", modular: "" }), null);
  assert.equal(findSpbu(list, null), null);
});

test("findPoint: label persis dulu, lalu cocok sebagian di Lokasi Modular atau Titik", () => {
  const list = sortPoints([pt("Sumut 1", "KM 10 A"), pt("Riau 1", "KM 82 B"), pt("Sumut 2", "KM 41 B")]);
  assert.equal(pointLabel(list[1]), "KM 10 A · Sumut 1");
  assert.equal(findPoint(list, "KM 10 A · Sumut 1").titik, "KM 10 A");
  assert.equal(findPoint(list, "sumut 2").titik, "KM 41 B");
  assert.equal(findPoint(list, "km 82").modular, "Riau 1");
  assert.equal(findPoint(list, "  "), null);
  assert.equal(findPoint(list, "tidak ada"), null);
  const two = sortPoints([pt("Aceh 1", "KM 29 B"), pt("Aceh 1", "KM 2 B")]);
  assert.equal(findPoint(two, "KM 2 B").titik, "KM 2 B", "titik persis menang atas sebagian");
});

test("driveFullUrl mengubah thumbnail Drive jadi file asli, selain itu kosong", () => {
  assert.equal(driveFullUrl("https://drive.google.com/thumbnail?id=abc_1-2&sz=w1000"), "https://drive.google.com/uc?export=view&id=abc_1-2");
  assert.equal(driveFullUrl("https://x.id/a.jpg"), "");
  assert.equal(driveFullUrl(null), "");
});

test("progressByMor: target titik x 6, progress kategori terisi, jumlah foto boleh lebih dari satu per kategori", () => {
  const a = pt("M1", "A", { pra_ops: ["x", "y"], modular: ["z"] });
  const b = pt("M1", "B");
  const c = pt("M2", "C", { equipment: ["w"] });
  a.mor = "MOR I"; b.mor = "MOR I"; c.mor = "MOR II";
  const rows = progressByMor([a, b, c]);
  assert.deepEqual(rows.map((r) => r.mor), ["MOR I", "MOR II"]);
  assert.equal(rows[0].target, 12);
  assert.equal(rows[0].filled, 2);
  assert.equal(rows[0].photos, 3);
  assert.equal(rows[0].pct, 17);
  assert.equal(rows[1].target, 6);
  assert.equal(rows[1].filled, 1);
  assert.equal(rows[1].pct, 17);
});

test("morNames, inMor, progressByCategory: filter per MOR dan progress per kategori", () => {
  const a = pt("M1", "A", { modular: ["x"] }); a.mor = "MOR I";
  const b = pt("M2", "B", { modular: ["y", "z"] }); b.mor = "MOR II";
  const c = pt("M3", "C"); c.mor = "";
  assert.deepEqual(morNames([a, b, c]), ["MOR I", "MOR II"]);
  assert.equal(inMor(a, ""), true);
  assert.equal(inMor(a, "MOR I"), true);
  assert.equal(inMor(b, "MOR I"), false);
  const cat = progressByCategory([a, b]).find((r) => r.key === "modular");
  assert.deepEqual([cat.filled, cat.target, cat.photos, cat.pct], [2, 2, 3, 100]);
});

test("canTakeMapFocus: peta tidak merebut fokus dari kolom isian", () => {
  assert.equal(canTakeMapFocus({ tagName: "BODY" }), true);
  assert.equal(canTakeMapFocus({ tagName: "BUTTON" }), true);
  assert.equal(canTakeMapFocus({ tagName: "INPUT" }), false);
  assert.equal(canTakeMapFocus({ tagName: "TEXTAREA" }), false);
  assert.equal(canTakeMapFocus({ tagName: "DIV", isContentEditable: true }), false);
});

test("mapKeyAction: +/- dan keypad jadi zoom, panah jadi geser", () => {
  assert.deepEqual(mapKeyAction("+", "Equal"), { zoom: 1 });
  assert.deepEqual(mapKeyAction("=", "Equal"), { zoom: 1 });
  assert.deepEqual(mapKeyAction("+", "NumpadAdd"), { zoom: 1 });
  assert.deepEqual(mapKeyAction("Add", "NumpadAdd"), { zoom: 1 });
  assert.deepEqual(mapKeyAction("-", "Minus"), { zoom: -1 });
  assert.deepEqual(mapKeyAction("Subtract", "NumpadSubtract"), { zoom: -1 });
  assert.deepEqual(mapKeyAction("ArrowLeft", "ArrowLeft"), { pan: [-1, 0] });
  assert.deepEqual(mapKeyAction("a", "KeyA"), null);
});

test("inKategori: tanpa kategori terpilih tidak ada yang lolos; sudah = ada foto di salah satu kategori terpilih; belum = tidak ada sama sekali", () => {
  const p = { areas: { modular: ["https://x/1.jpg"], tenda: [] } };
  assert.equal(inKategori(p, [], ""), false);
  assert.equal(inKategori(p, ["tenda"], ""), true);
  assert.equal(inKategori(p, ["modular"], "sudah"), true);
  assert.equal(inKategori(p, ["tenda"], "sudah"), false);
  assert.equal(inKategori(p, ["tenda", "modular"], "sudah"), true);
  assert.equal(inKategori(p, ["tenda"], "belum"), true);
  assert.equal(inKategori(p, ["modular"], "belum"), false);
  assert.equal(inKategori({}, ["modular"], "belum"), true);
  assert.equal(inKategori({}, ["modular"], "sudah"), false);
  assert.deepEqual(completeness(p, ["modular", "tenda"]), { filled: 1, total: 2, level: "partial" });
});

test('galleryCards hanya memberi kategori dan MOR yang dicentang, urut titik', () => {
  const pts = [
    { ...pt('M', 'A', { modular: [{ url: 'u1' }] }), mor: 'MOR I' },
    { ...pt('M', 'B', { modular: [{ url: 'u2' }], tenda: [{ url: 'u3' }] }), mor: 'MOR II' },
  ];
  const all = new Set(CATEGORIES.map(([k]) => k));
  assert.deepEqual(galleryCards(pts, all, new Set(['MOR I', 'MOR II'])).map((x) => x.cap), ['Modular - A', 'Modular - B', 'Tenda Kemasan - B']);
  assert.deepEqual(galleryCards(pts, new Set(['tenda']), new Set(['MOR I', 'MOR II'])).map((x) => x.cap), ['Tenda Kemasan - B']);
  assert.deepEqual(galleryCards(pts, all, new Set(['MOR II'])).map((x) => x.cap), ['Modular - B', 'Tenda Kemasan - B']);
  assert.deepEqual(galleryCards(pts, all, new Set()), []);
});

test("modular dan tenda otomatis selesai jika jumlah WS 0", async () => {
  const { autoDone, isFilled, completeness, progressByCategory } = await import("../js/core.js");
  const base = { areas: { modular: [], tenda: [] }, jumlahModular: 0, jumlahTenda: null };
  assert.equal(autoDone(base, "modular"), true);
  assert.equal(autoDone(base, "tenda"), false);
  assert.equal(isFilled(base, "modular"), true);
  assert.equal(completeness({ ...base, jumlahTenda: 0 }).filled, 2);
  const cat = progressByCategory([base]).find((r) => r.key === "modular");
  assert.equal(cat.filled, 1);
});
