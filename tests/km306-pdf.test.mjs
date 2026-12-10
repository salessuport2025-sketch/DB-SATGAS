import { test } from "node:test";
import assert from "node:assert/strict";
import { buildKm306Pdf, summaryStats, pdfName } from "../js/km306-pdf.js";
import { CATEGORIES, mainPhoto } from "../js/core.js";

// Pengganti jsPDF: mencatat halaman, teks, gambar dan tautan, tanpa membuat file.
class FakePdf {
  constructor(opts) { this.opts = opts; this.pages = 1; this.texts = []; this.images = []; this.links = []; }
  setProperties() {} setFont() {} setFontSize() {} setTextColor() {} setFillColor() {} rect() {}
  getImageProperties() { return { width: 200, height: 100 }; }
  addImage(data) { this.images.push(data); }
  text(t) { this.texts.push(String(t)); }
  link(x, y, w, h, o) { this.links.push(o.url); }
  addPage() { this.pages++; }
}
const loader = async (url) => (url.includes("gagal") ? null : url.includes("webp") ? { data: "data:image/webp;base64,AA", w: 4, h: 2 } : { data: "data:image/png;base64,AA", w: 400, h: 200 });
const pt = (over = {}) => ({ modular: "A", titik: "KM 306 B", areas: {}, terpilih: {}, ...over });
const full = (titik) => pt({ titik, areas: Object.fromEntries(CATEGORIES.map(([k]) => [k, [{ url: "https://ok.test/a.png", diterima: true }]])) });

test("PDF landscape: cover, ringkasan, lalu satu halaman per SPBU", async () => {
  const doc = await buildKm306Pdf([pt(), full("KM 2")], { jsPDF: FakePdf, title: "T", loader, now: new Date(2026, 11, 9) });
  assert.equal(doc.opts.orientation, "landscape");
  assert.equal(doc.pages, 4);
  assert.ok(doc.texts.includes("Dokumentasi Satgas"));
  assert.ok(doc.texts.includes("Tanggal: 9 Desember 2026"));
  assert.ok(!doc.texts.some((t) => t.includes("Cakupan") || t.startsWith("Area")));
  assert.ok(doc.texts.includes("Ringkasan"));
  assert.ok(doc.texts.includes("KM 2"));
  assert.ok(doc.texts.some((t) => t.includes("9 Desember 2026")));
});

test("ringkasan menghitung SPBU lengkap, sebagian, dan belum ada foto", () => {
  const partial = pt({ areas: { modular: [{ url: "https://ok.test/a.png", diterima: true }] } });
  assert.deepEqual(summaryStats([full("A"), partial, pt()]), { total: 3, full: 1, partial: 1, none: 1 });
});

test("foto gagal atau format tidak didukung jadi teks, dan foto gagal diberi tautan", async () => {
  const p = pt({ terpilih: { modular: "https://gagal.test/x.jpg", tenda: "https://webp.test/y.webp" } });
  const doc = await buildKm306Pdf([p], { jsPDF: FakePdf, loader });
  assert.equal(doc.texts.filter((t) => t.startsWith("Foto gagal")).length, 2);
  assert.deepEqual(doc.links, ["https://gagal.test/x.jpg", "https://webp.test/y.webp"]);
});

test("nama file PDF: Dokumentasi Satgas 2026-2027 dengan tanggal, tanpa garis miring", () => {
  assert.equal(pdfName(new Date(2026, 11, 9)), "Dokumentasi Satgas 2026-2027 - 9 Desember 2026");
  assert.ok(!pdfName().includes("/"));
});

test("foto yang belum diterima tetap dipakai kalau belum ada pilihan atau foto diterima", () => {
  const p = pt({ areas: { tenda: [{ url: "https://ok.test/menunggu.png", diterima: false }] } });
  assert.equal(mainPhoto(p, "tenda"), "https://ok.test/menunggu.png");
  assert.equal(mainPhoto(pt(), "tenda"), null);
  const ditolak = pt({ areas: { tenda: [{ url: "https://ok.test/tolak.png", ditolak: true }] } });
  assert.equal(mainPhoto(ditolak, "tenda"), null);
});

test("foto yang gagal dipasang ke PDF jadi tautan, PDF tetap jadi", async () => {
  class BrokenPdf extends FakePdf { addImage(data) { if (data.includes("BROKEN")) throw new Error("bad png"); super.addImage(data); } }
  const bad = async () => ({ data: "data:image/png;base64,BROKEN", w: 400, h: 200 });
  const p = pt({ terpilih: { modular: "https://ok.test/rusak.png" } });
  const doc = await buildKm306Pdf([p], { jsPDF: BrokenPdf, loader: bad });
  assert.equal(doc.pages, 3);
  assert.ok(doc.texts.includes("Foto gagal dimuat (buka link)"));
});
