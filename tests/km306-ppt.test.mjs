import { test } from "node:test";
import assert from "node:assert/strict";
import { buildKm306Pptx, fitBox } from "../js/km306-ppt.js";
import { CATEGORIES } from "../js/core.js";

// Pengganti PptxGenJS: mencatat slide dan objek yang dibuat, tanpa membuat file.
class FakePptx {
  slides = [];
  addSlide() { const s = { images: [], texts: [] }; this.slides.push(s); return { addImage: (o) => s.images.push(o), addText: (t, o) => s.texts.push({ t, ...o }) }; }
  defineLayout() {}
}
const loader = async (url) => (url.includes("gagal") ? null : { data: "data:image/png;base64,AA", w: 400, h: 200 });
const pt = (over = {}) => ({ modular: "A", titik: "KM 306 B", areas: {}, terpilih: {}, ...over });

test("fitBox memuat gambar di tengah kotak tanpa melewati batas", () => {
  assert.deepEqual(fitBox(200, 100, { x: 0, y: 0, w: 100, h: 100 }), { x: 0, y: 25, w: 100, h: 50 });
});

test("satu SPBU jadi satu slide: judul nama SPBU, enam kategori tanpa kurung, foto tiap kategori jadi gambar terpisah", async () => {
  const p = pt({ terpilih: { modular: "https://ok.test/a.jpg" }, areas: { pra_ops: [{ url: "https://ok.test/b.jpg", diterima: true }] } });
  const pptx = await buildKm306Pptx([p], { PptxGenJS: FakePptx, loader });
  assert.equal(pptx.slides.length, 1);
  const [s] = pptx.slides;
  assert.ok(s.texts.some((t) => t.t === "KM 306 B" && t.fontSize === 20));
  const labels = s.texts.filter((t) => t.fontSize === 10).map((t) => t.t);
  assert.deepEqual(labels, CATEGORIES.map(([, label]) => label.replace(/\s*\(.*\)$/, "")));
  assert.ok(labels.every((l) => !l.includes("(")));
  // Dua logo header + banner + logo call center, lalu satu gambar per kategori yang punya foto (2).
  assert.equal(s.images.length, 4 + 2);
  assert.equal(s.texts.filter((t) => t.t === "Belum ada dokumentasi").length, CATEGORIES.length - 2);
});

test("foto yang gagal dimuat jadi teks berlink, bukan gambar rusak", async () => {
  const p = pt({ terpilih: { tenda: "https://gagal.test/x.jpg" } });
  const [s] = (await buildKm306Pptx([p], { PptxGenJS: FakePptx, loader })).slides;
  const broken = s.texts.find((t) => t.t.startsWith("Foto gagal"));
  assert.deepEqual(broken.hyperlink, { url: "https://gagal.test/x.jpg" });
});
