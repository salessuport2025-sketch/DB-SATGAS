/**
 * DB-SATGAS: backend Apps Script (satu pintu untuk semua aksi).
 * Deploy: Deploy > New deployment > Web app. Execute as: Me (akun Sales Support). Who has access: Anyone.
 * Script Properties yang wajib diisi: RESPONSE_SHEET_ID (ID Sheet response).
 * Admin memakai cookie login Petrol Patrol (dicek lewat /api/auth/session), bukan password.
 * Sheet WS hanya dibaca. Jangan pernah menulis ke sana.
 */
var WS_SHEET_ID = '1k2wXzVDoWC-z053JyOxjRpNwxoMC4yAu_2r7slTs_nE';
var WS_FIRST_ROW = 7;                // baris 4 header, 5-6 subtotal, data mulai baris 7
var WS_STATUS_TITIK = 'Confirm ROS'; // hanya titik dengan status ini yang tampil (59 titik)
var DRIVE_ROOT_ID = '1e0A4Vmaw4RTur7cikjjo55_VqjG-_fw-';
var CATEGORIES = ['pra_ops', 'modular', 'tenda', 'istirahat', 'branding', 'equipment'];
// Label kategori seperti di respons Google Form (Foto 1 - Pra Ops, dst).
var CATEGORY_LABELS = { pra_ops: 'Pra Ops', modular: 'Modular', tenda: 'Tenda Kemasan', istirahat: 'Tempat Istirahat',
  branding: 'Branding & Signed', equipment: 'Equipment Pendukung' };
// Layout sheet response: A Timestamp, B Lokasi Modular Satgas, C Titik Satgas, D-I Foto 1-6 (link Drive),
// J Uploader, K ID, L-Q Status per kategori (L-Q sama seperti sebelumnya, dipakai adminAccept_).
var RESPONSE_HEADER = ['Timestamp', 'Lokasi Modular Satgas', 'Titik Satgas']
  .concat(CATEGORIES.map(function (c, i) { return 'Foto ' + (i + 1) + ' - ' + CATEGORY_LABELS[c]; }))
  .concat(['Uploader', 'ID'])
  .concat(CATEGORIES.map(function (c) { return 'Status ' + CATEGORY_LABELS[c]; }));
var MAX_PHOTO_CHARS = 12 * 1024 * 1024;
var TZ = 'Asia/Jakarta';

function doPost(e) {
  try {
    var p = JSON.parse(e.postData.contents);
    var out;
    switch (p.action) {
      case 'locations': out = readLocations_(); break;
      case 'addSpbu': out = addSpbu_(p); break;
      case 'submit': out = submit_(p); break;
      case 'mine': out = mine_(p); break;
      case 'publicPoints': out = publicPoints_(); break;
      case 'warmCoords': checkAdmin_(p); out = warmCoords_(); break;
      case 'adminSubmissions': checkAdmin_(p); out = adminSubmissions_(p); break;
      case 'adminAccept': checkAdmin_(p); out = adminAccept_(p); break;
      default: throw httpError_(400, 'action tidak dikenal');
    }
    return json_(out);
  } catch (err) {
    return json_({ error: err.message, status: err.status || 500 });
  }
}

// ---------- Lokasi (WS read-only + tab extra) ----------

// Titik publik dari tab WS: baris data mulai WS_FIRST_ROW, hanya status WS_STATUS_TITIK.
// Kolom (A = 1): C Kategori, F Status, G MOR, I Lokasi Modular, J link Maps, K Titik Satgas,
// L Jumlah Modular, S Jumlah Tenda Kemasan.
function readLocations_() {
  var ws = SpreadsheetApp.openById(WS_SHEET_ID).getSheetByName('WS');
  var n = ws.getLastRow();
  var rows = n >= WS_FIRST_ROW ? ws.getRange(WS_FIRST_ROW, 1, n - WS_FIRST_ROW + 1, 19).getValues() : []; // A..S
  var base = rows.filter(function (r) { return str_(r[5]) === WS_STATUS_TITIK; })
    .map(function (r) {
      return { modular: str_(r[8]), maps: str_(r[9]), titik: str_(r[10]), mor: str_(r[6]), kategori: str_(r[2]),
        jumlah_modular: numOrNull_(r[11]), jumlah_tenda: numOrNull_(r[18]) };
    });
  return base.filter(function (x) { return x.titik; }).concat(readExtra_());
}

// Angka dari sheet. Sel kosong jadi null (tampil "–").
function numOrNull_(v) {
  if (str_(v) === '') return null;
  var n = Number(v);
  return isFinite(n) ? n : null;
}

// Kunci titik yang tahan beda spasi dan huruf besar/kecil. Dipakai untuk menggabungkan foto dan membuang duplikat.
function locKey_(modular, titik) {
  return (str_(modular) + '|' + str_(titik)).replace(/\s+/g, ' ').toLowerCase();
}

function readExtra_() {
  var sh = extraSheet_();
  var n = sh.getLastRow();
  if (n < 2) return [];
  return sh.getRange(2, 1, n - 1, 2).getValues()
    .map(function (r) { return { modular: str_(r[0]), titik: str_(r[1]), maps: '', mor: '', kategori: '', jumlah_modular: null, jumlah_tenda: null }; })
    .filter(function (x) { return x.titik; });
}

function extraSheet_() {
  var ss = SpreadsheetApp.openById(prop_('RESPONSE_SHEET_ID'));
  var sh = ss.getSheetByName('extra');
  if (!sh) {
    sh = ss.insertSheet('extra');
    sh.appendRow(['modular', 'titik']);
  }
  return sh;
}

function addSpbu_(p) {
  var modular = need_(p.modular, 'modular');
  var titik = need_(p.titik, 'titik');
  var duplicate = readExtra_().some(function (x) { return x.modular === modular && x.titik === titik; });
  if (!duplicate) extraSheet_().appendRow([modular, titik]);
  return { ok: true, duplicate: duplicate };
}

// ---------- Submisi foto ----------

function submit_(p) {
  var modular = need_(p.modular, 'modular');
  var titik = need_(p.titik, 'titik');
  var uploader = need_(p.uploader, 'uploader');
  var photos = p.photos || {};
  var ada = CATEGORIES.filter(function (c) { return str_(photos[c]); });
  if (!ada.length) throw httpError_(400, 'minimal satu foto');

  var now = new Date();
  var stamp = Utilities.formatDate(now, TZ, 'yyyy-MM-dd_HHmm');
  var nama = titik.replace(/[\\\/]/g, '-') + '_' + stamp + '.jpg';

  // Simpan semua foto dulu. Baris Sheet ditulis setelah semua berhasil.
  var links = CATEGORIES.map(function (c) {
    if (ada.indexOf(c) < 0) return '';
    var b64 = str_(photos[c]).replace(/^data:image\/\w+;base64,/, '');
    if (b64.length > MAX_PHOTO_CHARS) throw httpError_(413, 'foto ' + c + ' terlalu besar');
    var blob = Utilities.newBlob(Utilities.base64Decode(b64), 'image/jpeg', nama);
    return folder_(c).createFile(blob).getUrl();
  });

  var id = Utilities.getUuid();
  var sh = responseSheet_();
  var width = Math.max(sh.getLastColumn(), RESPONSE_HEADER.length);
  // Apostrof di depan supaya Sheets menyimpan teks, bukan Date. Kolom diisi lewat nama header.
  var row = rowFor_(layoutOf_(sh), width, {
    timestamp: "'" + Utilities.formatDate(now, TZ, 'yyyy-MM-dd HH:mm:ss'), modular: modular, titik: titik,
    uploader: uploader, id: id, links: links });
  sh.getRange(sh.getLastRow() + 1, 1, 1, width).setValues([row]);
  return { id: id };
}

function folder_(kategori) {
  var root = DriveApp.getFolderById(DRIVE_ROOT_ID);
  var it = root.getFoldersByName(kategori);
  return it.hasNext() ? it.next() : root.createFolder(kategori);
}

// ---------- Baca submisi ----------

function mine_(p) {
  var uploader = need_(p.uploader, 'uploader');
  var date = need_(p.date, 'date');
  return readResponses_()
    .filter(function (o) { return o.uploader === uploader && o.timestamp.indexOf(date) === 0; })
    .map(function (o) {
      return { id: o.id, created_at: isoTime_(o.timestamp), modular: o.modular, titik: o.titik, photos: thumbs_(o.links, 'w400') };
    });
}

// Kategori diterima dalam bentuk kunci (pra_ops) atau label tampilan (Pra Ops), lalu dinormalkan ke kunci.
var LABELS = { 'Pra Ops': 'pra_ops', 'Modular': 'modular', 'Tenda Kemasan': 'tenda',
  'Tempat Istirahat': 'istirahat', 'Branding & Signed': 'branding', 'Equipment Pendukung': 'equipment' };

function kategoriKey_(v) {
  var s = str_(v);
  if (LABELS[s]) return LABELS[s];
  return CATEGORIES.indexOf(s) >= 0 ? s : '';
}

function isoTime_(ts) {
  return ts.replace(' ', 'T') + '+07:00';
}

function adminSubmissions_(p) {
  var modular = str_(p.modular);
  var kategori = str_(p.kategori) ? kategoriKey_(p.kategori) : '';
  if (str_(p.kategori) && !kategori) throw httpError_(400, 'kategori tidak valid');
  var cats = kategori ? [kategori] : CATEGORIES;
  var out = [];
  readResponses_().forEach(function (o) {
    if (modular && o.modular !== modular) return;
    cats.forEach(function (c) {
      if (!o.links[c]) return;
      out.push({ id: o.id, created_at: isoTime_(o.timestamp), modular: o.modular, titik: o.titik, uploader: o.uploader,
        kategori: c, foto_url: o.links[c], status: o.status[c] });
    });
  });
  return out;
}

function adminAccept_(p) {
  var kategori = kategoriKey_(p.kategori);
  var status = str_(p.status);
  if (!kategori) throw httpError_(400, 'kategori tidak valid');
  if (status !== 'diterima') throw httpError_(400, 'status tidak valid');
  var row = readResponses_().filter(function (o) { return o.id === str_(p.id); })[0];
  if (!row) throw httpError_(404, 'id tidak ditemukan');
  if (!row.links[kategori]) throw httpError_(400, 'tidak ada foto ' + kategori + ' untuk id ini');
  // Kolom status dicari lewat nama header ("Status Pra Ops", dst.), bukan posisi.
  var sh = responseSheet_();
  var col = layoutOf_(sh).status[CATEGORIES.indexOf(kategori)];
  if (col < 0) throw httpError_(500, 'kolom status ' + kategori + ' tidak ada di sheet response');
  sh.getRange(row.row, col + 1).setValue(status);
  return { ok: true };
}

// Titik publik: semua titik dari tab WS (tanpa syarat sudah ada foto). Setiap foto diberi status: 'diterima' (hijau di kartu)
// atau 'menunggu' (oranye). Foto diterima tampil lebih dulu. Snapshot hanya dari foto yang sudah diterima.
// Koordinat diambil dari tab coords. Yang belum ada dicoba diselesaikan, dibatasi waktu supaya respons cepat.
function publicPoints_() {
  var groups = {};
  readResponses_().forEach(function (o) {
    var k = locKey_(o.modular, o.titik);
    (groups[k] = groups[k] || []).push(o);
  });
  var locs = uniqueLocs_(readLocations_());
  var coords = fillCoords_(locs, PUBLIC_COORDS_BUDGET_MS, false).coords;

  return locs.map(function (loc) {
    var k = locKey_(loc.modular, loc.titik);
    var rows = (groups[k] || []).sort(function (a, b) { return a.timestamp < b.timestamp ? 1 : -1; });
    var areas = {};
    CATEGORIES.forEach(function (c) {
      var foto = rows.filter(function (o) { return o.links[c]; }).map(function (o) {
        return { url: thumb_(o.links[c], 'w1000'), status: o.status[c] === 'diterima' ? 'diterima' : 'menunggu' };
      });
      // selalu 6 kunci, array kosong kalau belum ada foto
      areas[c] = foto.filter(function (f) { return f.status === 'diterima'; })
        .concat(foto.filter(function (f) { return f.status !== 'diterima'; }));
    });
    var snapshot = CATEGORIES.map(function (c) {
      var diterima = areas[c].filter(function (f) { return f.status === 'diterima'; })[0];
      return diterima ? diterima.url : null;
    }).filter(Boolean)[0] || null;
    var c = coords[str_(loc.maps)] || null;
    return { modular: loc.modular, titik: loc.titik, maps: loc.maps || '', mor: loc.mor || '', kategori: loc.kategori || '',
      jumlah_modular: typeof loc.jumlah_modular === 'number' ? loc.jumlah_modular : null,
      jumlah_tenda: typeof loc.jumlah_tenda === 'number' ? loc.jumlah_tenda : null,
      lat: c ? c.lat : null, lng: c ? c.lng : null, snapshot_url: snapshot, areas: areas };
  });
}

function uniqueLocs_(locs) {
  var seen = {};
  return locs.filter(function (l) {
    var k = locKey_(l.modular, l.titik);
    if (seen[k]) return false;
    seen[k] = true;
    return true;
  });
}

// ---------- Sheet response ----------

// Kolom sheet response: A Timestamp, B Lokasi Modular, C Titik, D-I Foto 1-6 (link Drive), J Uploader, K ID, L-Q status.
// Sheet lama (A berisi id) dipindah ke layout ini sekali saja. Baris dan foto tidak dihapus.
function responseSheet_() {
  var sh = SpreadsheetApp.openById(prop_('RESPONSE_SHEET_ID')).getSheetByName('response');
  if (!sh) throw new Error('Tab "response" tidak ada');
  ensureResponseLayout_(sh);
  return sh;
}

// Kolom sheet response dibaca dan ditulis lewat NAMA header (tidak peka huruf besar dan spasi).
// Format resmi = RESPONSE_HEADER. Sheet format lama (sebelum #13: A id, B timestamp, C modular,
// D titik, E uploader, F-K foto, L-Q status) tetap dibaca lewat posisi, dan tidak ditulis ulang.
function normHead_(v) {
  return str_(v).replace(/\s+/g, ' ').toLowerCase();
}

function legacyLayout_() {
  return { named: false, id: 0, timestamp: 1, modular: 2, titik: 3, uploader: 4,
    photo: [5, 6, 7, 8, 9, 10], status: [11, 12, 13, 14, 15, 16], missing: [] };
}

// Peta kolom (indeks mulai 0) dari baris header. Nama yang tidak ada bernilai -1 dan masuk missing.
function layoutFrom_(header) {
  var names = header.map(normHead_);
  var at = function (name) { return names.indexOf(normHead_(name)); };
  if (at('Titik Satgas') < 0 || at('Lokasi Modular Satgas') < 0) return legacyLayout_();
  return {
    named: true,
    timestamp: at('Timestamp'), modular: at('Lokasi Modular Satgas'), titik: at('Titik Satgas'),
    uploader: at('Uploader'), id: at('ID'),
    photo: CATEGORIES.map(function (c, i) { return at('Foto ' + (i + 1) + ' - ' + CATEGORY_LABELS[c]); }),
    status: CATEGORIES.map(function (c) { return at('Status ' + CATEGORY_LABELS[c]); }),
    missing: RESPONSE_HEADER.filter(function (name) { return at(name) < 0; })
  };
}

function layoutOf_(sh) {
  var width = Math.max(sh.getLastColumn(), RESPONSE_HEADER.length);
  return layoutFrom_(sh.getRange(1, 1, 1, width).getValues()[0]);
}

// Susun satu baris sesuai peta kolom. Kolom yang tidak ada dibiarkan kosong. v.links urut sesuai CATEGORIES.
function rowFor_(lay, width, v) {
  var row = [];
  for (var i = 0; i < width; i++) row.push('');
  var put = function (idx, val) { if (idx >= 0) row[idx] = val; };
  put(lay.timestamp, v.timestamp);
  put(lay.modular, v.modular);
  put(lay.titik, v.titik);
  put(lay.uploader, v.uploader);
  put(lay.id, v.id);
  CATEGORIES.forEach(function (c, j) { put(lay.photo[j], v.links[j] || ''); });
  return row;
}

// Format resmi: kolom header yang belum ada ditambahkan di kanan. Sel yang sudah ada tidak diubah
// dan tidak ada baris yang digeser. Sheet format lama tidak disentuh.
function ensureResponseLayout_(sh) {
  if (sh.getLastRow() === 0) { sh.appendRow(RESPONSE_HEADER); return; }
  var lay0 = layoutOf_(sh);
  if (!lay0.named || !lay0.missing.length) return;
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var lay = layoutOf_(sh);
    if (!lay.named || !lay.missing.length) return; // sudah diperbaiki proses lain
    var last = sh.getLastColumn();
    sh.getRange(1, last + 1, 1, lay.missing.length).setValues([lay.missing]);
  } finally {
    lock.releaseLock();
  }
}

// CacheService menolak kunci lebih dari 250 karakter, sedangkan link Maps bisa lebih panjang.
// Kunci dipendekkan dengan SHA-256 (hex), jadi panjangnya selalu tetap.
function cacheKey_(prefix, s) {
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s, Utilities.Charset.UTF_8);
  return prefix + bytes.map(function (b) { return ('0' + (b & 0xff).toString(16)).slice(-2); }).join('');
}

function readResponses_() {
  var sh = responseSheet_();
  var n = sh.getLastRow();
  if (n < 2) return [];
  var width = Math.max(sh.getLastColumn(), RESPONSE_HEADER.length);
  var lay = layoutOf_(sh);
  return sh.getRange(2, 1, n - 1, width).getValues().map(function (r, i) {
    var at = function (idx) { return idx >= 0 && idx < r.length ? r[idx] : ''; };
    var o = { row: i + 2, timestamp: tsText_(at(lay.timestamp)), modular: str_(at(lay.modular)), titik: str_(at(lay.titik)),
      uploader: str_(at(lay.uploader)), id: str_(at(lay.id)), links: {}, status: {} };
    CATEGORIES.forEach(function (c, j) {
      o.links[c] = str_(at(lay.photo[j]));
      o.status[c] = str_(at(lay.status[j]));
    });
    return o;
  }).filter(function (o) { return o.id; });
}

// ---------- Koordinat dari link Google Maps ----------

var PUBLIC_COORDS_BUDGET_MS = 8000;  // /api/public/points: batas waktu resolusi per panggilan
var WARM_COORDS_BUDGET_MS = 270000;  // aksi warmCoords: batas waktu per panggilan (di bawah 6 menit)

// Tab coords di Sheet response: link, lat, lng. Hasil yang sudah pernah berhasil disimpan permanen.
function coordsSheet_() {
  var ss = SpreadsheetApp.openById(prop_('RESPONSE_SHEET_ID'));
  var sh = ss.getSheetByName('coords');
  if (!sh) {
    sh = ss.insertSheet('coords');
    sh.appendRow(['link', 'lat', 'lng']);
  }
  return sh;
}

function readCoords_() {
  var sh = coordsSheet_();
  var n = sh.getLastRow();
  var map = {};
  if (n < 2) return map;
  sh.getRange(2, 1, n - 1, 3).getValues().forEach(function (r) {
    var link = str_(r[0]);
    if (link && r[1] !== '' && r[2] !== '') map[link] = { lat: Number(r[1]), lng: Number(r[2]) };
  });
  return map;
}

// Selesaikan koordinat untuk link yang belum ada, sampai batas waktu habis. Yang berhasil disimpan ke tab coords.
// Link yang gagal ditandai 1 jam supaya tidak menghabiskan waktu di setiap panggilan (kecuali force).
function fillCoords_(locs, budgetMs, force) {
  var start = Date.now();
  var known = readCoords_();
  var cache = CacheService.getScriptCache();
  var fresh = [];
  var pending = [];
  var seenLinks = {};
  locs.forEach(function (loc) {
    var link = str_(loc.maps);
    if (!link || seenLinks[link]) return;
    seenLinks[link] = true;
    if (known[link]) return;
    if (!force && cache.get(cacheKey_('miss:', link))) { pending.push(link); return; }
    if (Date.now() - start > budgetMs) { pending.push(link); return; }
    var c = resolveMaps_(link);
    if (c) {
      known[link] = c;
      fresh.push([link, c.lat, c.lng]);
    } else {
      cache.put(cacheKey_('miss:', link), '1', 3600);
      pending.push(link);
    }
  });
  if (fresh.length) {
    var sh = coordsSheet_();
    sh.getRange(sh.getLastRow() + 1, 1, fresh.length, 3).setValues(fresh);
  }
  return { coords: known, saved: fresh.length, pending: pending.length, total: Object.keys(seenLinks).length };
}

// Aksi admin: selesaikan semua koordinat sekarang (dibatasi 4,5 menit). Jalankan ulang kalau masih ada yang pending.
function warmCoords_() {
  var r = fillCoords_(uniqueLocs_(readLocations_()), WARM_COORDS_BUDGET_MS, true);
  return { total: r.total, saved: r.saved, pending: r.pending };
}


// Hasil di-cache 6 jam. Link pendek (maps.app.goo.gl) diikuti redirect-nya sampai 5 kali.
// Hanya hasil yang punya koordinat yang di-cache. Null tidak di-cache, supaya bisa dicoba lagi.
// Awalan 'maps2:' membuang cache lama yang sempat menyimpan null.
function resolveMaps_(url) {
  var s = str_(url);
  if (!s) return null;
  var cache = CacheService.getScriptCache();
  var hit = cache.get(cacheKey_('maps2:', s));
  if (hit) return JSON.parse(hit);
  var found = null;
  try {
    found = resolveMapsUncached_(s);
  } catch (err) {
    Logger.log('resolveMaps_ gagal untuk ' + s + ': ' + err);
    return null;
  }
  if (!found) Logger.log('resolveMaps_ tidak menemukan koordinat untuk ' + s);
  if (found) cache.put(cacheKey_('maps2:', s), JSON.stringify(found), 21600);
  return found;
}

function resolveMapsUncached_(url) {
  var cur = url;
  for (var i = 0; i <= 5; i++) {
    var direct = parseCoords_(cur);
    if (direct) return direct;
    var res = UrlFetchApp.fetch(cur, { followRedirects: false, muteHttpExceptions: true });
    if (res.getResponseCode() >= 400) Logger.log('resolveMaps_ HTTP ' + res.getResponseCode() + ' untuk ' + cur);
    var headers = res.getHeaders();
    var loc = headers['Location'] || headers['location'];
    if (res.getResponseCode() >= 300 && res.getResponseCode() < 400 && loc) {
      cur = loc.indexOf('http') === 0 ? loc : 'https://www.google.com' + loc;
      continue;
    }
    var html = res.getContentText().replace(/\\u0026/g, '&').replace(/&amp;/g, '&');
    var m = /https:\/\/www\.google\.com\/maps\/place\/[^"'\s<>\\]+/.exec(html);
    return m ? parseCoords_(m[0]) : null;
  }
  Logger.log('resolveMaps_ melebihi batas redirect untuk ' + url);
  return null;
}

// Ambil {lat, lng} dari link Google Maps. Pola: !3d!4d, @lat,lng, ?q= / ll= / query= / center=, atau teks "lat, lng".
function parseCoords_(input) {
  var s = str_(input);
  if (!s) return null;
  try { s = decodeURIComponent(s); } catch (err) { /* pakai teks asli */ }
  var patterns = [
    /!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/,
    /@(-?\d+\.\d+),\s*(-?\d+\.\d+)/,
    /\/maps\/search\/(-?\d+\.\d+)(?:,|\+|%20|\s)+(-?\d+\.\d+)/i,
    /\/maps\/place\/(-?\d+\.\d+),\s*(-?\d+\.\d+)/,
    /[?&](?:q|ll|query|center)=(-?\d+\.\d+)\s*,\s*(-?\d+\.\d+)/,
    /^\s*(-?\d+\.\d+)\s*,\s*(-?\d+\.\d+)\s*$/
  ];
  for (var i = 0; i < patterns.length; i++) {
    var m = s.match(patterns[i]);
    if (!m) continue;
    var lat = Number(m[1]), lng = Number(m[2]);
    if (Math.abs(lat) <= 90 && Math.abs(lng) <= 180) return { lat: lat, lng: lng };
  }
  return null;
}

// ---------- Utilitas ----------

function thumbs_(links, sz) {
  var out = {};
  CATEGORIES.forEach(function (c) { if (links[c]) out[c] = thumb_(links[c], sz); });
  return out;
}

// Link Drive (open?id=ID atau /d/ID/) jadi URL thumbnail. Hanya jalan kalau file bisa dilihat publik.
function thumb_(url, sz) {
  var m = /[?&]id=([\w-]+)|\/d\/([\w-]+)/.exec(url || '');
  var id = m ? (m[1] || m[2]) : '';
  return id ? 'https://drive.google.com/thumbnail?id=' + id + '&sz=' + sz : '';
}

// Token sesi Petrol Patrol dicek ke Petrol Patrol. Hanya Master (MASTER_ADMIN) dan Pusat HO yang lolos.
function checkAdmin_(p) {
  var token = str_(p.token);
  if (!token) throw httpError_(401, 'Login diperlukan');
  var res = UrlFetchApp.fetch('https://petrol-patrol-dnu.pages.dev/api/auth/session', {
    headers: { Authorization: 'Bearer ' + token }, muteHttpExceptions: true });
  var data = {};
  try { data = JSON.parse(res.getContentText()); } catch (err) { data = {}; }
  var user = data.success ? data.user : null;
  var role = str_(user && user.role).toUpperCase();
  var pusatHo = role === 'PUSAT' && !(user.regionIds || []).length;
  if (role !== 'MASTER_ADMIN' && !pusatHo) throw httpError_(401, 'Login master atau pusat HO diperlukan');
}

function prop_(k) {
  var v = PropertiesService.getScriptProperties().getProperty(k);
  if (!v) throw new Error('Script Property ' + k + ' belum diisi');
  return v;
}

function need_(v, name) {
  var s = str_(v);
  if (!s) throw httpError_(400, name + ' wajib diisi');
  if (s.length > 200) throw httpError_(400, name + ' terlalu panjang');
  return s;
}

// Baris lama bisa tersimpan sebagai Date. Diubah balik ke teks yyyy-MM-dd HH:mm:ss zona Jakarta.
function tsText_(v) {
  return v instanceof Date ? Utilities.formatDate(v, TZ, 'yyyy-MM-dd HH:mm:ss') : str_(v);
}

function str_(v) {
  return v == null ? '' : String(v).trim();
}

function httpError_(status, msg) {
  var e = new Error(msg);
  e.status = status;
  return e;
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
