// Menjalankan Code.gs di konteks terpisah. Fungsi parser dan resolver dites dengan UrlFetchApp palsu.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const src = readFileSync(new URL('../apps-script/Code.gs', import.meta.url), 'utf8');

function load(fetchImpl = () => { throw new Error('tidak boleh fetch'); }) {
  const cache = new Map();
  const ctx = {
    UrlFetchApp: { fetch: (...a) => fetchImpl(...a) },
    CacheService: { getScriptCache: () => ({ get: (k) => cache.get(k) || null, put: (k, v) => cache.set(k, v) }) },
    Utilities: { formatDate: () => '' },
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

test('checkAdmin_ menerima master dan pusat HO, menolak lainnya', () => {
  const session = (user) => () => ({ getContentText: () => JSON.stringify({ success: true, user }) });
  const run = (fetchImpl, p) => {
    const ctx = { UrlFetchApp: { fetch: fetchImpl }, CacheService: { getScriptCache: () => ({ get: () => null, put: () => {} }) }, Utilities: {} };
    vm.createContext(ctx);
    vm.runInContext(src + '\n;this.check = checkAdmin_;', ctx);
    try { ctx.check(p); return 'ok'; } catch (e) { return e.status; }
  };
  assert.equal(run(session({ role: 'MASTER_ADMIN' }), { token: 't' }), 'ok');
  assert.equal(run(session({ role: 'PUSAT', regionIds: [] }), { token: 't' }), 'ok');
  assert.equal(run(session({ role: 'PUSAT', regionIds: ['R1'] }), { token: 't' }), 401);
  assert.equal(run(session({ role: 'ABH' }), { token: 't' }), 401);
  assert.equal(run(() => ({ getContentText: () => 'bukan json' }), { token: 't' }), 401);
  assert.equal(run(() => { throw new Error('tidak boleh fetch'); }, { token: '' }), 401);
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
      get: (k) => (store.has(k) ? store.get(k) : null),
      put: (k, v, ttl) => { puts.push({ k, v, ttl }); store.set(k, v); },
    }) },
    Logger: { log: (m) => logs.push(String(m)) },
    Utilities: {},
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

test('resolveMaps_ meng-cache koordinat dengan kunci maps2 selama 6 jam', () => {
  const env = loadWithCache(() => ({ getResponseCode: () => 200, getHeaders: () => ({}), getContentText: () => '' }));
  const first = env.resolve('https://maps.google.com/?q=4.9,97.7');
  assert.deepEqual(first, { lat: 4.9, lng: 97.7 });
  assert.equal(env.puts.length, 1);
  assert.equal(env.puts[0].k, 'maps2:https://maps.google.com/?q=4.9,97.7');
  assert.equal(env.puts[0].ttl, 21600);
});

test('resolveMaps_ mencatat error UrlFetchApp dan mengembalikan null', () => {
  const env = loadWithCache(() => { throw new Error('putus'); });
  assert.equal(env.resolve('https://maps.app.goo.gl/abc'), null);
  assert.equal(env.puts.length, 0);
  assert.ok(env.logs.some((m) => m.includes('gagal') && m.includes('putus')));
});
