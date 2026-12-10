/**
 * DB-SATGAS: backend Apps Script (satu pintu untuk semua aksi).
 * Deploy: Deploy > New deployment > Web app. Execute as: Me (akun Sales Support). Who has access: Anyone.
 * Script Properties yang wajib diisi: RESPONSE_SHEET_ID (ID Sheet response).
 * Admin memakai cookie login Petrol Patrol (dicek lewat /api/auth/session), bukan password.
 * Sheet WS hanya dibaca. Jangan pernah menulis ke sana.
 */
var WS_SHEET_ID = '1k2wXzVDoWC-z053JyOxjRpNwxoMC4yAu_2r7slTs_nE';
var WS_FIRST_ROW = 7;                // baris 4 header, 5-6 subtotal, data mulai baris 7
var WS_STATUS_TITIK = 'Confirm ROS'; // hanya titik dengan status ini yang tampil
var WS_TAKEOUT_TIKOT = 'SMP';        // titik SMP (kolom Tikot) di-takeout dari tampilan publik
var DRIVE_ROOT_ID = '1e0A4Vmaw4RTur7cikjjo55_VqjG-_fw-';
var CATEGORIES = ['pra_ops', 'modular', 'tenda', 'istirahat', 'branding', 'equipment'];
// Label kategori seperti di respons Google Form (Foto 1 - Pra Ops, dst).
var CATEGORY_LABELS = { pra_ops: 'Pra Ops (Terra, Commisioning)', modular: 'Modular', tenda: 'Tenda Kemasan',
  istirahat: 'Tempat Istirahat (Tenda/Kontainer/Kontrakan)', branding: 'Branding & Signed (Totem, Sign Jarak, Spanduk Roll Banner)',
  equipment: 'Equipment Pendukung' };
// Nama lama di header sheet yang sudah ada. Dibaca sebagai alias supaya kolom lama tetap ketemu dan tidak ditambah ulang.
var OLD_CATEGORY_LABELS = { pra_ops: 'Pra Ops', istirahat: 'Tempat Istirahat', branding: 'Branding & Signed' };
// Layout sheet response, mengikuti respons Google Form: Timestamp, Lokasi Modular Satgas, Gmaps Titik Satgas (link Maps
// dari WS kolom J, hanya dibaca), Titik Satgas, Foto 1-6 (link file Drive; satu sel bisa berisi beberapa link dipisah
// baris baru), Uploader, ID, lalu Status per kategori (dipakai adminAccept_).
var RESPONSE_HEADER = ['Timestamp', 'Lokasi Modular Satgas', 'Gmaps Titik Satgas', 'Titik Satgas']
  .concat(CATEGORIES.map(function (c, i) { return 'Foto ' + (i + 1) + ' - ' + CATEGORY_LABELS[c]; }))
  .concat(['Uploader', 'ID'])
  .concat(CATEGORIES.map(function (c) { return 'Status ' + CATEGORY_LABELS[c]; }))
  .concat(CATEGORIES.map(function (c) { return 'Terpilih ' + CATEGORY_LABELS[c]; })) // foto utama per kategori (diisi admin)
  .concat(CATEGORIES.map(function (c) { return 'Tanggal Foto - ' + CATEGORY_LABELS[c]; })); // tanggal upload per foto, satu baris per foto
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
      case 'saveCoords': checkAdmin_(p); out = saveCoords_(p); break;
      case 'adminSubmissions': checkAdmin_(p); out = adminSubmissions_(p); break;
      case 'adminAccept': checkAdmin_(p); out = adminAccept_(p); break;
      case 'adminDeletePhoto': checkAdmin_(p); out = adminDeletePhoto_(p); break;
      case 'adminSelect': checkAdmin_(p); out = adminSelect_(p); break;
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
  var base = rows.filter(function (r) { return str_(r[5]) === WS_STATUS_TITIK && str_(r[3]) !== WS_TAKEOUT_TIKOT; })
    .map(function (r) {
      return { modular: str_(r[8]), maps: linkOf_(r[9]), titik: str_(r[10]), mor: str_(r[6]), kategori: str_(r[2]),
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
  // Tiap kategori menerima satu foto (string base64) atau beberapa (array). Setiap foto disimpan sebagai file Drive sendiri.
  var fotos = {};
  var total = 0;
  CATEGORIES.forEach(function (c) {
    var list = [].concat(photos[c] || []).map(function (x) { return str_(x); }).filter(Boolean);
    total += list.length;
    if (list.length) fotos[c] = list;
  });
  if (!total) throw httpError_(400, 'minimal satu foto');

  var now = new Date();
  var stamp = Utilities.formatDate(now, TZ, 'yyyy-MM-dd_HHmm');
  var nama = titik.replace(/[\\\/]/g, '-') + '_' + stamp;

  // Simpan semua foto dulu. Baris Sheet ditulis setelah semua berhasil. Beberapa foto dalam satu kategori
  // masuk ke satu sel, dipisah baris baru (seperti respons Google Form).
  var links = CATEGORIES.map(function (c) {
    if (!fotos[c]) return '';
    return fotos[c].map(function (raw, i) {
      var b64 = raw.replace(/^data:image\/\w+;base64,/, '');
      if (b64.length > MAX_PHOTO_CHARS) throw httpError_(413, 'foto ' + c + ' terlalu besar');
      var suffix = fotos[c].length > 1 ? '_' + (i + 1) : '';
      var blob = Utilities.newBlob(Utilities.base64Decode(b64), 'image/jpeg', nama + suffix + '.jpg');
      return folder_(c).createFile(blob).getUrl();
    }).join('\n');
  });

  // Tanggal per foto, satu baris per foto (urut sama dengan link). Kosong kalau kiriman tidak membawa tanggal.
  var dates = CATEGORIES.map(function (c) {
    var t = [].concat((p.dates || {})[c] || []);
    return fotos[c] && t.length ? "'" + fotos[c].map(function (x, i) { return str_(t[i]); }).join('\n') : '';
  });

  var id = Utilities.getUuid();
  var gmaps = mapsIndex_(readLocations_())[locKey_(modular, titik)] || ''; // kolom Gmaps: hanya dibaca dari WS
  var sh = responseSheet_();
  var width = Math.max(sh.getLastColumn(), RESPONSE_HEADER.length);
  // Apostrof di depan supaya Sheets menyimpan teks, bukan Date. Kolom diisi lewat nama header.
  var row = rowFor_(layoutOf_(sh), width, {
    timestamp: "'" + Utilities.formatDate(now, TZ, 'yyyy-MM-dd HH:mm:ss'), modular: modular, titik: titik, gmaps: gmaps,
    uploader: uploader, id: id, links: links, dates: dates });
  sh.getRange(sh.getLastRow() + 1, 1, 1, width).setValues([row]);
  return { id: id };
}

function folder_(kategori) {
  var root = DriveApp.getFolderById(DRIVE_ROOT_ID);
  var it = root.getFoldersByName(kategori);
  return it.hasNext() ? it.next() : root.createFolder(kategori);
}

// Admin hapus satu foto dari satu baris: link dibuang dari sel, file Drive dipindah ke sampah (bisa dipulihkan dari sampah).
// Kalau foto itu juga pilihan utama, pilihannya dikosongkan.
function adminDeletePhoto_(p) {
  var kategori = kategoriKey_(p.kategori);
  var link = str_(p.link);
  if (!kategori) throw httpError_(400, 'kategori tidak valid');
  if (!link) throw httpError_(400, 'link foto wajib diisi');
  var row = readResponses_().filter(function (o) { return o.id === str_(p.id); })[0];
  if (!row) throw httpError_(404, 'id tidak ditemukan');
  var lay = layoutOf_(responseSheet_());
  var left = linksOf_(row.links[kategori]).filter(function (l) { return l !== link; });
  if (left.length === linksOf_(row.links[kategori]).length) throw httpError_(404, 'foto tidak ditemukan pada baris ini');
  var sh = responseSheet_();
  sh.getRange(row.row, lay.photo[CATEGORIES.indexOf(kategori)] + 1).setValue(left.join('\n'));
  // Kalau tidak ada foto tersisa di kategori ini, status kategori ikut dikosongkan (tidak ada sisa di sheet).
  if (!left.length && lay.status[CATEGORIES.indexOf(kategori)] >= 0) {
    sh.getRange(row.row, lay.status[CATEGORIES.indexOf(kategori)] + 1).setValue('');
  }
  if (row.selected[kategori] === link && lay.selected[CATEGORIES.indexOf(kategori)] >= 0) {
    sh.getRange(row.row, lay.selected[CATEGORIES.indexOf(kategori)] + 1).setValue('');
  }
  var fileId = fileIdOf_(link);
  if (fileId) { try { DriveApp.getFileById(fileId).setTrashed(true); } catch (err) { /* file sudah tidak ada */ } }
  return { ok: true };
}

// Pilihan foto utama, satu per kategori per SPBU. items: [{modular, titik, kategori, id, link}] dengan link kosong untuk
// mengosongkan. Untuk setiap SPBU dan kategori, pilihan lama dihapus dulu, lalu link yang dipilih ditulis di barisnya.
function adminSelect_(p) {
  var items = Array.isArray(p.items) ? p.items : [];
  if (!items.length || items.length > 200) throw httpError_(400, 'items berisi 1 sampai 200 pilihan');
  var sh = responseSheet_();
  var lay = layoutOf_(sh);
  var rows = readResponses_();
  var byId = {};
  rows.forEach(function (o) { byId[o.id] = o; });
  var cleared = {};
  var changed = 0;
  items.forEach(function (it) {
    var kategori = kategoriKey_(it && it.kategori);
    if (!kategori) throw httpError_(400, 'kategori tidak valid');
    var col = lay.selected[CATEGORIES.indexOf(kategori)];
    if (col < 0) throw httpError_(500, 'kolom Terpilih ' + kategori + ' tidak ada di sheet response');
    var key = locKey_(str_(it.modular), str_(it.titik));
    var ck = key + '|' + kategori;
    if (!cleared[ck]) {
      cleared[ck] = true;
      rows.forEach(function (o) {
        if (locKey_(o.modular, o.titik) === key && o.selected[kategori]) {
          sh.getRange(o.row, col + 1).setValue('');
          o.selected[kategori] = '';
          changed++;
        }
      });
    }
    var link = str_(it.link);
    if (!link) return;
    var row = byId[str_(it.id)];
    if (!row || locKey_(row.modular, row.titik) !== key) throw httpError_(400, 'baris tidak cocok dengan SPBU');
    if (linksOf_(row.links[kategori]).indexOf(link) < 0) throw httpError_(400, 'foto tidak ada pada baris ini');
    sh.getRange(row.row, col + 1).setValue(link);
    row.selected[kategori] = link;
    changed++;
  });
  return { ok: true, changed: changed };
}

function fileIdOf_(url) {
  var m = /[?&]id=([\w-]+)|\/d\/([\w-]+)/.exec(url || '');
  return m ? (m[1] || m[2]) : '';
}

// ---------- Baca submisi ----------

function mine_(p) {
  var uploader = need_(p.uploader, 'uploader');
  var date = need_(p.date, 'date');
  return readResponses_()
    .filter(function (o) { return o.uploader === uploader && o.timestamp.indexOf(date) === 0; })
    .map(function (o) {
      return { id: o.id, created_at: isoTime_(o.timestamp), modular: o.modular, titik: o.titik, photos: thumbsAll_(o.links, 'w400') };
    });
}

// Kategori diterima dalam bentuk kunci (pra_ops) atau label tampilan (Pra Ops), lalu dinormalkan ke kunci.
var LABELS = { 'Pra Ops': 'pra_ops', 'Modular': 'modular', 'Tenda Kemasan': 'tenda',
  'Tempat Istirahat': 'istirahat', 'Branding & Signed': 'branding', 'Equipment Pendukung': 'equipment',
  'Pra Ops (Terra, Commisioning)': 'pra_ops', 'Tempat Istirahat (Tenda/Kontainer/Kontrakan)': 'istirahat',
  'Branding & Signed (Totem, Sign Jarak, Spanduk Roll Banner)': 'branding' };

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
      linksOf_(o.links[c]).forEach(function (link, i) {
        out.push({ id: o.id, created_at: isoTime_(o.timestamp), modular: o.modular, titik: o.titik, uploader: o.uploader,
          kategori: c, foto_url: thumb_(link, 'w1000') || link, link: link, status: o.status[c], tanggal: str_(o.dates[c].split(/\r?\n/)[i]),
          terpilih: !!o.selected[c] && o.selected[c] === link });
      });
    });
  });
  return out;
}

function adminAccept_(p) {
  var kategori = kategoriKey_(p.kategori);
  var status = str_(p.status);
  if (!kategori) throw httpError_(400, 'kategori tidak valid');
  if (status !== 'diterima' && status !== 'ditolak') throw httpError_(400, 'status tidak valid');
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
      var foto = [];
      rows.forEach(function (o) {
        linksOf_(o.links[c]).forEach(function (link) {
          if (o.status[c] === 'ditolak') return; // foto yang ditolak admin tidak tampil di publik
          foto.push({ url: thumb_(link, 'w1000'), status: o.status[c] === 'diterima' ? 'diterima' : 'menunggu' });
        });
      });
      // selalu 6 kunci, array kosong kalau belum ada foto
      areas[c] = foto.filter(function (f) { return f.status === 'diterima'; })
        .concat(foto.filter(function (f) { return f.status !== 'diterima'; }));
    });
    // Foto utama per kategori: yang dipilih admin (baris terbaru yang punya pilihan, dan tidak ditolak).
    var terpilih = {};
    CATEGORIES.forEach(function (c) {
      rows.forEach(function (o) {
        var sel = (o.selected || {})[c];
        if (terpilih[c] || !sel || o.status[c] === 'ditolak') return;
        if (linksOf_(o.links[c]).indexOf(sel) < 0) return;
        terpilih[c] = thumb_(sel, 'w1000') || null;
      });
      if (!terpilih[c]) terpilih[c] = null;
    });
    var snapshot = CATEGORIES.map(function (c) {
      var diterima = areas[c].filter(function (f) { return f.status === 'diterima'; })[0];
      return diterima ? diterima.url : null;
    }).filter(Boolean)[0] || null;
    var c = knownFor_(coords, loc);
    return { modular: loc.modular, titik: loc.titik, maps: loc.maps || '', mor: loc.mor || '', kategori: loc.kategori || '',
      jumlah_modular: typeof loc.jumlah_modular === 'number' ? loc.jumlah_modular : null,
      jumlah_tenda: typeof loc.jumlah_tenda === 'number' ? loc.jumlah_tenda : null,
      lat: c ? c.lat : null, lng: c ? c.lng : null, snapshot_url: snapshot, areas: areas, terpilih: terpilih };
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

// Kolom sheet response: A Timestamp, B Lokasi Modular, C Gmaps, D Titik, E-J Foto 1-6 (link Drive), K Uploader, L ID, M-R status.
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
  return { named: false, id: 0, timestamp: 1, modular: 2, gmaps: -1, titik: 3, uploader: 4,
    photo: [5, 6, 7, 8, 9, 10], status: [11, 12, 13, 14, 15, 16], selected: [-1, -1, -1, -1, -1, -1], date: [-1, -1, -1, -1, -1, -1], missing: [] };
}

// Peta kolom (indeks mulai 0) dari baris header. Nama yang tidak ada bernilai -1 dan masuk missing.
function layoutFrom_(header) {
  var names = header.map(normHead_);
  var at = function (name) {
    var i = names.indexOf(normHead_(name));
    if (i < 0) Object.keys(OLD_CATEGORY_LABELS).forEach(function (c) {
      if (i < 0 && name.indexOf(CATEGORY_LABELS[c]) >= 0) i = names.indexOf(normHead_(name.split(CATEGORY_LABELS[c]).join(OLD_CATEGORY_LABELS[c])));
    });
    return i;
  };
  if (at('Titik Satgas') < 0 || at('Lokasi Modular Satgas') < 0) return legacyLayout_();
  return {
    named: true,
    timestamp: at('Timestamp'), modular: at('Lokasi Modular Satgas'), gmaps: at('Gmaps Titik Satgas'), titik: at('Titik Satgas'),
    uploader: at('Uploader'), id: at('ID'),
    photo: CATEGORIES.map(function (c, i) { return at('Foto ' + (i + 1) + ' - ' + CATEGORY_LABELS[c]); }),
    status: CATEGORIES.map(function (c) { return at('Status ' + CATEGORY_LABELS[c]); }),
    selected: CATEGORIES.map(function (c) { return at('Terpilih ' + CATEGORY_LABELS[c]); }),
    date: CATEGORIES.map(function (c) { return at('Tanggal Foto - ' + CATEGORY_LABELS[c]); }),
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
  put(lay.gmaps, v.gmaps || '');
  put(lay.titik, v.titik);
  put(lay.uploader, v.uploader);
  put(lay.id, v.id);
  CATEGORIES.forEach(function (c, j) { put(lay.photo[j], v.links[j] || ''); put(lay.date[j], v.dates[j] || ''); });
  return row;
}

// Format resmi: kolom header yang belum ada ditambahkan. Kolom Gmaps disisipkan tepat sesudah Lokasi Modular, lalu diisi
// dari WS untuk baris yang titiknya cocok. Data di kanannya ikut bergeser, tidak ada yang tertimpa. Sheet format lama tidak disentuh.
function ensureResponseLayout_(sh) {
  if (sh.getLastRow() === 0) { sh.appendRow(RESPONSE_HEADER); return; }
  var lay0 = layoutOf_(sh);
  if (!lay0.named || !lay0.missing.length) return;
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var lay = layoutOf_(sh);
    if (!lay.named || !lay.missing.length) return; // sudah diperbaiki proses lain
    if (lay.missing.indexOf('Gmaps Titik Satgas') >= 0) insertGmapsColumn_(sh, lay);
    var lay2 = layoutOf_(sh);
    if (lay2.missing.length) {
      var last = sh.getLastColumn();
      sh.getRange(1, last + 1, 1, lay2.missing.length).setValues([lay2.missing]);
    }
  } finally {
    lock.releaseLock();
  }
}

// Sisipkan kolom Gmaps tepat di kanan Lokasi Modular, lalu isi dengan link Maps dari WS (kolom J) untuk baris yang cocok.
function insertGmapsColumn_(sh, lay) {
  sh.insertColumnAfter(lay.modular + 1);
  sh.getRange(1, lay.modular + 2, 1, 1).setValues([['Gmaps Titik Satgas']]);
  var lay2 = layoutOf_(sh);
  var n = sh.getLastRow();
  if (n < 2) return;
  var idx = mapsIndex_(readLocations_());
  var width = Math.max(sh.getLastColumn(), RESPONSE_HEADER.length);
  var vals = sh.getRange(2, 1, n - 1, width).getValues().map(function (r) {
    return [idx[locKey_(r[lay2.modular], r[lay2.titik])] || ''];
  });
  sh.getRange(2, lay2.gmaps + 1, n - 1, 1).setValues(vals);
}

// Peta kunci titik -> link Maps dari daftar WS. Yang dipakai link pertama yang tidak kosong.
function mapsIndex_(locs) {
  var idx = {};
  locs.forEach(function (l) {
    var k = locKey_(l.modular, l.titik);
    if (l.maps && !idx[k]) idx[k] = l.maps;
  });
  return idx;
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
      uploader: str_(at(lay.uploader)), id: str_(at(lay.id)), links: {}, status: {}, selected: {}, dates: {} };
    CATEGORIES.forEach(function (c, j) {
      o.links[c] = str_(at(lay.photo[j]));
      o.dates[c] = str_(at(lay.date[j]));
      o.status[c] = str_(at(lay.status[j]));
      o.selected[c] = str_(at(lay.selected[j]));
    });
    return o;
  }).filter(function (o) { return o.id; });
}

// ---------- Koordinat dari link Google Maps ----------

var PUBLIC_COORDS_BUDGET_MS = 8000;  // /api/public/points: batas waktu resolusi per panggilan
var WARM_COORDS_BUDGET_MS = 270000;  // aksi warmCoords: batas waktu per panggilan (di bawah 6 menit)

// Tab coords di Sheet response: link, lat, lng, titik (kolom D, opsional). Hasil yang sudah pernah berhasil disimpan permanen.
// Titik (nama titik, misalnya "KM 36 A") dipakai untuk mencocokkan kalau link di WS tidak berguna, misalnya link rute.
function coordsSheet_() {
  var ss = SpreadsheetApp.openById(prop_('RESPONSE_SHEET_ID'));
  var sh = ss.getSheetByName('coords');
  if (!sh) {
    sh = ss.insertSheet('coords');
    sh.appendRow(['link', 'lat', 'lng', 'titik']);
  } else if (!str_(sh.getRange(1, 4).getValue())) {
    sh.getRange(1, 4).setValue('titik');
  }
  return sh;
}

// Baca tab coords. Angka boleh berformat koma desimal (3,6) atau titik (3.6). Baris tanpa koordinat wajar dilewati.
// Baris dengan link rute (/maps/dir/) tetap dibaca: baris tab adalah keputusan manual. Penolakan link rute
// hanya berlaku pada hasil resolusi otomatis (resolveMapsDetail_).
// Hasil: { link: {lat, lng} } dan { 'titik:<nama>': {lat, lng} }. Baris terakhir menang. Link boleh kosong kalau titik diisi.
function readCoords_() {
  var sh = coordsSheet_();
  var n = sh.getLastRow();
  var map = {};
  if (n < 2) return map;
  sh.getRange(2, 1, n - 1, 4).getValues().forEach(function (r) {
    var link = str_(r[0]);
    var titik = normText_(r[3]);
    if (!link && !titik) return;
    var lat = numDec_(r[1]), lng = numDec_(r[2]);
    if (!validCoord_(lat, lng)) return;
    if (link) map[link] = { lat: lat, lng: lng };
    if (titik) map[coordKeyTitik_(titik)] = { lat: lat, lng: lng };
  });
  return map;
}

// Kunci nama titik di peta koordinat. Awalan titik: tidak bisa bentrok dengan link (selalu diawali http) atau teks koordinat.
function coordKeyTitik_(titik) {
  return 'titik:' + normText_(titik);
}

// Koordinat satu titik WS dari peta koordinat: lewat link dulu, lalu lewat nama titik. Null kalau tidak ada.
function knownFor_(known, loc) {
  var link = linkOf_(loc.maps);
  if (link && known[link]) return known[link];
  var t = normText_(loc.titik);
  return (t && known[coordKeyTitik_(t)]) || null;
}

// Angka dari sel: angka biasa, atau teks dengan koma desimal ("-6,2"). Selain itu NaN.
function numDec_(v) {
  if (typeof v === 'number') return v;
  var s = str_(v).replace(/\s+/g, '').replace(',', '.');
  return s === '' ? NaN : Number(s);
}

// Pusat peta default. Koordinat yang jatuh di sini bukan lokasi titik, jadi ditolak.
var COORD_CENTERS = [{ lat: 0.4126382, lng: 100.8438019 }];

// Koordinat wajar: dalam rentang lat/lng dan bukan pusat peta.
function validCoord_(lat, lng) {
  if (!isFinite(lat) || !isFinite(lng)) return false;
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return false;
  return !COORD_CENTERS.some(function (c) {
    return Math.abs(c.lat - lat) < 1e-6 && Math.abs(c.lng - lng) < 1e-6;
  });
}

// Link rute (/maps/dir/) menunjuk jalur, bukan titik. Koordinat di dalamnya tidak dipakai.
function isDirLink_(s) {
  return /\/maps\/dir\//i.test(String(s || ''));
}

// Batas daftar gagal di balasan, batas item jalur cadangan saveCoords, dan batas redirect.
var FAILED_LIST_MAX = 50;
var SAVE_COORDS_MAX = 200;
var MAPS_MAX_HOPS = 6;
// Header seperti browser biasa. Tanpa User-Agent, Google bisa mengirim halaman lain.
var MAPS_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  'Accept-Language': 'id-ID,id;q=0.9,en;q=0.8'
};

// Selesaikan koordinat untuk link yang belum ada, sampai batas waktu habis. Yang berhasil disimpan ke tab coords.
// Link yang gagal ditandai 1 jam supaya tidak menghabiskan waktu di setiap panggilan (kecuali force).
// pending = link yang belum punya koordinat: gagal (failed), tidak dicoba karena batas waktu (deferred),
// atau gagal dalam 1 jam terakhir (recent). noLink = titik tanpa link Maps.
function fillCoords_(locs, budgetMs, force) {
  var start = Date.now();
  var known = readCoords_();
  var cache = CacheService.getScriptCache();
  var fresh = [];
  var failed = [];
  var seenLinks = {};
  var attempted = {};
  var deferred = 0;
  var recent = 0;
  var noLink = 0;
  locs.forEach(function (loc) {
    var link = linkOf_(loc.maps);
    if (!link) { if (!knownFor_(known, loc)) noLink++; return; }
    seenLinks[link] = true;
    if (knownFor_(known, loc)) return; // sudah ada di tab coords, lewat link atau nama titik
    if (attempted[link]) return;
    attempted[link] = true;
    if (!force && cache.get(cacheKey_('miss:', link))) { recent++; return; }
    if (Date.now() - start > budgetMs) { deferred++; return; }
    var d = coordsFor_(link);
    if (d.ok) {
      known[link] = { lat: d.lat, lng: d.lng };
      fresh.push([link, d.lat, d.lng, '']);
    } else {
      cache.put(cacheKey_('miss:', link), '1', 3600);
      failed.push({ titik: str_(loc.titik), link: link, reason: d.reason, code: d.code || 0, finalUrl: d.finalUrl || link });
    }
  });
  if (fresh.length) {
    var lock = LockService.getScriptLock();
    lock.waitLock(20000);
    try {
      var sh = coordsSheet_();
      sh.getRange(sh.getLastRow() + 1, 1, fresh.length, 4).setValues(fresh);
    } finally {
      lock.releaseLock();
    }
  }
  return {
    coords: known,
    total: Object.keys(seenLinks).length,
    saved: fresh.length,
    pending: failed.length + recent + deferred,
    failedCount: failed.length,
    failed: failed.slice(0, FAILED_LIST_MAX),
    deferred: deferred,
    recent: recent,
    noLink: noLink
  };
}

// Aksi admin: selesaikan semua koordinat sekarang (dibatasi 4,5 menit). Jalankan ulang kalau masih ada yang pending.
// Balasan: total (link unik), saved, pending, failedCount, dan failed (titik, link, reason, code, finalUrl; maksimal 50).
// Ringkasan dan setiap kegagalan juga masuk Logger (Executions).
function warmCoords_() {
  var t0 = Date.now();
  var r = fillCoords_(readLocations_(), WARM_COORDS_BUDGET_MS, true);
  var out = { total: r.total, saved: r.saved, pending: r.pending, failedCount: r.failedCount,
    deferred: r.deferred, recent: r.recent, noLink: r.noLink, failed: r.failed, ms: Date.now() - t0 };
  Logger.log('warmCoords total=' + out.total + ' saved=' + out.saved + ' pending=' + out.pending +
    ' gagal=' + out.failedCount + ' ditunda=' + out.deferred + ' tanpaLink=' + out.noLink + ' ms=' + out.ms);
  r.failed.forEach(function (f) {
    Logger.log('warmCoords gagal: ' + f.titik + ' | ' + f.link + ' | ' + f.reason + ' | HTTP ' + f.code + ' | akhir ' + f.finalUrl);
  });
  return out;
}

// Koordinat untuk satu link, beserta alasannya kalau gagal. Tab coords dibaca dulu (lewat readCoords_);
// fungsi ini hanya dipakai untuk link yang belum ada di tab. Hasil berhasil di-cache 6 jam (kunci maps3:),
// dan hanya hasil yang wajar yang disimpan. Awalan maps3: membuang cache lama.
function coordsFor_(link) {
  var s = linkOf_(link);
  if (!s) return { ok: false, reason: 'tidak ada link', code: 0, finalUrl: '' };
  var cache = CacheService.getScriptCache();
  var hit = cache.get(cacheKey_('maps3:', s));
  if (hit) {
    var c = JSON.parse(hit);
    if (validCoord_(c.lat, c.lng)) return { ok: true, lat: c.lat, lng: c.lng, code: 0, finalUrl: s };
  }
  var d;
  try {
    d = resolveMapsDetail_(s);
  } catch (err) {
    d = { ok: false, reason: 'error: ' + err, code: 0, finalUrl: s };
  }
  if (d.ok) cache.put(cacheKey_('maps3:', s), JSON.stringify({ lat: d.lat, lng: d.lng }), 21600);
  else Logger.log('resolveMaps_ gagal untuk ' + s + ': ' + d.reason);
  return d;
}

function resolveMaps_(url) {
  var d = coordsFor_(url);
  return d.ok ? { lat: d.lat, lng: d.lng } : null;
}

// Ikuti redirect sampai koordinat ketemu. Balasan: {ok, lat, lng, code, finalUrl} atau {ok:false, reason, code, finalUrl}.
// code = status HTTP terakhir, finalUrl = alamat terakhir yang dibuka.
function resolveMapsDetail_(url) {
  var cur = url;
  var code = 0;
  for (var hop = 0; hop <= MAPS_MAX_HOPS; hop++) {
    if (isDirLink_(cur)) return { ok: false, reason: 'link rute (/maps/dir/), bukan titik', code: code, finalUrl: cur };
    var direct = parseCoords_(cur);
    if (direct) {
      if (validCoord_(direct.lat, direct.lng)) return { ok: true, lat: direct.lat, lng: direct.lng, code: code, finalUrl: cur };
      return { ok: false, reason: 'koordinat pusat peta, ditolak', code: code, finalUrl: cur };
    }
    var res;
    try {
      res = UrlFetchApp.fetch(cur, { followRedirects: false, muteHttpExceptions: true, headers: MAPS_HEADERS });
    } catch (err) {
      return { ok: false, reason: 'fetch gagal: ' + err, code: code, finalUrl: cur };
    }
    code = res.getResponseCode();
    var headers = res.getHeaders();
    var loc = headers['Location'] || headers['location'];
    if (code >= 300 && code < 400) {
      if (!loc) return { ok: false, reason: 'redirect HTTP ' + code + ' tanpa Location', code: code, finalUrl: cur };
      var next = absUrl_(loc);
      cur = continueOf_(next) || next;
      continue;
    }
    if (code >= 400) return { ok: false, reason: 'HTTP ' + code, code: code, finalUrl: cur };
    var c = coordsInHtml_(res.getContentText());
    if (c) return { ok: true, lat: c.lat, lng: c.lng, code: code, finalUrl: cur };
    var consent = /consent\.google\./.test(cur) ? 'halaman persetujuan Google, ' : '';
    return { ok: false, reason: consent + 'tidak menemukan koordinat di halaman', code: code, finalUrl: cur };
  }
  return { ok: false, reason: 'lebih dari ' + MAPS_MAX_HOPS + ' redirect', code: code, finalUrl: cur };
}

// Link dari isi sel: URL http(s) pertama dalam teks, atau teks koordinat "lat, lng" yang langsung dibaca.
// Teks lain (misalnya "Take Out Info PPN") menghasilkan ''. Spasi di ujung dibuang.
function linkOf_(v) {
  var s = str_(v);
  if (!s) return '';
  var m = /https?:\/\/[^\s"'<>]+/i.exec(s);
  if (m) return m[0].replace(/[.,;]+$/, '');
  return parseCoords_(s) ? s : '';
}

// Alamat dari header Location. Google kadang mengirim alamat tanpa host.
function absUrl_(loc) {
  if (/^https?:\/\//i.test(loc)) return loc;
  if (loc.indexOf('//') === 0) return 'https:' + loc;
  return 'https://www.google.com' + (loc.charAt(0) === '/' ? '' : '/') + loc;
}

// Halaman persetujuan cookie Google (consent.google.com) menyimpan tujuan di parameter continue=.
function continueOf_(u) {
  if (!/consent\.google\./.test(u)) return '';
  var m = /[?&]continue=([^&#]+)/.exec(u);
  if (!m) return '';
  try { return decodeURIComponent(m[1].replace(/\+/g, '%20')); } catch (err) { return ''; }
}

// Cari link Google Maps di isi halaman (meta refresh, skrip, atau tautan). Escape \/ dan & dibuka dulu.
function coordsInHtml_(html) {
  var text = String(html).replace(/\\u0026/g, '&').replace(/&amp;/g, '&').replace(/\\\//g, '/');
  var re = /https:\/\/(?:www\.)?google\.com\/maps\/(?:place|search|@)[^"'\s<>\\]*/g;
  var m;
  while ((m = re.exec(text))) {
    var c = parseCoords_(m[0]);
    if (c && validCoord_(c.lat, c.lng)) return c;
  }
  return null;
}

// Aksi admin cadangan: isi koordinat dari luar (misalnya diambil manual). Koordinat disimpan ke tab coords, bukan ke WS.
// Item {titik, modular?, lat, lng} dicari lewat link Maps titik di WS; item {maps, lat, lng} memakai link itu langsung.
// Link yang sudah ada di tab coords diganti. Balasan: received, saved (jumlah link), updated, added, skippedCount, skipped.
function saveCoords_(p) {
  var items = Array.isArray(p.items) ? p.items : [];
  if (!items.length) throw httpError_(400, 'items kosong');
  if (items.length > SAVE_COORDS_MAX) throw httpError_(400, 'maksimal ' + SAVE_COORDS_MAX + ' item per panggilan');
  var locs = readLocations_();
  var updates = {};
  var skipped = [];
  items.forEach(function (raw, i) {
    var it = raw && typeof raw === 'object' ? raw : {};
    var label = str_(it.titik) || str_(it.maps) || 'item ' + (i + 1);
    var lat = str_(it.lat) === '' ? NaN : Number(it.lat);
    var lng = str_(it.lng) === '' ? NaN : Number(it.lng);
    if (!validCoord_(lat, lng)) {
      skipped.push({ titik: label, reason: 'lat/lng tidak valid' });
      return;
    }
    var links = [];
    var nama = str_(it.titik); // disimpan ke kolom D; kalau lewat WS, pakai ejaan dari WS
    if (str_(it.maps)) {
      var direct = linkOf_(it.maps);
      if (direct) links.push(direct);
    } else {
      var wantT = normText_(it.titik);
      var wantM = normText_(it.modular);
      var ada = false;
      locs.forEach(function (loc) {
        if (!wantT || normText_(loc.titik) !== wantT) return;
        if (wantM && normText_(loc.modular) !== wantM) return;
        ada = true;
        if (loc.maps) { links.push(loc.maps); nama = str_(loc.titik); }
      });
      if (!links.length) {
        skipped.push({ titik: label, reason: ada ? 'titik tidak punya link Maps di WS' : 'titik tidak ditemukan di WS' });
        return;
      }
    }
    if (!links.length) { skipped.push({ titik: label, reason: 'link Maps tidak valid' }); return; }
    // Input manual: link rute (/maps/dir/) boleh, karena koordinat dari orang sudah berupa titik.
    // Nama titik ikut disimpan di kolom D supaya titik bisa dicocokkan lewat nama.
    links.forEach(function (link) { updates[link] = { lat: lat, lng: lng, titik: nama }; });
  });
  var w = { updated: 0, added: 0 };
  if (Object.keys(updates).length) {
    var lock = LockService.getScriptLock();
    lock.waitLock(20000);
    try {
      w = writeCoords_(updates);
    } finally {
      lock.releaseLock();
    }
  }
  return { received: items.length, saved: Object.keys(updates).length, updated: w.updated, added: w.added,
    skippedCount: skipped.length, skipped: skipped.slice(0, FAILED_LIST_MAX) };
}

// Tulis koordinat per link: baris yang sudah ada diganti (kolom titik dibiarkan kalau tidak diisi),
// yang belum ada ditambahkan di bawah. Panggil di dalam lock.
function writeCoords_(updates) {
  var sh = coordsSheet_();
  var n = sh.getLastRow();
  var rows = n >= 2 ? sh.getRange(2, 1, n - 1, 4).getValues() : [];
  var rowOf = {};
  rows.forEach(function (r, i) { var link = str_(r[0]); if (link) rowOf[link] = i; });
  var added = [];
  var updated = 0;
  Object.keys(updates).forEach(function (link) {
    var u = updates[link];
    if (rowOf[link] !== undefined) {
      rows[rowOf[link]] = [link, u.lat, u.lng, u.titik || str_(rows[rowOf[link]][3])];
      updated++;
    } else {
      added.push([link, u.lat, u.lng, u.titik || '']);
    }
  });
  if (updated) sh.getRange(2, 1, rows.length, 4).setValues(rows);
  if (added.length) sh.getRange(sh.getLastRow() + 1, 1, added.length, 4).setValues(added);
  return { updated: updated, added: added.length };
}

function normText_(v) {
  return str_(v).replace(/\s+/g, ' ').toLowerCase();
}

// Ambil {lat, lng} dari link Google Maps. Pola: !3d!4d, @lat,lng, ?q= / ll= / query= / center=, atau teks "lat, lng".
function parseCoords_(input) {
  var s = str_(input);
  if (!s) return null;
  try { s = decodeURIComponent(s); } catch (err) { /* pakai teks asli */ }
  var patterns = [
    /!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/,
    /!2m2!1d(-?\d+\.\d+)!2d(-?\d+\.\d+)/, // link dir: pin tujuan, urutan lng lalu lat (sebelum @, yang berupa tengah peta)
    /@(-?\d+\.\d+),\s*(-?\d+\.\d+)/,
    /\/maps\/search\/(-?\d+\.\d+)(?:,|\+|%20|\s)+(-?\d+\.\d+)/i,
    /\/maps\/place\/(-?\d+\.\d+),\s*(-?\d+\.\d+)/,
    /[?&](?:q|ll|query|center)=(-?\d+\.\d+)\s*,\s*(-?\d+\.\d+)/,
    /^\s*(-?\d+\.\d+)\s*,\s*(-?\d+\.\d+)\s*$/
  ];
  for (var i = 0; i < patterns.length; i++) {
    var m = s.match(patterns[i]);
    if (!m) continue;
    var a = Number(m[1]), b = Number(m[2]);
    var lat = i === 1 ? b : a, lng = i === 1 ? a : b;
    if (Math.abs(lat) <= 90 && Math.abs(lng) <= 180) return { lat: lat, lng: lng };
  }
  return null;
}

// ---------- Jalankan dari editor Apps Script (tanpa login admin) ----------
// Fungsi di bawah tidak lewat doPost, jadi tidak bisa dipanggil dari web. Pilih namanya di dropdown Run, lalu Run.
// Hasilnya masuk Logger (Executions) dan tab coords_log di Sheet response (bukan WS).

// Tab coords_log: satu baris ringkasan per jalan, plus satu baris per link yang gagal.
function coordsLogSheet_() {
  var ss = SpreadsheetApp.openById(prop_('RESPONSE_SHEET_ID'));
  var sh = ss.getSheetByName('coords_log');
  if (!sh) {
    sh = ss.insertSheet('coords_log');
    sh.appendRow(['waktu', 'jenis', 'titik', 'link', 'alasan', 'kode_http', 'url_akhir', 'ringkasan']);
  }
  return sh;
}

function nowText_() {
  return Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm:ss');
}

function writeCoordsLog_(jenis, summaryJson, failures) {
  var sh = coordsLogSheet_();
  var t = nowText_();
  var rows = [[t, jenis, '', '', '', '', '', summaryJson]];
  (failures || []).forEach(function (f) {
    rows.push([t, 'gagal', f.titik, f.link, f.reason, f.code, f.finalUrl, '']);
  });
  sh.getRange(sh.getLastRow() + 1, 1, rows.length, 8).setValues(rows);
}

// Selesaikan koordinat sekarang (sampai batas 4,5 menit), lalu catat ringkasan dan setiap link yang gagal beserta alasannya.
function runWarm() {
  var out = warmCoords_();
  var json = JSON.stringify(out);
  Logger.log('runWarm ' + json);
  writeCoordsLog_('warm', json, out.failed);
  return out;
}

// Hitung titik unik di WS dan berapa yang sudah punya koordinat. Tidak mengambil koordinat baru.
function runCoordsReport() {
  var known = readCoords_();
  var locs = uniqueLocs_(readLocations_());
  var r = { titik: locs.length, dengan_link: 0, tanpa_link: 0, berkoordinat: 0, tanpa_koordinat: 0 };
  locs.forEach(function (loc) {
    var link = linkOf_(loc.maps);
    if (!link) { r.tanpa_link++; return; }
    r.dengan_link++;
    if (knownFor_(known, loc)) r.berkoordinat++;
    else r.tanpa_koordinat++;
  });
  var json = JSON.stringify(r);
  Logger.log('runCoordsReport ' + json);
  writeCoordsLog_('laporan', json, []);
  return r;
}

// ---------- Utilitas ----------

// Semua foto per kategori sebagai thumbnail: {kategori: [url, ...]}. Kategori tanpa foto tidak ikut.
function thumbsAll_(links, sz) {
  var out = {};
  CATEGORIES.forEach(function (c) {
    var list = linksOf_(links[c]).map(function (l) { return thumb_(l, sz); }).filter(Boolean);
    if (list.length) out[c] = list;
  });
  return out;
}

// Isi sel foto: satu link, atau beberapa link dipisah baris baru. Hasilnya daftar link tanpa spasi di ujung.
function linksOf_(s) {
  return String(s || '').split(/\r?\n/).map(str_).filter(Boolean);
}

// Link Drive (open?id=ID atau /d/ID/) jadi URL thumbnail. Hanya jalan kalau file bisa dilihat publik.
function thumb_(url, sz) {
  var m = /[?&]id=([\w-]+)|\/d\/([\w-]+)/.exec(url || '');
  var id = m ? (m[1] || m[2]) : '';
  return id ? 'https://drive.google.com/thumbnail?id=' + id + '&sz=' + sz : '';
}

// Admin dicek di Cloudflare Pages (sesi Petrol Patrol). Pages mengirim ADMIN_SHARED_SECRET yang sama dengan
// Script Property ADMIN_SHARED_SECRET. Tidak ada UrlFetchApp di sini, jadi tidak butuh izin external_request.
function checkAdmin_(p) {
  var secret = PropertiesService.getScriptProperties().getProperty('ADMIN_SHARED_SECRET') || '';
  if (!secret) throw httpError_(500, 'ADMIN_SHARED_SECRET belum diatur di Script Properties');
  if (str_(p.adminSecret) !== secret) throw httpError_(401, 'Login master atau pusat HO diperlukan');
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
