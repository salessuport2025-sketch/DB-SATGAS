/**
 * DB-SATGAS: backend Apps Script (satu pintu untuk semua aksi).
 * Deploy: Deploy > New deployment > Web app. Execute as: Me (akun Sales Support). Who has access: Anyone.
 * Script Properties yang wajib diisi: RESPONSE_SHEET_ID (ID Sheet response), ADMIN_PASSWORD.
 * Sheet WS hanya dibaca. Jangan pernah menulis ke sana.
 */
var WS_SHEET_ID = '1k2wXzVDoWC-z053JyOxjRpNwxoMC4yAu_2r7slTs_nE';
var DRIVE_ROOT_ID = '1e0A4Vmaw4RTur7cikjjo55_VqjG-_fw-';
var CATEGORIES = ['pra_ops', 'modular', 'tenda', 'istirahat', 'branding', 'equipment'];
var RESPONSE_HEADER = ['id', 'timestamp', 'modular', 'titik', 'uploader']
  .concat(CATEGORIES.map(function (c) { return 'link_' + c; }))
  .concat(CATEGORIES.map(function (c) { return 'status_' + c; }));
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

function readLocations_() {
  var ws = SpreadsheetApp.openById(WS_SHEET_ID).getSheetByName('WS');
  var n = ws.getLastRow();
  var rows = n >= 8 ? ws.getRange(8, 9, n - 7, 3).getValues() : []; // I=modular, J=maps, K=titik
  var base = rows.map(function (r) {
    return { modular: str_(r[0]), maps: str_(r[1]), titik: str_(r[2]) };
  });
  return base.filter(function (x) { return x.titik; }).concat(readExtra_());
}

function readExtra_() {
  var sh = extraSheet_();
  var n = sh.getLastRow();
  if (n < 2) return [];
  return sh.getRange(2, 1, n - 1, 2).getValues()
    .map(function (r) { return { modular: str_(r[0]), titik: str_(r[1]), maps: '' }; })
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
  sh.appendRow([id, Utilities.formatDate(now, TZ, 'yyyy-MM-dd HH:mm:ss'), modular, titik, uploader]
    .concat(links)
    .concat(CATEGORIES.map(function () { return ''; })));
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
  if (status !== '' && status !== 'diterima') throw httpError_(400, 'status tidak valid');
  var row = readResponses_().filter(function (o) { return o.id === str_(p.id); })[0];
  if (!row) throw httpError_(404, 'id tidak ditemukan');
  if (!row.links[kategori]) throw httpError_(400, 'tidak ada foto ' + kategori + ' untuk id ini');
  // Kolom status dimulai dari kolom L (12) untuk pra_ops, lalu berurutan.
  responseSheet_().getRange(row.row, 12 + CATEGORIES.indexOf(kategori)).setValue(status);
  return { ok: true };
}

// Titik publik: satu titik per SPBU. Foto "diterima" dipakai. Kalau kategori belum punya foto diterima, pakai foto terbaru.
function publicPoints_() {
  var locs = {};
  readLocations_().forEach(function (l) { locs[l.modular + '|' + l.titik] = l; });

  var groups = {};
  readResponses_().forEach(function (o) {
    var k = o.modular + '|' + o.titik;
    (groups[k] = groups[k] || []).push(o);
  });

  return Object.keys(groups).map(function (k) {
    var rows = groups[k].sort(function (a, b) { return a.timestamp < b.timestamp ? 1 : -1; });
    var areas = {};
    CATEGORIES.forEach(function (c) {
      var urls = rows.filter(function (o) { return o.status[c] === 'diterima' && o.links[c]; })
        .map(function (o) { return thumb_(o.links[c], 'w1000'); });
      if (!urls.length) {
        var terbaru = rows.filter(function (o) { return o.links[c]; })[0];
        if (terbaru) urls = [thumb_(terbaru.links[c], 'w1000')];
      }
      areas[c] = urls; // selalu 6 kunci, array kosong kalau belum ada foto
    });
    var snapshot = CATEGORIES.map(function (c) { return areas[c][0]; }).filter(Boolean)[0] || null;
    var loc = locs[k] || {};
    return { modular: rows[0].modular, titik: rows[0].titik, maps: loc.maps || '', snapshot_url: snapshot, areas: areas };
  }).filter(function (p) {
    return CATEGORIES.some(function (c) { return p.areas[c].length > 0; });
  });
}

// ---------- Sheet response ----------

// Kolom: A id, B timestamp, C modular, D titik, E uploader, F-K link (6 kategori), L-Q status (6 kategori).
function responseSheet_() {
  var sh = SpreadsheetApp.openById(prop_('RESPONSE_SHEET_ID')).getSheetByName('response');
  if (!sh) throw new Error('Tab "response" tidak ada');
  if (sh.getLastRow() === 0) sh.appendRow(RESPONSE_HEADER);
  return sh;
}

function readResponses_() {
  var sh = responseSheet_();
  var n = sh.getLastRow();
  if (n < 2) return [];
  return sh.getRange(2, 1, n - 1, RESPONSE_HEADER.length).getValues().map(function (r, i) {
    var o = { row: i + 2, id: str_(r[0]), timestamp: str_(r[1]), modular: str_(r[2]), titik: str_(r[3]),
      uploader: str_(r[4]), links: {}, status: {} };
    CATEGORIES.forEach(function (c, j) {
      o.links[c] = str_(r[5 + j]);
      o.status[c] = str_(r[11 + j]);
    });
    return o;
  }).filter(function (o) { return o.id; });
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

function checkAdmin_(p) {
  if (!p.adminKey || p.adminKey !== prop_('ADMIN_PASSWORD')) throw httpError_(401, 'Admin tidak valid');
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
