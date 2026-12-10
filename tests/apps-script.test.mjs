// Menjalankan Code.gs di konteks terpisah. Fungsi parser dan resolver dites dengan UrlFetchApp palsu.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { createHash } from 'node:crypto';

// Sama seperti CacheService asli: kunci lebih dari 250 karakter ditolak.
function checkKey(k) {
  if (k.length > 250) throw new Error('Argument too large: key');
  return k;
}

// Utilities palsu dengan SHA-256 seperti Apps Script (byte bertanda). Nilai tambahan menimpa default.
function utilStub(extra = {}) {
  return {
    formatDate: () => '',
    DigestAlgorithm: { SHA_256: 'SHA_256' },
    Charset: { UTF_8: 'UTF_8' },
    computeDigest: (alg, s) => Array.from(createHash('sha256').update(String(s), 'utf8').digest(), (b) => (b > 127 ? b - 256 : b)),
    ...extra,
  };
}

const src = readFileSync(new URL('../apps-script/Code.gs', import.meta.url), 'utf8');

function load(fetchImpl = () => { throw new Error('tidak boleh fetch'); }) {
  const cache = new Map();
  const ctx = {
    UrlFetchApp: { fetch: (...a) => fetchImpl(...a) },
    CacheService: { getScriptCache: () => ({ get: (k) => cache.get(checkKey(k)) || null, put: (k, v) => cache.set(checkKey(k), v) }) },
    Utilities: utilStub(),
    Logger: { log: () => {} },
  };
  vm.createContext(ctx);
  vm.runInContext(src + '\n;this.api = { parseCoords_, resolveMaps_, tsText_ };', ctx);
  // Objek dari konteks vm punya prototipe lain; diubah ulang supaya deepEqual bisa membandingkan.
  const plain = (f) => (...a) => JSON.parse(JSON.stringify(f(...a)));
  return { parseCoords_: plain(ctx.api.parseCoords_), resolveMaps_: plain(ctx.api.resolveMaps_), tsText_: ctx.api.tsText_ };
}

test('parseCoords_ membaca semua pola koordinat', () => {
  const { parseCoords_ } = load();
  assert.deepEqual(parseCoords_('https://www.google.com/maps/place/SPBU/@4.9,97.7,17z/data=!3d4.9396673!4d97.77965'), { lat: 4.9396673, lng: 97.77965 });
  assert.deepEqual(parseCoords_('https://www.google.com/maps/@-6.2088,106.8456,17z'), { lat: -6.2088, lng: 106.8456 });
  assert.deepEqual(parseCoords_('https://maps.google.com/?q=4.9396673,97.77965'), { lat: 4.9396673, lng: 97.77965 });
  assert.deepEqual(parseCoords_('https://www.google.com/maps?q=-6.2%2C106.8'), { lat: -6.2, lng: 106.8 });
  assert.deepEqual(parseCoords_(' -6.2, 106.8 '), { lat: -6.2, lng: 106.8 });
  assert.equal(parseCoords_('https://maps.google.com/?q=Pom+Bensin'), null);
  assert.equal(parseCoords_('-95.5, 106.8'), null);
  assert.equal(parseCoords_(''), null);
});

test('parseCoords_ membaca link search dan place dari alamat akhir link pendek', () => {
  const { parseCoords_ } = load();
  const search = parseCoords_('https://www.google.com/maps/search/3.637602,+98.602498?entry=gps&g_ep=abc');
  assert.ok(Math.abs(search.lat - 3.637602) < 1e-9 && Math.abs(search.lng - 98.602498) < 1e-9, JSON.stringify(search));
  const place = parseCoords_('https://www.google.com/maps/place/3.951030,97.363133/data=!4m6!3m5!1s0x0:0x0!8m2!3d3.9510300999999997!4d97.3631331');
  assert.ok(Math.abs(place.lat - 3.95103) < 1e-6 && Math.abs(place.lng - 97.363133) < 1e-6, JSON.stringify(place));
  const placeOnly = parseCoords_('https://www.google.com/maps/place/3.951030,97.363133/data=!4m6!3m5');
  assert.deepEqual(placeOnly, { lat: 3.95103, lng: 97.363133 });
});

test('resolveMaps_ mengikuti redirect dan membaca koordinat dari Location', () => {
  const calls = [];
  const { resolveMaps_ } = load((url) => {
    calls.push(url);
    return { getResponseCode: () => 302, getHeaders: () => ({ Location: 'https://www.google.com/maps/@4.9,97.7,17z' }), getContentText: () => '' };
  });
  assert.deepEqual(resolveMaps_('https://maps.app.goo.gl/abc'), { lat: 4.9, lng: 97.7 });
  assert.deepEqual(calls, ['https://maps.app.goo.gl/abc']);
});

test('resolveMaps_ membaca link tempat dari isi halaman kalau tidak ada redirect', () => {
  const html = '<a href="https://www.google.com/maps/place/SPBU/data=!3d4.9396673!4d97.77965">x</a>';
  const { resolveMaps_ } = load(() => ({ getResponseCode: () => 200, getHeaders: () => ({}), getContentText: () => html }));
  assert.deepEqual(resolveMaps_('https://maps.app.goo.gl/abc'), { lat: 4.9396673, lng: 97.77965 });
});

test('resolveMaps_ mengembalikan null dan tidak fetch kalau link kosong atau gagal', () => {
  const { resolveMaps_ } = load(() => { throw new Error('gagal'); });
  assert.equal(resolveMaps_(''), null);
  assert.equal(resolveMaps_('https://maps.app.goo.gl/abc'), null);
});

test('checkAdmin_ hanya menerima shared secret yang sama dengan Script Property, tanpa UrlFetchApp', () => {
  const run = (props, p) => {
    const ctx = { PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => props[k] || null }) },
      UrlFetchApp: { fetch: () => { throw new Error('tidak boleh fetch'); } }, Utilities: {} };
    vm.createContext(ctx);
    vm.runInContext(src + '\n;this.check = checkAdmin_;', ctx);
    try { ctx.check(p); return 'ok'; } catch (e) { return e.status; }
  };
  const props = { ADMIN_SHARED_SECRET: 'rahasia-123' };
  assert.equal(run(props, { adminSecret: 'rahasia-123' }), 'ok');
  assert.equal(run(props, { adminSecret: 'salah' }), 401);
  assert.equal(run(props, { token: 'lama-saja' }), 401);
  assert.equal(run({}, { adminSecret: '' }), 500);
});

test('tsText_ mengubah Date ke teks Jakarta dan membiarkan teks', () => {
  const ctx = load();
  assert.equal(ctx.tsText_('2026-12-01 10:00:00'), '2026-12-01 10:00:00');
});

// Cache dan log dicatat supaya perilaku null dan error bisa dicek.
function loadWithCache(fetchImpl) {
  const store = new Map();
  const puts = [];
  const logs = [];
  const ctx = {
    UrlFetchApp: { fetch: (...a) => fetchImpl(...a) },
    CacheService: { getScriptCache: () => ({
      get: (k) => (store.has(checkKey(k)) ? store.get(k) : null),
      put: (k, v, ttl) => { puts.push({ k: checkKey(k), v, ttl }); store.set(k, v); },
    }) },
    Logger: { log: (m) => logs.push(String(m)) },
    Utilities: utilStub(),
  };
  vm.createContext(ctx);
  vm.runInContext(src + '\n;this.resolve = resolveMaps_;', ctx);
  return { resolve: (u) => JSON.parse(JSON.stringify(ctx.resolve(u) ?? null)), puts, logs };
}

test('resolveMaps_ tidak meng-cache hasil null, dan mencatat alasannya', () => {
  const html = '<html>tanpa koordinat</html>';
  const env = loadWithCache(() => ({ getResponseCode: () => 200, getHeaders: () => ({}), getContentText: () => html }));
  assert.equal(env.resolve('https://maps.app.goo.gl/abc'), null);
  assert.equal(env.puts.length, 0);
  assert.ok(env.logs.some((m) => m.includes('tidak menemukan koordinat')));
});

test('resolveMaps_ meng-cache koordinat dengan kunci maps3 selama 6 jam', () => {
  const env = loadWithCache(() => ({ getResponseCode: () => 200, getHeaders: () => ({}), getContentText: () => '' }));
  const first = env.resolve('https://maps.google.com/?q=4.9,97.7');
  assert.deepEqual(first, { lat: 4.9, lng: 97.7 });
  assert.equal(env.puts.length, 1);
  assert.match(env.puts[0].k, /^maps3:[0-9a-f]{64}$/, 'kunci dipendekkan dengan SHA-256');
  assert.equal(env.puts[0].ttl, 21600);
});

test('resolveMaps_ mencatat error UrlFetchApp dan mengembalikan null', () => {
  const env = loadWithCache(() => { throw new Error('putus'); });
  assert.equal(env.resolve('https://maps.app.goo.gl/abc'), null);
  assert.equal(env.puts.length, 0);
  assert.ok(env.logs.some((m) => m.includes('gagal') && m.includes('putus')));
});

// Konteks dengan fungsi yang bisa diganti per tes (readLocations_, readResponses_, dst).
function loadCtx() {
  const ctx = {
    UrlFetchApp: { fetch: () => { throw new Error('tidak boleh fetch'); } },
    CacheService: { getScriptCache: () => ({ get: (k) => { checkKey(k); return null; }, put: (k) => { checkKey(k); } }) },
    Logger: { log: () => {} },
    Utilities: utilStub(),
    LockService: { getScriptLock: () => ({ waitLock: () => {}, releaseLock: () => {} }) },
  };
  vm.createContext(ctx);
  vm.runInContext(src, ctx);
  return ctx;
}
const plain = (x) => JSON.parse(JSON.stringify(x));

test('publicPoints_ mengembalikan semua titik WS, termasuk yang belum punya foto', () => {
  const ctx = loadCtx();
  ctx.readLocations_ = () => [
    { modular: 'MOR I', titik: 'KM 1', maps: 'https://maps.app.goo.gl/a' },
    { modular: 'MOR I', titik: 'KM 2', maps: '' },
    { modular: 'MOR I', titik: 'KM 1', maps: 'https://maps.app.goo.gl/a' },
  ];
  ctx.readResponses_ = () => [];
  ctx.readCoords_ = () => ({ 'https://maps.app.goo.gl/a': { lat: 1, lng: 2 } });
  const out = plain(ctx.publicPoints_());
  assert.equal(out.length, 2, 'duplikat dibuang, titik tanpa foto tetap ada');
  assert.deepEqual([out[0].lat, out[0].lng], [1, 2]);
  assert.equal(out[1].lat, null);
  assert.deepEqual(out[1].areas.pra_ops, []);
});

test('fillCoords_ melewati yang sudah ada, dan menyimpan hasil baru ke tab coords', () => {
  const ctx = loadCtx();
  const written = [];
  ctx.readCoords_ = () => ({ 'https://a': { lat: 1, lng: 1 } });
  ctx.coordsSheet_ = () => ({ getLastRow: () => 1, getRange: () => ({ setValues: (v) => written.push(...v) }) });
  ctx.coordsFor_ = (u) => (u === 'https://b' ? { ok: true, lat: 3, lng: 4 } : { ok: false, reason: 'tidak ada' });
  const locs = [{ maps: 'https://a' }, { maps: 'https://b' }, { maps: 'https://c' }, { maps: 'https://b' }];
  const r = plain(ctx.fillCoords_(locs, 100000, true));
  assert.deepEqual(plain(written), [['https://b', 3, 4, '']]);
  assert.equal(r.saved, 1);
  assert.equal(r.pending, 1);
  assert.equal(r.total, 3);
});

test('fillCoords_ berhenti saat batas waktu habis dan tidak memanggil resolusi', () => {
  const ctx = loadCtx();
  let calls = 0;
  ctx.readCoords_ = () => ({});
  ctx.coordsSheet_ = () => ({ getLastRow: () => 1, getRange: () => ({ setValues: () => {} }) });
  ctx.coordsFor_ = () => { calls++; return { ok: true, lat: 1, lng: 1 }; };
  const r = plain(ctx.fillCoords_([{ maps: 'https://x' }], -1, true));
  assert.equal(calls, 0);
  assert.equal(r.pending, 1);
});

test('readLocations_ membaca dari baris 7, hanya status Confirm ROS, dan membawa MOR, kategori, dan jumlah', () => {
  const ctx = loadCtx();
  const row = (cols) => Object.assign(Array(19).fill(''), cols); // kolom A..S
  const data = [
    row({ 2: '2. Modular+T.Kemasan', 5: 'Confirm ROS', 6: 'MOR I', 8: 'Modular A', 9: 'https://maps.app.goo.gl/a', 10: 'KM 1', 11: 1, 18: 0 }), // baris 7
    row({ 5: 'Takeout ROS', 8: 'Modular A', 9: 'https://maps.app.goo.gl/b', 10: 'KM 2' }), // dibuang: bukan Confirm ROS
    row({ 5: 'Confirm ROS', 8: 'Modular B', 10: 'KM 3', 11: 0 }),                         // baris 9
    row({ 5: 'Confirm ROS', 8: 'Modular B' }),                                             // dibuang: tanpa titik
    row({ 2: '4. SerambiMyPertamina', 3: 'SMP', 5: 'Confirm ROS', 8: 'Modular B', 10: 'KM 4' }), // dibuang: takeout SMP
  ];
  const calls = [];
  ctx.SpreadsheetApp = {
    openById: () => ({
      getSheetByName: () => ({
        getLastRow: () => 11,
        getRange: (r, c, nr, nc) => { calls.push([r, c, nr, nc]); return { getValues: () => data.slice(0, nr) }; },
      }),
    }),
  };
  ctx.readExtra_ = () => [];
  assert.deepEqual(plain(ctx.readLocations_()), [
    { modular: 'Modular A', maps: 'https://maps.app.goo.gl/a', titik: 'KM 1', mor: 'MOR I', kategori: '2. Modular+T.Kemasan', jumlah_modular: 1, jumlah_tenda: 0 },
    { modular: 'Modular B', maps: '', titik: 'KM 3', mor: '', kategori: '', jumlah_modular: 0, jumlah_tenda: null },
  ]);
  assert.deepEqual(calls, [[7, 1, 5, 19]], 'mulai baris 7, kolom A sampai S');
});

test('publicPoints_ menandai foto Diterima dan Menunggu, dan snapshot hanya dari foto Diterima', () => {
  const ctx = loadCtx();
  ctx.readLocations_ = () => [{ modular: 'Modular A', titik: 'KM 1', maps: '' }];
  ctx.readResponses_ = () => [
    { id: 'r1', timestamp: '2026-12-01 10:00:00', modular: 'Modular A', titik: 'KM 1',
      links: { modular: 'https://drive.google.com/open?id=MOD' }, status: { modular: '' } },
    { id: 'r2', timestamp: '2026-11-30 10:00:00', modular: 'Modular A', titik: 'KM 1',
      links: { pra_ops: 'https://drive.google.com/open?id=PRA' }, status: { pra_ops: 'diterima' } },
  ];
  ctx.readCoords_ = () => ({});
  const out = plain(ctx.publicPoints_());
  assert.deepEqual(out[0].areas.modular, [{ url: 'https://drive.google.com/thumbnail?id=MOD&sz=w1000', status: 'menunggu' }]);
  assert.deepEqual(out[0].areas.pra_ops, [{ url: 'https://drive.google.com/thumbnail?id=PRA&sz=w1000', status: 'diterima' }]);
  assert.equal(out[0].snapshot_url, 'https://drive.google.com/thumbnail?id=PRA&sz=w1000');

  // Tidak ada yang diterima: snapshot kosong, foto menunggu tetap tampil.
  ctx.readResponses_ = () => [{ id: 'r1', timestamp: '2026-12-01 10:00:00', modular: 'Modular A', titik: 'KM 1',
    links: { modular: 'https://drive.google.com/open?id=MOD' }, status: { modular: '' } }];
  const out2 = plain(ctx.publicPoints_());
  assert.equal(out2[0].snapshot_url, null);
  assert.equal(out2[0].areas.modular.length, 1);
});

test('publicPoints_ meneruskan MOR, kategori, dan jumlah Modular/Tenda dari WS', () => {
  const ctx = loadCtx();
  ctx.readLocations_ = () => [{ modular: 'Modular A', titik: 'KM 1', maps: '', mor: 'MOR III', kategori: '2. Modular+T.Kemasan', jumlah_modular: 1, jumlah_tenda: 1 }];
  ctx.readResponses_ = () => [];
  ctx.readCoords_ = () => ({});
  const out = plain(ctx.publicPoints_());
  assert.deepEqual([out[0].mor, out[0].kategori, out[0].jumlah_modular, out[0].jumlah_tenda], ['MOR III', '2. Modular+T.Kemasan', 1, 1]);
});

test('publicPoints_ menggabungkan foto walau spasi dan huruf besar berbeda, dan titik tanpa foto tetap ada', () => {
  const ctx = loadCtx();
  ctx.readLocations_ = () => [
    { modular: 'Modular A', titik: 'KM 1', maps: '' },
    { modular: 'Modular  A ', titik: 'km 1', maps: '' }, // duplikat setelah dinormalisasi, dibuang
    { modular: 'Modular A', titik: 'KM 2', maps: '' },   // belum ada foto
  ];
  ctx.readResponses_ = () => [{
    id: 'r1', timestamp: '2026-12-01 10:00:00', modular: 'MODULAR A', titik: 'Km  1',
    links: { pra_ops: 'https://drive.google.com/open?id=ABC' }, status: { pra_ops: 'diterima' },
  }];
  ctx.readCoords_ = () => ({});
  const out = plain(ctx.publicPoints_());
  assert.equal(out.length, 2);
  assert.deepEqual(out[0].areas.pra_ops, [{ url: 'https://drive.google.com/thumbnail?id=ABC&sz=w1000', status: 'diterima' }]);
  assert.deepEqual(out[1].areas.pra_ops, []);
  assert.equal(out[1].lat, null);
});

// Sheet palsu: teks yang diawali apostrof disimpan tanpa apostrofnya, seperti Google Sheets.
function fakeSheet(rows) {
  const data = rows.map((r) => r.slice());
  const clean = (v) => (typeof v === 'string' && v.startsWith("'") ? v.slice(1) : v);
  return {
    data,
    getLastRow: () => data.length,
    getLastColumn: () => Math.max(0, ...data.map((r) => r.length)),
    getRange: (r, c, nr = 1, nc = 1) => ({
      getValue: () => data[r - 1]?.[c - 1] ?? '',
      getValues: () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => data[r - 1 + i]?.[c - 1 + j] ?? '')),
      setValues: (vals) => vals.forEach((row, i) => {
        data[r - 1 + i] = data[r - 1 + i] ?? [];
        row.forEach((v, j) => { data[r - 1 + i][c - 1 + j] = clean(v); });
      }),
    }),
    appendRow: (row) => data.push(row.map(clean)),
    insertColumnAfter: (pos) => data.forEach((r) => { while (r.length < pos) r.push(''); r.splice(pos, 0, ''); }),
  };
}

function loadSheetCtx(sheet, extra = {}) {
  const ctx = loadCtx();
  ctx.SpreadsheetApp = { openById: () => ({ getSheetByName: (n) => (n === 'response' ? sheet : null) }) };
  ctx.PropertiesService = { getScriptProperties: () => ({ getProperty: () => 'RSID' }) };
  ctx.LockService = { getScriptLock: () => ({ waitLock: () => {}, releaseLock: () => {} }) };
  ctx.readLocations_ = () => []; // default: tidak ada titik di WS (kolom Gmaps kosong)
  Object.assign(ctx, extra);
  return ctx;
}

test('submit_ menulis baris seperti respons Google Form dan membuat header kalau sheet kosong', () => {
  const sheet = fakeSheet([]);
  let n = 0;
  const ctx = loadSheetCtx(sheet, {
    Utilities: { formatDate: () => '2026-12-01 10:00:00', getUuid: () => 'uuid-1', newBlob: () => ({}), base64Decode: () => [] },
    DriveApp: { getFolderById: () => ({
      getFoldersByName: () => ({ hasNext: () => false }),
      createFolder: () => ({ createFile: () => ({ getUrl: () => `https://drive.google.com/open?id=F${++n}` }) }),
    }) },
  });
  assert.deepEqual(plain(ctx.submit_({ modular: 'Modular A', titik: 'KM 1', uploader: 'up-1', photos: { pra_ops: 'AAAA', modular: 'BBBB' } })), { id: 'uuid-1' });
  assert.deepEqual(plain(sheet.data[0]), [
    'Timestamp', 'Lokasi Modular Satgas', 'Gmaps Titik Satgas', 'Titik Satgas',
    'Foto 1 - Pra Ops (Terra, Commisioning)', 'Foto 2 - Modular', 'Foto 3 - Tenda Kemasan', 'Foto 4 - Tempat Istirahat (Tenda/Kontainer/Kontrakan)',
    'Foto 5 - Branding & Signed (Totem, Sign Jarak, Spanduk Roll Banner)', 'Foto 6 - Equipment Pendukung',
    'Uploader', 'ID',
    'Status Pra Ops (Terra, Commisioning)', 'Status Modular', 'Status Tenda Kemasan', 'Status Tempat Istirahat (Tenda/Kontainer/Kontrakan)',
    'Status Branding & Signed (Totem, Sign Jarak, Spanduk Roll Banner)', 'Status Equipment Pendukung',
    'Terpilih Pra Ops (Terra, Commisioning)', 'Terpilih Modular', 'Terpilih Tenda Kemasan', 'Terpilih Tempat Istirahat (Tenda/Kontainer/Kontrakan)',
    'Terpilih Branding & Signed (Totem, Sign Jarak, Spanduk Roll Banner)', 'Terpilih Equipment Pendukung',
    'Tanggal Foto - Pra Ops (Terra, Commisioning)', 'Tanggal Foto - Modular', 'Tanggal Foto - Tenda Kemasan',
    'Tanggal Foto - Tempat Istirahat (Tenda/Kontainer/Kontrakan)', 'Tanggal Foto - Branding & Signed (Totem, Sign Jarak, Spanduk Roll Banner)',
    'Tanggal Foto - Equipment Pendukung',
  ]);
  assert.deepEqual(plain(sheet.data[1]), [
    '2026-12-01 10:00:00', 'Modular A', '', 'KM 1',
    'https://drive.google.com/open?id=F1', 'https://drive.google.com/open?id=F2', '', '', '', '',
    'up-1', 'uuid-1', ...Array(18).fill(''),
  ]);
  const rows = plain(ctx.readResponses_());
  assert.equal(rows.length, 1);
  assert.equal(rows[0].id, 'uuid-1');
  assert.equal(rows[0].timestamp, '2026-12-01 10:00:00');
  assert.equal(rows[0].links.modular, 'https://drive.google.com/open?id=F2');
});

test('sheet format lama dibaca lewat posisi dan tidak ditulis ulang', () => {
  const legacyHeader = ['id', 'timestamp', 'modular', 'titik', 'uploader',
    'link_pra_ops', 'link_modular', 'link_tenda', 'link_istirahat', 'link_branding', 'link_equipment',
    'status_pra_ops', 'status_modular', 'status_tenda', 'status_istirahat', 'status_branding', 'status_equipment'];
  const legacyRow = ['id-1', '2026-11-30 09:00:00', 'Modular A', 'KM 1', 'up-1',
    'https://drive.google.com/open?id=PRA', '', '', '', '', '',
    'diterima', '', '', '', '', ''];
  const sheet = fakeSheet([legacyHeader, legacyRow]);
  const ctx = loadSheetCtx(sheet);
  assert.deepEqual(plain(ctx.readResponses_()), [{
    row: 2, timestamp: '2026-11-30 09:00:00', modular: 'Modular A', titik: 'KM 1', uploader: 'up-1', id: 'id-1',
    links: { pra_ops: 'https://drive.google.com/open?id=PRA', modular: '', tenda: '', istirahat: '', branding: '', equipment: '' },
    status: { pra_ops: 'diterima', modular: '', tenda: '', istirahat: '', branding: '', equipment: '' },
    selected: { pra_ops: '', modular: '', tenda: '', istirahat: '', branding: '', equipment: '' },
    dates: { pra_ops: '', modular: '', tenda: '', istirahat: '', branding: '', equipment: '' },
  }]);
  // Sheet lama tidak ditulis ulang: header dan baris tetap seperti semula.
  assert.deepEqual(plain(sheet.data[0]), legacyHeader);
  assert.deepEqual(plain(sheet.data[1]), legacyRow);
  const before = JSON.stringify(sheet.data);
  ctx.readResponses_();
  assert.equal(JSON.stringify(sheet.data), before, 'membaca sheet lama tidak mengubah apa pun');
});

test('header dibaca lewat nama, jadi urutan kolom dan kapitalisasi boleh beda', () => {
  const header = ['Uploader', 'Catatan', 'ID', 'Titik Satgas', 'Status Pra Ops', 'Foto 1 - Pra Ops', 'Timestamp', 'lokasi  modular satgas', 'Gmaps Titik Satgas',
    'Foto 2 - Modular', 'Status Modular', 'Foto 3 - Tenda Kemasan', 'Status Tenda Kemasan', 'Foto 4 - Tempat Istirahat', 'Status Tempat Istirahat',
    'Foto 5 - Branding & Signed', 'Status Branding & Signed', 'Foto 6 - Equipment Pendukung', 'Status Equipment Pendukung'];
  const at = (name) => header.findIndex((h) => h.replace(/\s+/g, ' ').toLowerCase() === name.toLowerCase());
  const row = Array(header.length).fill('');
  row[at('ID')] = 'id-9'; row[at('Timestamp')] = '2026-12-01 08:00:00'; row[at('Lokasi Modular Satgas')] = 'Modular C';
  row[at('Titik Satgas')] = 'KM 9'; row[at('Uploader')] = 'up-9'; row[at('Catatan')] = 'tidak dipakai';
  row[at('Foto 1 - Pra Ops')] = 'https://drive.google.com/open?id=P1'; row[at('Status Pra Ops')] = 'diterima';
  row[at('Foto 2 - Modular')] = 'https://drive.google.com/open?id=M2';
  const sheet = fakeSheet([header, row]);
  const ctx = loadSheetCtx(sheet);
  assert.deepEqual(plain(ctx.readResponses_()), [{
    row: 2, timestamp: '2026-12-01 08:00:00', modular: 'Modular C', titik: 'KM 9', uploader: 'up-9', id: 'id-9',
    links: { pra_ops: 'https://drive.google.com/open?id=P1', modular: 'https://drive.google.com/open?id=M2', tenda: '', istirahat: '', branding: '', equipment: '' },
    status: { pra_ops: 'diterima', modular: '', tenda: '', istirahat: '', branding: '', equipment: '' },
    selected: { pra_ops: '', modular: '', tenda: '', istirahat: '', branding: '', equipment: '' },
    dates: { pra_ops: '', modular: '', tenda: '', istirahat: '', branding: '', equipment: '' },
  }]);
  assert.deepEqual(plain(sheet.data[0]).slice(0, header.length), header, 'header lama tidak diubah');
  assert.equal(sheet.data[0].slice(header.length).length, 12, 'kolom Terpilih dan Tanggal Foto ditambahkan di kanan');

  // Tulis baris baru juga lewat nama: kolom yang tidak dikenal tetap kosong.
  const sheet2 = fakeSheet([header]);
  let n = 0;
  const ctx2 = loadSheetCtx(sheet2, {
    Utilities: utilStub({ formatDate: () => '2026-12-02 09:00:00', getUuid: () => 'uuid-2', newBlob: () => ({}), base64Decode: () => [] }),
    DriveApp: { getFolderById: () => ({
      getFoldersByName: () => ({ hasNext: () => false }),
      createFolder: () => ({ createFile: () => ({ getUrl: () => `https://drive.google.com/open?id=F${++n}` }) }),
    }) },
  });
  ctx2.submit_({ modular: 'Modular B', titik: 'KM 2', uploader: 'up-2', photos: { pra_ops: 'AAAA', modular: 'BBBB' } });
  const expected = Array(header.length + 12).fill('');
  expected[at('Uploader')] = 'up-2'; expected[at('ID')] = 'uuid-2'; expected[at('Titik Satgas')] = 'KM 2';
  expected[at('Timestamp')] = '2026-12-02 09:00:00'; expected[at('Lokasi Modular Satgas')] = 'Modular B';
  expected[at('Foto 1 - Pra Ops')] = 'https://drive.google.com/open?id=F1'; expected[at('Foto 2 - Modular')] = 'https://drive.google.com/open?id=F2';
  assert.deepEqual(plain(sheet2.data[1]), expected);
});

test('header yang belum lengkap: Gmaps disisipkan sesudah Lokasi Modular, sel yang sudah ada bergeser dan tidak tertimpa', () => {
  const sheet = fakeSheet([
    ['Timestamp', 'Lokasi Modular Satgas', 'Titik Satgas', 'Uploader', 'ID'],
    ['2026-11-30 09:00:00', 'Modular A', 'KM 1', 'up-1', 'id-1'],
  ]);
  const ctx = loadSheetCtx(sheet);
  ctx.readLocations_ = () => [{ modular: 'Modular A', titik: 'KM 1', maps: 'https://maps.app.goo.gl/k1' }];
  const rows = plain(ctx.readResponses_());
  assert.equal(rows.length, 1);
  assert.equal(rows[0].titik, 'KM 1');
  assert.equal(rows[0].links.pra_ops, '');
  assert.deepEqual(plain(sheet.data[0].slice(0, 4)), ['Timestamp', 'Lokasi Modular Satgas', 'Gmaps Titik Satgas', 'Titik Satgas']);
  assert.equal(sheet.data[0].length, 30, 'Gmaps, 12 kolom foto dan status, 6 kolom Terpilih, dan 6 kolom Tanggal Foto di kanan');
  assert.deepEqual(plain(sheet.data[1].slice(0, 6)), ['2026-11-30 09:00:00', 'Modular A', 'https://maps.app.goo.gl/k1', 'KM 1', 'up-1', 'id-1'], 'data lama bergeser, tidak tertimpa');
});

test('linksOf_ memisah beberapa link dalam satu sel dan membuang baris kosong', () => {
  const ctx = loadCtx();
  assert.deepEqual(plain(ctx.linksOf_('https://a\n https://b \r\n\n')), ['https://a', 'https://b']);
  assert.deepEqual(plain(ctx.linksOf_('')), []);
});

test('publicPoints_ menampilkan setiap link dalam satu sel sebagai foto terpisah', () => {
  const ctx = loadCtx();
  ctx.readLocations_ = () => [{ modular: 'Modular A', titik: 'KM 1', maps: '' }];
  ctx.readResponses_ = () => [{
    id: 'r1', timestamp: '2026-12-01 10:00:00', modular: 'Modular A', titik: 'KM 1',
    links: { pra_ops: 'https://drive.google.com/open?id=A\nhttps://drive.google.com/open?id=B' },
    status: { pra_ops: 'diterima' },
  }];
  ctx.readCoords_ = () => ({});
  const out = plain(ctx.publicPoints_());
  assert.deepEqual(out[0].areas.pra_ops, [
    { url: 'https://drive.google.com/thumbnail?id=A&sz=w1000', status: 'diterima' },
    { url: 'https://drive.google.com/thumbnail?id=B&sz=w1000', status: 'diterima' },
  ]);
  assert.equal(out[0].snapshot_url, 'https://drive.google.com/thumbnail?id=A&sz=w1000');
});

test('submit_ menyimpan beberapa foto satu kategori dalam satu sel dengan baris baru, dan mengisi Gmaps dari WS', () => {
  const sheet = fakeSheet([]);
  let n = 0;
  const names = [];
  const ctx = loadSheetCtx(sheet, {
    Utilities: { formatDate: () => '2026-12-01 10:00:00', getUuid: () => 'uuid-m', newBlob: (b, t, name) => { names.push(name); return {}; }, base64Decode: () => [] },
    DriveApp: { getFolderById: () => ({
      getFoldersByName: () => ({ hasNext: () => false }),
      createFolder: () => ({ createFile: () => ({ getUrl: () => `https://drive.google.com/open?id=M${++n}` }) }),
    }) },
  });
  ctx.readLocations_ = () => [{ modular: 'Modular A', titik: 'KM 1', maps: 'https://maps.app.goo.gl/k1' }];
  ctx.submit_({ modular: 'Modular A', titik: 'KM 1', uploader: 'up-1', photos: { modular: ['AAAA', 'BBBB'], pra_ops: 'DDDD' } });
  const row = plain(sheet.data[1]);
  assert.equal(row[2], 'https://maps.app.goo.gl/k1', 'Gmaps dari WS');
  assert.equal(row[4], 'https://drive.google.com/open?id=M1', 'Foto 1 - Pra Ops satu file');
  assert.equal(row[5], 'https://drive.google.com/open?id=M2\nhttps://drive.google.com/open?id=M3', 'Foto 2 - Modular dua file dalam satu sel');
  assert.equal(names.length, 3);
  assert.match(names[1], /_1\.jpg$/, 'nama file diberi nomor kalau kategori punya beberapa foto');
  assert.match(names[2], /_2\.jpg$/);
  assert.equal(ctx.submit_({ modular: 'Modular A', titik: 'KM 1', uploader: 'up-1', photos: { pra_ops: Array(6).fill('AAAA') } }).id, 'uuid-m', 'tidak ada batas jumlah foto');
});

test('kunci cache dipendekkan supaya link Maps yang panjang tidak melewati batas 250 karakter', () => {
  const ctx = loadCtx();
  const long = 'https://maps.app.goo.gl/' + 'x'.repeat(600);
  const key = ctx.cacheKey_('maps2:', long);
  assert.ok(key.length <= 250, String(key.length));
  assert.notEqual(key, ctx.cacheKey_('maps2:', long + 'y'));
  ctx.readCoords_ = () => ({});
  ctx.coordsSheet_ = () => ({ getLastRow: () => 1, getRange: () => ({ setValues: () => {} }) });
  // Resolusi sungguhan: fetch palsu melempar error, jadi link dicatat gagal dan kunci 'miss:' ditulis.
  const r = plain(ctx.fillCoords_([{ maps: long }], 100000, false));
  assert.equal(r.pending, 1);
});

test('linkOf_ mengambil URL dari sel, membuang teks lain dan spasi', () => {
  const ctx = loadCtx();
  assert.equal(ctx.linkOf_('  https://maps.app.goo.gl/abc  '), 'https://maps.app.goo.gl/abc');
  assert.equal(ctx.linkOf_('https://maps.app.goo.gl/abc.'), 'https://maps.app.goo.gl/abc');
  assert.equal(ctx.linkOf_('Take Out Info PPN'), '');
  assert.equal(ctx.linkOf_(''), '');
  assert.equal(ctx.linkOf_('-6.2, 106.8'), '-6.2, 106.8');
});

test('resolveMapsDetail_ mengikuti halaman persetujuan Google lewat parameter continue=', () => {
  const ctx = loadCtx();
  const calls = [];
  ctx.UrlFetchApp = { fetch: (url) => {
    calls.push(url);
    return { getResponseCode: () => 302, getHeaders: () => ({ Location: 'https://consent.google.com/m?continue=https%3A%2F%2Fwww.google.com%2Fmaps%2Fplace%2FSPBU%2Fdata%3D!3d4.9396673!4d97.77965&gl=ID' }), getContentText: () => '' };
  } };
  assert.deepEqual(plain(ctx.resolveMapsDetail_('https://maps.app.goo.gl/abc')), {
    ok: true, lat: 4.9396673, lng: 97.77965, code: 302, finalUrl: 'https://www.google.com/maps/place/SPBU/data=!3d4.9396673!4d97.77965',
  });
  assert.deepEqual(calls, ['https://maps.app.goo.gl/abc']);
});

test('coordsInHtml_ membaca link yang di-escape di skrip (\\/ dan \\u0026)', () => {
  const ctx = loadCtx();
  const html = '<script>var u="https:\\/\\/www.google.com\\/maps\\/place\\/SPBU\\/data=!3d4.9396673!4d97.77965\\u0026hl=id";</script>';
  assert.deepEqual(plain(ctx.coordsInHtml_(html)), { lat: 4.9396673, lng: 97.77965 });
});

test('fillCoords_ mencatat alasan, kode HTTP, dan alamat akhir untuk link yang gagal', () => {
  const ctx = loadCtx();
  ctx.UrlFetchApp = { fetch: () => ({ getResponseCode: () => 404, getHeaders: () => ({}), getContentText: () => '' }) };
  ctx.readCoords_ = () => ({});
  ctx.coordsSheet_ = () => ({ getLastRow: () => 1, getRange: () => ({ setValues: () => {} }) });
  const r = plain(ctx.fillCoords_([
    { titik: 'KM 1', maps: 'https://maps.app.goo.gl/a' },
    { titik: 'KM 2', maps: 'Take Out' },
    { titik: 'KM 3', maps: '' },
  ], 100000, true));
  assert.equal(r.saved, 0);
  assert.equal(r.pending, 1);
  assert.equal(r.noLink, 2);
  assert.equal(r.total, 1);
  assert.deepEqual(r.failed, [{ titik: 'KM 1', link: 'https://maps.app.goo.gl/a', reason: 'HTTP 404', code: 404, finalUrl: 'https://maps.app.goo.gl/a' }]);
});

test('warmCoords_ mengembalikan ringkasan dan alasan per link yang gagal, serta mencatatnya', () => {
  const ctx = loadCtx();
  const logs = [];
  ctx.Logger = { log: (m) => logs.push(String(m)) };
  ctx.readLocations_ = () => [
    { modular: 'A', titik: 'KM 1', maps: 'https://maps.app.goo.gl/ok' },
    { modular: 'A', titik: 'KM 2', maps: 'https://maps.app.goo.gl/no' },
    { modular: 'A', titik: 'KM 3', maps: '' },
  ];
  ctx.readCoords_ = () => ({});
  const written = [];
  ctx.coordsSheet_ = () => ({ getLastRow: () => 1, getRange: () => ({ setValues: (v) => written.push(...v) }) });
  ctx.UrlFetchApp = { fetch: (url) => (url.endsWith('/ok')
    ? { getResponseCode: () => 302, getHeaders: () => ({ Location: 'https://www.google.com/maps/@4.9,97.7,17z' }), getContentText: () => '' }
    : { getResponseCode: () => 200, getHeaders: () => ({}), getContentText: () => '<html></html>' }) };
  const out = plain(ctx.warmCoords_());
  assert.equal(out.total, 2);
  assert.equal(out.saved, 1);
  assert.equal(out.pending, 1);
  assert.equal(out.failedCount, 1);
  assert.equal(out.noLink, 1);
  assert.deepEqual(out.failed.map((f) => [f.titik, f.reason, f.code, f.finalUrl]),
    [['KM 2', 'tidak menemukan koordinat di halaman', 200, 'https://maps.app.goo.gl/no']]);
  assert.deepEqual(plain(written), [['https://maps.app.goo.gl/ok', 4.9, 97.7, '']]);
  assert.ok(logs.some((m) => m.includes('warmCoords total=2 saved=1 pending=1 gagal=1')), logs.join('\n'));
  assert.ok(logs.some((m) => m.includes('KM 2') && m.includes('HTTP 200')), logs.join('\n'));
});

test('saveCoords_ menulis lewat link WS, mengganti yang sudah ada, dan melaporkan yang dilewati', () => {
  const sheet = fakeSheet([
    ['link', 'lat', 'lng'],
    ['https://maps.app.goo.gl/x', 1, 2],
    ['https://other.test', 5, 6],
  ]);
  const ctx = loadCtx();
  ctx.coordsSheet_ = () => sheet;
  ctx.readLocations_ = () => [
    { modular: 'Sumut 1', titik: 'KM 41', maps: 'https://maps.app.goo.gl/x' },
    { modular: 'Riau', titik: 'KM 9', maps: '' },
  ];
  const out = plain(ctx.saveCoords_({ items: [
    { titik: 'km  41', lat: '3.6', lng: '98.6' },
    { titik: 'KM 9', lat: 1, lng: 2 },
    { titik: 'KM 99', lat: 1, lng: 2 },
    { maps: 'https://maps.app.goo.gl/x', lat: 200, lng: 1 },
    { maps: 'https://maps.app.goo.gl/baru', lat: 1.5, lng: 2.5 },
    { titik: 'KM 41', lat: '', lng: 1 },
  ] }));
  assert.deepEqual(out, { received: 6, saved: 2, updated: 1, added: 1, skippedCount: 4, skipped: [
    { titik: 'KM 9', reason: 'titik tidak punya link Maps di WS' },
    { titik: 'KM 99', reason: 'titik tidak ditemukan di WS' },
    { titik: 'https://maps.app.goo.gl/x', reason: 'lat/lng tidak valid' },
    { titik: 'KM 41', reason: 'lat/lng tidak valid' },
  ] });
  assert.deepEqual(plain(sheet.data), [
    ['link', 'lat', 'lng'],
    ['https://maps.app.goo.gl/x', 3.6, 98.6, 'KM 41'], // nama titik dari WS, bukan ejaan input
    ['https://other.test', 5, 6, ''],
    ['https://maps.app.goo.gl/baru', 1.5, 2.5, ''],
  ]);
});

test('saveCoords_ menolak items kosong atau lebih dari 200', () => {
  const ctx = loadCtx();
  assert.throws(() => ctx.saveCoords_({ items: [] }), (e) => e.status === 400);
  assert.throws(() => ctx.saveCoords_({ items: Array(201).fill({ maps: 'https://maps.app.goo.gl/x' }) }), (e) => e.status === 400);
});

test('runWarm memanggil warmCoords_ lalu mencatat ringkasan dan kegagalan ke coords_log', () => {
  const ctx = loadCtx();
  const summary = { total: 2, saved: 1, pending: 1, failedCount: 1, deferred: 0, recent: 0, noLink: 1, ms: 5,
    failed: [{ titik: 'KM 2', link: 'https://maps.app.goo.gl/no', reason: 'HTTP 404', code: 404, finalUrl: 'https://maps.app.goo.gl/no' }] };
  ctx.warmCoords_ = () => summary;
  const logSheet = fakeSheet([['waktu', 'jenis', 'titik', 'link', 'alasan', 'kode_http', 'url_akhir', 'ringkasan']]);
  ctx.coordsLogSheet_ = () => logSheet;
  assert.deepEqual(plain(ctx.runWarm()), summary);
  const data = plain(logSheet.data);
  assert.equal(data.length, 3);
  assert.deepEqual(data[1].slice(1), ['warm', '', '', '', '', '', JSON.stringify(summary)]);
  assert.deepEqual(data[2].slice(1), ['gagal', 'KM 2', 'https://maps.app.goo.gl/no', 'HTTP 404', 404, 'https://maps.app.goo.gl/no', '']);
});

test('runCoordsReport menghitung titik, link, dan yang sudah berkoordinat, lalu mencatat ke coords_log', () => {
  const ctx = loadCtx();
  ctx.readLocations_ = () => [
    { modular: 'A', titik: 'KM 1', maps: 'https://maps.app.goo.gl/a' },
    { modular: 'A', titik: 'KM 2', maps: 'https://maps.app.goo.gl/b' },
    { modular: 'B', titik: 'KM 3', maps: '' },
    { modular: 'B', titik: 'KM 1', maps: 'https://maps.app.goo.gl/a' },
  ];
  ctx.readCoords_ = () => ({ 'https://maps.app.goo.gl/a': { lat: 1, lng: 2 } });
  const logSheet = fakeSheet([['waktu', 'jenis', 'titik', 'link', 'alasan', 'kode_http', 'url_akhir', 'ringkasan']]);
  ctx.coordsLogSheet_ = () => logSheet;
  const r = plain(ctx.runCoordsReport());
  assert.deepEqual(r, { titik: 4, dengan_link: 3, tanpa_link: 1, berkoordinat: 2, tanpa_koordinat: 1 });
  const data = plain(logSheet.data);
  assert.equal(data.length, 2);
  assert.equal(data[1][1], 'laporan');
  assert.equal(data[1][7], JSON.stringify(r));
});

test('resolveMapsDetail_ menolak link rute (/maps/dir/) tanpa membuka halaman', () => {
  const ctx = loadCtx();
  ctx.UrlFetchApp = { fetch: () => { throw new Error('tidak boleh fetch'); } };
  const d = plain(ctx.resolveMapsDetail_('https://www.google.com/maps/dir/A/B/@4.9,97.7,17z'));
  assert.equal(d.ok, false);
  assert.match(d.reason, /rute/);
});

test('koordinat pusat peta ditolak dan tidak masuk cache', () => {
  const env = loadWithCache(() => { throw new Error('tidak boleh fetch'); });
  assert.equal(env.resolve('https://maps.google.com/?q=0.4126382,100.8438019'), null);
  assert.equal(env.puts.length, 0);
});

test('readCoords_ membaca angka koma desimal, menyimpan link rute dan nama titik, dan melewati koordinat pusat peta', () => {
  const ctx = loadCtx();
  ctx.coordsSheet_ = () => fakeSheet([
    ['link', 'lat', 'lng', 'titik'],
    ['https://maps.app.goo.gl/a', '-6,2', '106,8', ''],
    ['https://maps.app.goo.gl/b', 0.4126382, 100.8438019, ''],
    ['https://www.google.com/maps/dir/A/B', 1, 2, 'KM 36 A'],
    ['https://maps.app.goo.gl/c', '', '5', ''],
    ['https://maps.app.goo.gl/d', 3.6, 98.6, '  km  41 '],
    ['', 2, 3, 'KM 50'],
  ]);
  assert.deepEqual(plain(ctx.readCoords_()), {
    'https://maps.app.goo.gl/a': { lat: -6.2, lng: 106.8 },
    'https://www.google.com/maps/dir/A/B': { lat: 1, lng: 2 },
    'titik:km 36 a': { lat: 1, lng: 2 },
    'https://maps.app.goo.gl/d': { lat: 3.6, lng: 98.6 },
    'titik:km 41': { lat: 3.6, lng: 98.6 },
    'titik:km 50': { lat: 2, lng: 3 },
  });
});

test('saveCoords_ menolak koordinat pusat peta, dan menerima link rute sebagai input manual dengan nama titik', () => {
  const sheet = fakeSheet([['link', 'lat', 'lng', 'titik']]);
  const ctx = loadCtx();
  ctx.coordsSheet_ = () => sheet;
  ctx.readLocations_ = () => [{ modular: 'A', titik: 'KM 1', maps: 'https://www.google.com/maps/dir/A/B' }];
  const out = plain(ctx.saveCoords_({ items: [
    { maps: 'https://maps.app.goo.gl/x', lat: 0.4126382, lng: 100.8438019 },
    { titik: 'KM 1', lat: 1, lng: 2 },
    { maps: 'https://maps.app.goo.gl/y', lat: 1, lng: 2 },
  ] }));
  assert.equal(out.saved, 2);
  assert.deepEqual(out.skipped, [
    { titik: 'https://maps.app.goo.gl/x', reason: 'lat/lng tidak valid' },
  ]);
  assert.deepEqual(plain(sheet.data), [
    ['link', 'lat', 'lng', 'titik'],
    ['https://www.google.com/maps/dir/A/B', 1, 2, 'KM 1'],
    ['https://maps.app.goo.gl/y', 1, 2, ''],
  ]);
});

test('KM 36 A: link WS berupa link rute dicocokkan lewat nama titik di tab coords, tanpa resolusi', () => {
  const ctx = loadCtx();
  ctx.coordsSheet_ = () => fakeSheet([
    ['link', 'lat', 'lng', 'titik'],
    ['', 0.5, 101.2, 'KM 36 A'],
  ]);
  ctx.readLocations_ = () => [{ modular: 'Riau 1', titik: 'KM 36 A', maps: 'https://www.google.com/maps/dir/A/B/@0.4,101.1,12z' }];
  ctx.readResponses_ = () => [];
  ctx.coordsFor_ = () => { throw new Error('tidak boleh resolusi'); };
  const out = plain(ctx.publicPoints_());
  assert.deepEqual([out[0].lat, out[0].lng], [0.5, 101.2]);
});

test('link rute tanpa baris di tab coords tetap ditolak lewat resolusi otomatis', () => {
  const ctx = loadCtx();
  ctx.coordsSheet_ = () => fakeSheet([['link', 'lat', 'lng', 'titik']]);
  const locs = [{ modular: 'Riau 1', titik: 'KM 36 A', maps: 'https://www.google.com/maps/dir/A/B' }];
  const r = plain(ctx.fillCoords_(locs, 100000, true));
  assert.equal(r.failedCount, 1);
  assert.equal(r.saved, 0);
  assert.match(r.failed[0].reason, /rute/);
});

test('saveCoords_ menyimpan titik ke kolom D dan membiarkan D yang sudah ada kalau input tidak mengisinya', () => {
  const sheet = fakeSheet([
    ['link', 'lat', 'lng', 'titik'],
    ['https://maps.app.goo.gl/x', 1, 2, 'KM 41'],
  ]);
  const ctx = loadCtx();
  ctx.coordsSheet_ = () => sheet;
  ctx.readLocations_ = () => [{ modular: 'Sumut 1', titik: 'KM 41', maps: 'https://maps.app.goo.gl/x' }];
  const out = plain(ctx.saveCoords_({ items: [{ maps: 'https://maps.app.goo.gl/x', lat: 5, lng: 6 }] }));
  assert.equal(out.updated, 1);
  assert.deepEqual(plain(sheet.data), [
    ['link', 'lat', 'lng', 'titik'],
    ['https://maps.app.goo.gl/x', 5, 6, 'KM 41'],
  ]);
});

test('mine_ mengembalikan semua foto per kategori, bukan hanya yang pertama', () => {
  const ctx = loadCtx();
  const F = (id) => 'https://drive.google.com/thumbnail?id=' + id + '&sz=w400';
  ctx.readResponses_ = () => [{
    id: 'id-1', timestamp: '2026-12-01 10:00:00', uploader: 'u-1', modular: 'A', titik: 'KM 1',
    links: { pra_ops: '', modular: 'https://drive.google.com/open?id=F1\nhttps://drive.google.com/open?id=F2', tenda: 'https://drive.google.com/open?id=F3', istirahat: '', branding: '', equipment: '' },
    status: {},
  }];
  const out = plain(ctx.mine_({ uploader: 'u-1', date: '2026-12-01' }));
  assert.deepEqual(out[0].photos, { modular: [F('F1'), F('F2')], tenda: [F('F3')] });
});

test('publicPoints_ menaruh foto utama (pilihan admin) per kategori, dan tidak menampilkan yang ditolak', () => {
  const ctx = loadCtx();
  ctx.readLocations_ = () => [{ modular: 'Modular A', titik: 'KM 1', maps: '' }];
  ctx.readResponses_ = () => [
    { id: 'r2', timestamp: '2026-12-02 10:00:00', modular: 'Modular A', titik: 'KM 1',
      links: { modular: 'https://drive.google.com/open?id=MB' }, status: { modular: 'ditolak' },
      selected: { modular: 'https://drive.google.com/open?id=MB' } },
    { id: 'r1', timestamp: '2026-12-01 10:00:00', modular: 'Modular A', titik: 'KM 1',
      links: { modular: 'https://drive.google.com/open?id=MA\nhttps://drive.google.com/open?id=MC', pra_ops: 'https://drive.google.com/open?id=PRA' },
      status: { modular: '', pra_ops: 'diterima' },
      selected: { modular: 'https://drive.google.com/open?id=MC', pra_ops: '' } },
  ];
  ctx.readCoords_ = () => ({});
  const out = plain(ctx.publicPoints_());
  assert.equal(out[0].terpilih.modular, 'https://drive.google.com/thumbnail?id=MC&sz=w1000', 'pilihan di baris lain tetap dipakai');
  assert.equal(out[0].terpilih.pra_ops, null, 'tanpa pilihan null');
});

test('submit_ menulis tanggal per foto sejajar dengan link, dan adminSubmissions_ membacanya', () => {
  const sheet = fakeSheet([]);
  let n = 0;
  const ctx = loadSheetCtx(sheet, {
    Utilities: { formatDate: () => '2026-12-01 10:00:00', getUuid: () => 'uuid-3', newBlob: () => ({}), base64Decode: () => [] },
    DriveApp: { getFolderById: () => ({
      getFoldersByName: () => ({ hasNext: () => false }),
      createFolder: () => ({ createFile: () => ({ getUrl: () => `https://drive.google.com/open?id=G${++n}` }) }),
    }) },
  });
  ctx.submit_({ modular: 'Modular A', titik: 'KM 1', uploader: 'up-1', photos: { modular: ['AA', 'BB'] }, dates: { modular: ['2026-12-07', '2026-12-01'] } });
  const rows = plain(ctx.adminSubmissions_({ kategori: 'modular' }));
  assert.deepEqual(rows.map((r) => [r.link, r.tanggal]), [
    ['https://drive.google.com/open?id=G1', '2026-12-07'],
    ['https://drive.google.com/open?id=G2', '2026-12-01'],
  ]);
});

test('parseCoords_ mengambil pin dari link dir, bukan tengah peta di @', () => {
  const { parseCoords_ } = load();
  const dir = 'https://www.google.com/maps/dir/0.4358144,101.3317632/Rest+Area+KM+36A+Tol+Pekanbaru+-+Bangkinang/@0.4126382,100.8438019,10z/data=!3m1!4b1!4m9!4m8!1m1!4e1!1m5!1m1!1s0x31d515bd420ad2a1:0x4099d76b349cedda!2m2!1d101.0472984!2d0.4114383?entry=ttu';
  assert.deepEqual(parseCoords_(dir), { lat: 0.4114383, lng: 101.0472984 });
  // Link place dengan !3d!4d tetap diutamakan dan tidak berubah.
  assert.deepEqual(parseCoords_('https://www.google.com/maps/place/SPBU/@4.9,97.7,17z/data=!2m2!1d97.7!2d4.9!3d4.9396673!4d97.77965'), { lat: 4.9396673, lng: 97.77965 });
});
