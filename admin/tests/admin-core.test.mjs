// Jalankan: node --test tests/admin-core.test.mjs  (dari folder admin/)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import core from '../js/admin.js';

const items = [
  { id: 'a', modular: 'Modular B', titik: '2', kategori: 'Pra Ops (Terra, Commisioning)', status: 'diterima', created_at: '2026-11-01T10:00:00' },
  { id: 'b', modular: 'Modular B', titik: '2', kategori: 'Pra Ops (Terra, Commisioning)', status: '', created_at: '2026-11-02T10:00:00' },
  { id: 'c', modular: 'Modular A', titik: '1', kategori: 'Modular', status: 'diterima', created_at: '2026-11-03T10:00:00' },
  { id: 'd', modular: 'Modular A', titik: '1', kategori: 'Kategori Asing', status: 'diterima', created_at: '2026-11-04T10:00:00' },
];

test('groupRows menghitung submisi dan foto Diterima per kategori, urut modular lalu titik', () => {
  const rows = core.groupRows(items);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].modular, 'Modular A');
  assert.equal(rows[0].submisi, 2);
  assert.equal(rows[0].diterima['Modular'], 1);
  assert.equal(rows[0].diterima['Pra Ops (Terra, Commisioning)'], 0);
  assert.equal(rows[1].submisi, 2);
  assert.equal(rows[1].diterima['Pra Ops (Terra, Commisioning)'], 1);
});

test('groupRows tidak crash untuk kategori yang tidak dikenal', () => {
  const rows = core.groupRows([{ id: 'x', modular: 'M', titik: 'T', kategori: 'Ngawur', status: 'diterima' }]);
  assert.equal(rows[0].submisi, 1);
  assert.ok(!('Ngawur' in rows[0].diterima));
});

test('filterRows mencari tanpa membedakan huruf besar', () => {
  const rows = core.groupRows(items);
  assert.equal(core.filterRows(rows, 'modular b').length, 1);
  assert.equal(core.filterRows(rows, '  ').length, 2);
});

test('paginate membatasi halaman di luar jangkauan', () => {
  const rows = Array.from({ length: 60 }, (_, i) => i);
  const pg = core.paginate(rows, 99, 25);
  assert.equal(pg.pages, 3);
  assert.equal(pg.page, 3);
  assert.equal(pg.rows.length, 10);
  assert.equal(core.paginate([], 1, 25).pages, 1);
});

test('fmtDate memakai dd/mm/yyyy dan "-" untuk tanggal rusak', () => {
  assert.equal(core.fmtDate('2026-11-05T10:00:00'), '05/11/2026');
  assert.equal(core.fmtDate('bukan tanggal'), '-');
});

test('safeImgUrl menolak javascript: dan data:, menerima https dan path relatif', () => {
  assert.equal(core.safeImgUrl('javascript:alert(1)'), '');
  assert.equal(core.safeImgUrl('data:image/png;base64,AAAA'), '');
  assert.equal(core.safeImgUrl(''), '');
  assert.equal(core.safeImgUrl('https://contoh.invalid/a.jpg'), 'https://contoh.invalid/a.jpg');
  assert.equal(core.safeImgUrl('mock/foto/a.svg'), 'mock/foto/a.svg');
});

test('normalize menerima array atau { items } dan mengubah kunci kategori ke label', () => {
  assert.deepEqual(core.normalize([1]), [1]);
  assert.deepEqual(core.normalize({ items: [2] }), [2]);
  assert.deepEqual(core.normalize({ error: 'x' }), []);
  const [a, b] = core.normalize([{ kategori: 'pra_ops' }, { kategori: 'Tenda Kemasan' }]);
  assert.equal(a.kategori, 'Pra Ops (Terra, Commisioning)');
  assert.equal(b.kategori, 'Tenda Kemasan');
  const rows = core.groupRows(core.normalize([{ modular: 'M', titik: 'T', kategori: 'istirahat', status: 'diterima' }]));
  assert.equal(rows[0].diterima['Tempat Istirahat (Tenda/Kontainer/Kontrakan)'], 1);
});

test('mainOf: pilihan admin yang belum Diterima tetap utama, Diterima mengalahkannya, yang ditolak tidak pernah utama', () => {
  const f = (id, created, status = '') => ({ id, kategori: 'Modular', link: 'L' + id, created_at: created, status });
  const items = [f('2', '2026-11-02'), f('1', '2026-11-01')];
  assert.equal(core.mainOf(items, 'Modular', '').id, '1', 'tanpa pilihan: foto pertama yang diunggah');
  assert.equal(core.mainOf(items, 'Modular', 'L2').id, '2', 'pilihan admin dipakai');
  assert.equal(core.mainOf([f('1', '2026-11-01', 'diterima'), f('2', '2026-11-02')], 'Modular', 'L2').id, '1', 'Diterima menang');
  assert.equal(core.mainOf([f('1', '2026-11-01', 'ditolak')], 'Modular', 'L1'), null, 'ditolak tidak jadi utama');
  assert.equal(core.mainOf([f('1', '2026-11-01')], 'Tenda Kemasan', 'L1'), null, 'kategori lain tidak dihitung');
});

test('catAllState: Pilih Semua penuh, sebagian, atau kosong sesuai kategori yang dicentang', () => {
  assert.deepEqual(core.catAllState(6, 6), { checked: true, indeterminate: false });
  assert.deepEqual(core.catAllState(2, 6), { checked: false, indeterminate: true });
  assert.deepEqual(core.catAllState(0, 6), { checked: false, indeterminate: false });
  assert.deepEqual(core.catAllState(0, 0), { checked: false, indeterminate: false });
});

test('defaultDiterima: foto pertama tiap kategori yang belum punya Diterima', () => {
  const items = [
    { id: 'a', kategori: 'Modular', link: 'La', created_at: '2026-11-02', status: '' },
    { id: 'b', kategori: 'Modular', link: 'Lb', created_at: '2026-11-01', status: '' },
    { id: 'c', kategori: 'Tenda Kemasan', link: 'Lc', created_at: '2026-11-03', status: 'diterima' },
    { id: 'd', kategori: 'Equipment Pendukung', link: 'Ld', created_at: '2026-11-04', status: 'ditolak' },
  ];
  assert.deepEqual(core.defaultDiterima(items).map((x) => x.id), ['b']);
});

test('allRows menambahkan SPBU tanpa submisi dengan angka nol', () => {
  const rows = core.allRows(items, [{ modular: 'Modular A', titik: '1' }, { modular: 'Modular Z', titik: '9' }]);
  assert.equal(rows.length, 3, 'dua SPBU lama, satu baru');
  const z = rows.find((r) => r.titik === '9');
  assert.equal(z.submisi, 0);
  assert.equal(z.ada['Modular'], 0);
  assert.equal(rows.find((r) => r.titik === '1').submisi, 2, 'titik yang sudah ada tidak digandakan');
});

test('galleryItems memfilter region, kategori, dan titik; foto pertama upload urut duluan', () => {
  const locs = [
    { modular: 'Modular A', titik: 'KM 10 A', mor: 'MOR I' },
    { modular: 'Modular B', titik: '2', mor: 'MOR II' },
  ];
  const f = (id, modular, titik, kategori, created, link = 'L' + id) => ({ id, modular, titik, kategori, created_at: created, link, foto_url: link, status: '' });
  const items = [
    f('2', 'Modular A', 'KM 10 A', 'Modular', '2026-11-02'),
    f('1', 'Modular A', 'KM 10 A', 'Modular', '2026-11-01'),
    f('3', 'Modular A', 'KM 10 A', 'Tenda Kemasan', '2026-11-03'),
    f('4', 'Modular B', '2', 'Modular', '2026-11-04'),
    f('5', 'Modular B', '2', 'Modular', '2026-11-05', ''),
  ];
  assert.deepEqual(core.galleryItems(items, locs, { q: 'km 10 a' }).map((x) => x.id), ['1', '2', '3']);
  assert.deepEqual(core.galleryItems(items, locs, { region: 'MOR II' }).map((x) => x.id), ['4']);
  assert.deepEqual(core.galleryItems(items, locs, { kategori: 'Modular' }).map((x) => x.id), ['1', '2', '4']);
  assert.equal(core.galleryItems(items, locs, {}).length, 4, 'foto tanpa link dibuang');
  assert.deepEqual(core.regionNames(locs), ['MOR I', 'MOR II']);
});
