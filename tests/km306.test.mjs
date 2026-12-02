import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildKm306Html, esc } from '../js/km306.js';
import { CATEGORIES, mainPhoto, normalizePoints } from '../js/core.js';

const pt = (over = {}) => ({
  modular: 'Modular A', titik: 'KM 306 B', mor: 'MOR I', maps: '', areas: {}, terpilih: {}, ...over,
});

test('setiap SPBU jadi satu halaman dengan enam kotak kategori', () => {
  const html = buildKm306Html([pt(), pt({ titik: 'KM 2' })], {});
  assert.equal((html.match(/<section class="page">/g) || []).length, 2);
  assert.equal((html.match(/class="cell"/g) || []).length, CATEGORIES.length * 2);
  assert.match(html, /<h1 class="title">KM 306 B<\/h1>/);
  assert.doesNotMatch(html, /KM 306 B KM 306 B/);
  assert.match(html, /Danantara/);
  assert.match(html, /Pertamina Retail/);
  assert.match(html, /www\.pertaminaretail\.com/);
  assert.doesNotMatch(html, /Dicetak/);
});

test('foto utama dari pilihan admin dipakai, lalu foto diterima, lalu kotak kosong', () => {
  const p = pt({
    terpilih: { modular: 'https://ex.test/pilih.jpg' },
    areas: {
      modular: [{ url: 'https://ex.test/lain.jpg', diterima: false }],
      pra_ops: [{ url: 'https://ex.test/acc.jpg', diterima: true }, { url: 'https://ex.test/x.jpg', diterima: false }],
    },
  });
  assert.equal(mainPhoto(p, 'modular'), 'https://ex.test/pilih.jpg');
  assert.equal(mainPhoto(p, 'pra_ops'), 'https://ex.test/acc.jpg');
  assert.equal(mainPhoto(p, 'tenda'), null);
  const html = buildKm306Html([p]);
  assert.match(html, /src="https:\/\/ex\.test\/pilih\.jpg"/);
  assert.match(html, /src="https:\/\/ex\.test\/acc\.jpg"/);
  assert.match(html, /Belum ada dokumentasi/);
});

test('teks dari data di-escape, tidak bisa menyisipkan markup', () => {
  const html = buildKm306Html([pt({ titik: '<script>alert(1)</script>' })]);
  assert.ok(!html.includes('<script>alert(1)</script>'));
  assert.equal(esc('a&b "c" <d>'), 'a&amp;b &quot;c&quot; &lt;d&gt;');
});

test('normalizePoints menyimpan foto utama per kategori dan membuang URL tidak aman', () => {
  const [out] = normalizePoints([{ modular: 'A', titik: 'KM 1', terpilih: { modular: 'https://ok.test/a.jpg', tenda: 'javascript:alert(1)' } }], 'https://app.test/');
  assert.equal(out.terpilih.modular, 'https://ok.test/a.jpg');
  assert.equal(out.terpilih.tenda, null);
  assert.equal(out.terpilih.pra_ops, null);
});
