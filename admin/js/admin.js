/* Dashboard admin foto SATGAS. Logika murni diuji di tests/, tampilan dipasang jika ada document. */
(function (root) {
  'use strict';

  var CATEGORIES = ['Pra Ops (Terra, Commisioning)', 'Modular', 'Tenda Kemasan', 'Tempat Istirahat (Tenda/Kontainer/Kontrakan)', 'Branding & Signed (Totem, Sign Jarak, Spanduk Roll Banner)', 'Equipment Pendukung'];
  var PAGE_SIZES = [25, 50, 100];

  // Backend mengirim kunci (pra_ops, dst.). Diubah ke label agar cocok dengan CATEGORIES.
  var KEY_TO_LABEL = {
    pra_ops: 'Pra Ops (Terra, Commisioning)',
    modular: 'Modular',
    tenda: 'Tenda Kemasan',
    istirahat: 'Tempat Istirahat (Tenda/Kontainer/Kontrakan)',
    branding: 'Branding & Signed (Totem, Sign Jarak, Spanduk Roll Banner)',
    equipment: 'Equipment Pendukung'
  };

  // Balikan API bisa berupa array atau { items: [...] }. Kategori diubah ke label.
  function normalize(data) {
    var list = Array.isArray(data) ? data : (data && Array.isArray(data.items) ? data.items : []);
    return list.map(function (it) {
      var label = KEY_TO_LABEL[it.kategori];
      return label ? Object.assign({}, it, { kategori: label }) : it;
    });
  }

  // Satu baris = satu SPBU (Lokasi Modular + Titik). Hitung submisi dan foto Diterima per kategori.
  function groupRows(items) {
    var map = new Map();
    items.forEach(function (it) {
      var modular = it.modular || '';
      var titik = it.titik || '';
      var key = modular + '\u0001' + titik;
      if (!map.has(key)) {
        var diterima = {};
        var ada = {};
        CATEGORIES.forEach(function (c) { diterima[c] = 0; ada[c] = 0; });
        map.set(key, { key: key, modular: modular, titik: titik, submisi: 0, diterima: diterima, ada: ada, items: [] });
      }
      var row = map.get(key);
      row.submisi += 1;
      row.items.push(it);
      if (it.status === 'diterima' && Object.prototype.hasOwnProperty.call(row.diterima, it.kategori)) {
        row.diterima[it.kategori] += 1;
      }
      if (it.status !== 'ditolak' && Object.prototype.hasOwnProperty.call(row.ada, it.kategori)) {
        row.ada[it.kategori] += 1;
      }
    });
    return Array.from(map.values()).sort(byLokasi);
  }

  function byLokasi(a, b) {
    return a.modular.localeCompare(b.modular, 'id') || a.titik.localeCompare(b.titik, 'id');
  }

  // Semua SPBU dari /api/locations (59 titik). Titik tanpa submisi tetap ada dengan angka 0.
  function allRows(items, locs) {
    var rows = groupRows(items);
    var have = {};
    rows.forEach(function (r) { have[r.key] = true; });
    (locs || []).forEach(function (l) {
      var modular = l.modular || '';
      var titik = l.titik || '';
      var key = modular + '\u0001' + titik;
      if (have[key]) return;
      have[key] = true;
      var zero = {}, none = {};
      CATEGORIES.forEach(function (c) { zero[c] = 0; none[c] = 0; });
      rows.push({ key: key, modular: modular, titik: titik, submisi: 0, diterima: zero, ada: none, items: [] });
    });
    return rows.sort(byLokasi);
  }

  function filterRows(rows, q) {
    var needle = String(q || '').trim().toLowerCase();
    if (!needle) return rows;
    return rows.filter(function (r) {
      return (r.modular + ' ' + r.titik).toLowerCase().indexOf(needle) !== -1;
    });
  }

  // Galeri semua foto: filter Region (MOR dari /api/locations), kategori, dan kata di Lokasi Modular atau Titik. Urut lokasi lalu upload.
  function galleryItems(items, locs, f) {
    var region = {};
    (locs || []).forEach(function (l) { region[(l.modular || '') + '\u0001' + (l.titik || '')] = l.mor || ''; });
    var needle = String(f.q || '').trim().toLowerCase();
    return items.filter(function (it) {
      if (!itemLink(it)) return false;
      if (f.kategori && it.kategori !== f.kategori) return false;
      if (f.region && region[(it.modular || '') + '\u0001' + (it.titik || '')] !== f.region) return false;
      if (f.offKat && f.offKat[it.kategori]) return false;
      if (f.offMor && f.offMor[region[(it.modular || '') + '\u0001' + (it.titik || '')] || '']) return false;
      return !needle || ((it.modular || '') + ' ' + (it.titik || '')).toLowerCase().indexOf(needle) !== -1;
    }).sort(function (a, b) {
      return (a.modular || '').localeCompare(b.modular || '', 'id') || (a.titik || '').localeCompare(b.titik || '', 'id') || byUpload(a, b);
    });
  }

  function regionNames(locs) {
    return Array.from(new Set((locs || []).map(function (l) { return l.mor || ''; }).filter(Boolean))).sort(function (a, b) { return a.localeCompare(b, 'id'); });
  }

  function paginate(rows, page, size) {
    var pages = Math.max(1, Math.ceil(rows.length / size));
    var p = Math.min(Math.max(1, page), pages);
    return { page: p, pages: pages, total: rows.length, rows: rows.slice((p - 1) * size, p * size) };
  }

  // Format dd/mm/yyyy. Tanggal tidak valid menjadi "-".
  function fmtDate(value) {
    var d = new Date(value);
    if (isNaN(d.getTime())) return '-';
    var p = function (n) { return String(n).padStart(2, '0'); };
    return p(d.getDate()) + '/' + p(d.getMonth() + 1) + '/' + d.getFullYear();
  }

  // Hanya http(s) atau path relatif yang boleh jadi sumber gambar. javascript: dan data: ditolak.
  function safeImgUrl(url) {
    if (!url) return '';
    try {
      var u = new URL(String(url), 'https://relatif.invalid/');
      var ok = u.protocol === 'https:' || u.protocol === 'http:' || u.origin === 'https://relatif.invalid';
      return ok ? String(url) : '';
    } catch (e) {
      return '';
    }
  }

  // Thumbnail Drive kadang belum siap untuk file baru. Cadangannya: file asli lewat uc?export=view (sama dengan js/core.js).
  function driveFullUrl(url) {
    var m = /drive\.google\.com\/thumbnail\?id=([\w-]+)/.exec(String(url || ''));
    return m ? 'https://drive.google.com/uc?export=view&id=' + m[1] : '';
  }

  // Urutan cadangan untuk thumbnail Drive: uc?export=view, lalu lh3 (gambar langsung).
  function driveFallbacks(url) {
    var m = /drive\.google\.com\/thumbnail\?id=([\w-]+)/.exec(String(url || ''));
    if (!m) return [];
    return ['https://drive.google.com/uc?export=view&id=' + m[1], 'https://lh3.googleusercontent.com/d/' + m[1] + '=w1000'];
  }

  function itemLink(it) { return it.link || it.foto_url || ''; }

  function byUpload(a, b) { return String(a.created_at).localeCompare(String(b.created_at)); }

  // Foto utama satu kategori: pilihan admin kalau masih Diterima, lalu Diterima pertama, lalu pilihan admin, lalu foto pertama. Yang ditolak tidak pernah jadi utama.
  function mainOf(items, cat, pick) {
    var cands = items.filter(function (x) { return x.kategori === cat && itemLink(x) && x.status !== 'ditolak'; }).sort(byUpload);
    var chosen = cands.filter(function (x) { return itemLink(x) === pick; })[0];
    if (chosen && chosen.status === 'diterima') return chosen;
    return cands.filter(function (x) { return x.status === 'diterima'; })[0] || chosen || cands[0] || null;
  }

  // Foto pertama tiap kategori yang belum punya Diterima. Foto ini otomatis jadi Diterima.
  function defaultDiterima(items) {
    return CATEGORIES.reduce(function (out, cat) {
      var cands = items.filter(function (x) { return x.kategori === cat && itemLink(x) && x.status !== 'ditolak'; }).sort(byUpload);
      var sudah = items.some(function (x) { return x.kategori === cat && x.status === 'diterima'; });
      if (!sudah && cands[0] && cands[0].status !== 'diterima') out.push(cands[0]);
      return out;
    }, []);
  }

  // Login memakai cookie sesi (lihat /login). Kalau 401, sesi sudah habis.
  function request(url, init) {
    var headers = { 'Content-Type': 'application/json' };
    return fetch(url, Object.assign({}, init, { headers: headers })).then(function (res) {
      if (res.status === 401) { var e = new Error('Sesi habis'); e.status = 401; throw e; }
      if (!res.ok) {
        // Pesan dari server (field error) ditampilkan supaya penyebabnya terlihat. Kalau tidak ada, pakai kode status.
        return res.json().catch(function () { return {}; }).then(function (body) {
          throw new Error((body && body.error) || 'Server menolak permintaan (' + res.status + ')');
        });
      }
      return res.json().catch(function () { return {}; });
    });
  }

  // Klien asli: semua data dari API (tanpa data contoh).
  function createClient() {
    return {
      list: function () {
        // Daftar SPBU dari /api/locations, digabung dengan submisi foto. Kalau submisi gagal (mis. izin Apps Script),
        // daftar SPBU tetap tampil dan pesan galatnya dikembalikan untuk ditampilkan.
        // Dua permintaan dibuat terpisah. Kalau salah satu gagal, yang lain tetap dipakai dan galatnya ditampilkan.
        var subs = request('/api/admin/submissions', { method: 'GET' }).then(normalize, function (err) {
          if (err.status === 401) throw err;
          return { error: 'Foto: ' + err.message };
        });
        var locs = request('/api/locations', { method: 'GET' }).then(function (r) {
          return Array.isArray(r) ? r : { error: 'Daftar SPBU: respons tidak valid' };
        }, function (err) {
          if (err.status === 401) throw err;
          return { error: 'Daftar SPBU: ' + err.message };
        });
        return Promise.all([subs, locs]).then(function (r) {
          var subsErr = r[0] && !Array.isArray(r[0]) ? r[0].error : '';
          var locsErr = r[1] && !Array.isArray(r[1]) ? r[1].error : '';
          return {
            items: subsErr ? [] : r[0],
            locs: locsErr ? [] : r[1],
            error: [subsErr, locsErr].filter(Boolean).join(' | ')
          };
        });
      },
      accept: function (body) {
        return request('/api/admin/accept', { method: 'POST', body: JSON.stringify(body) });
      },
      remove: function (body) {
        return request('/api/admin/photo-delete', { method: 'POST', body: JSON.stringify(body) });
      },
      select: function (body) {
        return request('/api/admin/select', { method: 'POST', body: JSON.stringify(body) });
      }
    };
  }

  // Kotak Pilih Semua: penuh kalau semua kategori dicentang, sebagian (indeterminate) kalau hanya sebagian.
  function catAllState(on, total) {
    return { checked: total > 0 && on === total, indeterminate: on > 0 && on < total };
  }

  var core = {
    CATEGORIES: CATEGORIES,
    catAllState: catAllState,
    PAGE_SIZES: PAGE_SIZES,
    normalize: normalize,
    groupRows: groupRows,
    allRows: allRows,
    filterRows: filterRows,
    galleryItems: galleryItems,
    regionNames: regionNames,
    paginate: paginate,
    fmtDate: fmtDate,
    safeImgUrl: safeImgUrl,
    driveFallbacks: driveFallbacks,
    driveFullUrl: driveFullUrl,
    itemLink: itemLink,
    byUpload: byUpload,
    mainOf: mainOf,
    defaultDiterima: defaultDiterima,
    createClient: createClient
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = core;
  if (typeof document !== 'undefined') initUi(core);

  function initUi(c) {
    var $ = function (id) { return document.getElementById(id); };
    var client = c.createClient();
    var state = { items: [], locs: [], busy: {}, q: '', page: 1, size: 25, openKey: null, pick: {}, cats: [c.CATEGORIES[0]] };
    var itemLink = c.itemLink;
    var byUpload = c.byUpload;

    // Foto utama per SPBU: kategori -> link yang dipilih. Diisi dari data server saat detail dibuka.

    function pickMap(row) {
      if (!state.pick[row.key]) {
        var m = {};
        row.items.forEach(function (x) { if (x.terpilih && x.link) m[x.kategori] = x.link; });
        state.pick[row.key] = m;
      }
      return state.pick[row.key];
    }

    // Jadikan foto ini utama untuk kategorinya. Satu kategori hanya punya satu utama.
    function setMain(row, it) {
      pickMap(row)[it.kategori] = itemLink(it);
      setGalleryMsg('');
      refresh();
    }

    // Hapus satu foto. Dialog konfirmasi dulu; file Drive hanya dipindah ke sampah (bisa dipulihkan).
    function onDelete(it) {
      var ok = root.confirm('Hapus foto ' + it.kategori + ' dari SPBU ' + it.titik + '?\n\nFile di Drive dipindah ke sampah.');
      if (!ok) return;
      setGalleryMsg('');
      client.remove({ id: it.id, kategori: it.kategori, link: itemLink(it) }).then(function () {
        state.items = state.items.filter(function (x) { return x !== it; });
        var row = findRow(keyOfItem(it));
        if (row && pickMap(row)[it.kategori] === itemLink(it)) pickMap(row)[it.kategori] = '';
        if (gpopItem === it) closeGpop();
        refresh();
      }).catch(function (err) {
        setGalleryMsg('Gagal menghapus foto: ' + err.message);
        refresh();
      });
    }

    // Simpan pilihan: satu foto utama per kategori untuk SPBU ini. Kategori tanpa foto tidak ikut.
    function saveSelection() {
      var row = findRow(state.openKey);
      if (!row) return closeDetail();
      var m = pickMap(row);
      var items = [];
      var utama = {};
      c.CATEGORIES.forEach(function (cat) {
        var inCat = row.items.filter(function (x) { return x.kategori === cat && itemLink(x); });
        if (!inCat.length) return;
        var main = c.mainOf(row.items, cat, m[cat]);
        utama[cat] = main;
        items.push({ modular: row.modular, titik: row.titik, kategori: cat, id: (main || inCat[0]).id, link: main ? itemLink(main) : '' });
      });
      if (!items.length) return closeDetail();
      setGalleryMsg('');
      $('detailSave').disabled = true;
      client.select({ items: items }).then(function () {
        row.items.forEach(function (x) { x.terpilih = utama[x.kategori] === x; });
        items.forEach(function (x) { m[x.kategori] = x.link; });
        $('detailSave').disabled = false;
        closeDetail();
      }).catch(function (err) {
        $('detailSave').disabled = false;
        setGalleryMsg('Gagal menyimpan pilihan: ' + err.message);
      });
    }

    // Hitungan sama dengan status di kartu: jumlah foto Diterima dibanding semua foto SPBU ini.
    function pickCountText(row) {
      var foto = row.items.filter(function (x) { return itemLink(x); });
      var diterima = foto.filter(function (x) { return x.status === 'diterima'; }).length;
      return diterima + ' / ' + foto.length + ' foto diterima';
    }

    function el(tag, attrs, kids) {
      var n = document.createElement(tag);
      Object.keys(attrs || {}).forEach(function (k) {
        if (k === 'text') n.textContent = attrs[k];
        else if (k === 'on') Object.keys(attrs.on).forEach(function (ev) { n.addEventListener(ev, attrs.on[ev]); });
        else n.setAttribute(k, attrs[k]);
      });
      (kids || []).forEach(function (k) { n.appendChild(typeof k === 'string' ? document.createTextNode(k) : k); });
      return n;
    }

    function findRow(key) {
      return c.allRows(state.items, state.locs).find(function (r) { return r.key === key; });
    }

    function renderTable() {
      var rows = c.filterRows(c.allRows(state.items, state.locs), state.q);
      var pg = c.paginate(rows, state.page, state.size);
      state.page = pg.page;
      var tbody = $('rows');
      tbody.textContent = '';
      if (!pg.rows.length) {
        tbody.appendChild(el('tr', {}, [el('td', { colspan: 3 + c.CATEGORIES.length, text: 'Tidak ada data' })]));
      }
      pg.rows.forEach(function (r) {
        var open = function () { openDetail(r.key); };
        var sudah = c.CATEGORIES.filter(function (cat) { return r.ada[cat] > 0; }).length;
        var cells = [el('td', { class: 'sticky c1', text: r.modular }), el('td', { text: r.titik }),
          el('td', { class: 'num', text: sudah + '/' + c.CATEGORIES.length })];
        c.CATEGORIES.forEach(function (cat) {
          cells.push(r.ada[cat]
            ? el('td', { class: 'num ok', text: '✓ ' + r.ada[cat] })
            : el('td', { class: 'num muted', text: '–' }));
        });
        tbody.appendChild(el('tr', { tabindex: '0', on: { click: open, keydown: function (e) { if (e.key === 'Enter') open(); } } }, cells));
      });
      $('summary').textContent = pg.total + ' SPBU';
      $('pageInfo').textContent = 'Halaman ' + pg.page + ' dari ' + pg.pages;
      $('prev').disabled = pg.page <= 1;
      $('next').disabled = pg.page >= pg.pages;
      updateTblNav();
    }

    // Tombol geser tabel: nonaktif di ujung. Dipanggil setiap tabel dirender, digeser, atau layar diubah ukurannya.
    function updateTblNav() {
      var tw = $('tableWrap');
      $('tblLeft').disabled = tw.scrollLeft <= 0;
      $('tblRight').disabled = tw.scrollLeft + tw.clientWidth >= tw.scrollWidth - 1;
    }
    function stepTable(dir) { $('tableWrap').scrollBy({ left: dir * 240, behavior: 'smooth' }); }

    function openLightbox(src, alt) {
      $('lbImg').src = src;
      $('lbImg').alt = alt;
      $('lightbox').showModal();
    }

    // Pesan galat tampil di detail, di galeri, dan di popup galeri (yang sedang terbuka).
    function setGalleryMsg(text) { ['galleryMsg', 'gMsg', 'gpMsg'].forEach(function (id) { $(id).textContent = text || ''; }); }

    function card(it) {
      var src = c.safeImgUrl(it.foto_url);
      var media = src
        ? el('img', { src: src, alt: 'Foto ' + it.kategori + ' dari ' + (it.uploader || '-'), loading: 'lazy',
          on: {
            click: function () { openLightbox(this.src, this.alt); },
            error: function () {
              // Thumbnail Drive belum siap untuk file baru: coba sumber cadangan berurutan.
              var alts = c.driveFallbacks(this.src);
              var i = Number(this.getAttribute('data-fb') || 0);
              if (i < alts.length) { this.setAttribute('data-fb', String(i + 1)); this.src = alts[i]; }
            }
          } })
        : el('div', { class: 'noimg', text: 'Foto tidak tersedia' });
      var diterima = it.status === 'diterima';
      var ditolak = it.status === 'ditolak';
      var badge = diterima ? 'Diterima' : ditolak ? 'Ditolak' : 'Menunggu';
      var row = findRow(state.openKey);
      var picked = !!row && c.mainOf(row.items, it.kategori, pickMap(row)[it.kategori]) === it;
      var pickBtn = el('button', {
        type: 'button', class: 'btn-pick' + (picked ? ' is-on' : ''), 'aria-pressed': String(picked),
        text: picked ? '★ Foto utama' : '☆ Jadikan utama',
        on: { click: function () { setMain(row, it); } }
      });
      if (ditolak) pickBtn.disabled = true;
      var delBtn = el('button', {
        type: 'button', class: 'btn-del', text: 'Hapus foto',
        on: { click: function () { onDelete(it); } }
      });
      return el('article', { class: 'photo-row' + (diterima ? ' is-diterima' : ditolak ? ' is-ditolak' : '') }, [
        el('figure', { class: 'photo-media' }, [
          media,
          el('figcaption', {}, [
            el('div', { class: 'photo-cat', text: it.kategori }),
            el('div', { class: 'muted', text: (it.uploader || '-') + ' · ' + c.fmtDate(it.created_at) + ' · ' + badge }),
            /^\d{4}-\d{2}-\d{2}$/.test(it.tanggal || '') ? el('div', { class: 'muted', text: 'Tanggal foto: ' + it.tanggal.split('-').reverse().join('/') }) : ''
          ])
        ]),
        el('div', { class: 'photo-pick' }, [pickBtn, delBtn])
      ]);
    }

    function renderDetail() {
      var row = findRow(state.openKey);
      if (!row) { closeDetail(); return; }
      $('detailTitle').textContent = row.titik;
      $('detailSub').textContent = row.modular;
      renderTabs(row);
      renderPhotos(row);
      $('pickCount').textContent = pickCountText(row);
    }

    // Foto dari kategori yang dicentang, urut sesuai daftar kategori. Judul kategori menandai batas tiap kategori.
    function renderPhotos(row) {
      var list = $('photoList');
      list.textContent = '';
      c.CATEGORIES.filter(function (cat) { return state.cats.indexOf(cat) >= 0; }).forEach(function (cat) {
        var photos = row.items.filter(function (x) { return x.kategori === cat; }).sort(byUpload);
        list.appendChild(el('h2', { class: 'cat-title', text: cat + ' · ' + photos.length + ' foto' }));
        if (!photos.length) list.appendChild(el('p', { class: 'muted', text: 'Belum ada foto untuk kategori ini.' }));
        photos.forEach(function (it) { list.appendChild(card(it)); });
      });
      if (!state.cats.length) list.appendChild(el('p', { class: 'muted', text: 'Pilih minimal satu kategori.' }));
    }

    // Dropdown kategori dengan kotak centang. Angka di tiap kategori = jumlah foto di kategori itu.
    function renderTabs(row) {
      var box = $('catTabs');
      box.textContent = '';
      c.CATEGORIES.forEach(function (cat) {
        var n = row.items.filter(function (x) { return x.kategori === cat; }).length;
        var cb = el('input', { type: 'checkbox', class: 'cat-cb', value: cat });
        cb.checked = state.cats.indexOf(cat) >= 0;
        box.appendChild(el('label', {}, [cb, ' ' + cat + ' (' + n + ')']));
      });
      syncTabs();
    }

    // Isi ringkasan dropdown dan kotak Pilih Semua (penuh, sebagian, atau kosong) dari kotak yang tercentang.
    function syncTabs() {
      var boxes = Array.prototype.slice.call($('catTabs').querySelectorAll('.cat-cb'));
      var on = boxes.filter(function (b) { return b.checked; }).length;
      var st = c.catAllState(on, boxes.length);
      $('catAll').checked = st.checked;
      $('catAll').indeterminate = st.indeterminate;
      $('catSummary').textContent = st.checked ? 'Semua kategori' : on ? on + ' dari ' + boxes.length + ' kategori dipilih' : 'Pilih kategori';
    }

    function refresh() {
      renderTable();
      if (!$('detail').hidden) renderDetail();
      renderGallery();
      if ($('gpop').open) renderGpop();
    }

    // ---------- Galeri semua foto (Lihat semua foto) ----------
    var GAL_STEP = 60;
    var gal = { offKat: {}, offMor: {}, limit: GAL_STEP }; // kategori dan MOR yang TIDAK dicentang
    var gpopItem = null;
    var ctxItem = null;

    function keyOfItem(it) { return (it.modular || '') + '\u0001' + (it.titik || ''); }
    function shortLabel(cat) { return cat.split(' (')[0]; }
    function captionOf(it) { return shortLabel(it.kategori) + ' - ' + it.titik; }

    // Gambar dengan cadangan Drive (sama dengan kartu SPBU).
    function thumbImg(it, alt) {
      var img = el('img', { src: c.safeImgUrl(it.foto_url), alt: alt, loading: 'lazy' });
      img.addEventListener('error', function () {
        var alts = c.driveFallbacks(this.src);
        var i = Number(this.getAttribute('data-fb') || 0);
        if (i < alts.length) { this.setAttribute('data-fb', String(i + 1)); this.src = alts[i]; }
      });
      return img;
    }

    // Filter Kategori dan MOR berbentuk dropdown checkbox, sama dengan galeri publik.
    function fillGalleryFilters() {
      var box = function (id, items, off) {
        $(id).textContent = '';
        var acts = el('div', { class: 'gal-dd-actions' }, [
          el('button', { type: 'button', 'data-gal': id, 'data-act': 'all', text: 'Semua' }),
          el('button', { type: 'button', 'data-gal': id, 'data-act': 'none', text: 'Hapus pilihan' })
        ]);
        $(id).appendChild(acts);
        items.forEach(function (it) {
          var cb = el('input', { type: 'checkbox', value: it[0] });
          cb.checked = !off[it[0]];
          $(id).appendChild(el('label', {}, [cb, ' ' + it[1]]));
        });
      };
      box('gKat', c.CATEGORIES.map(function (cat) { return [cat, shortLabel(cat)]; }), gal.offKat);
      var mors = c.regionNames(state.locs).map(function (m) { return [m, m]; });
      if (state.locs.some(function (l) { return !l.mor; })) mors.push(['', 'Tanpa MOR']);
      box('gMor', mors, gal.offMor);
      updateGalDd();
    }
    // Teks dropdown: "semua", "tidak ada", atau "3 dari 6".
    function updateGalDd() {
      var text = function (label, total, off) {
        var on = total - Object.keys(off).filter(function (k) { return off[k]; }).length;
        return label + ': ' + (on === total ? 'semua' : on === 0 ? 'tidak ada' : on + ' dari ' + total);
      };
      $('gKat-dd').querySelector('summary').textContent = text('Kategori', c.CATEGORIES.length, gal.offKat);
      $('gMor-dd').querySelector('summary').textContent = text('MOR', $('gMor').querySelectorAll('label').length, gal.offMor);
    }

    function showGallery(on) {
      $('gallery').hidden = !on;
      $('app').hidden = on;
      $('detail').hidden = true;
      setGalleryMsg('');
      if (on) {
        fillGalleryFilters();
        applyGA();
        window.scrollTo(0, 0);
      } else {
        renderTable();
      }
      renderGallery();
    }

    function renderGallery() {
      if ($('gallery').hidden) return;
      var all = c.galleryItems(state.items, state.locs, gal);
      var shown = all.slice(0, gal.limit);
      var grid = $('gGrid');
      grid.textContent = '';
      if (!shown.length) grid.appendChild(el('p', { class: 'muted g-empty', text: 'Tidak ada foto yang cocok dengan filter.' }));
      shown.forEach(function (it) {
        var main = it.status === 'diterima';
        var pick = el('button', { type: 'button', class: 'g-act', text: main ? 'Utama' : 'Jadikan utama' });
        pick.disabled = main;
        var del = el('button', { type: 'button', class: 'g-act danger', text: 'Hapus' });
        pick.addEventListener('click', function (e) { e.stopPropagation(); setStatus(it, 'diterima'); });
        del.addEventListener('click', function (e) { e.stopPropagation(); onDelete(it); });
        var card = el('div', { class: 'g-card' + (main ? ' is-diterima' : ''), role: 'listitem' }, [
          el('button', { type: 'button', class: 'g-open', 'aria-label': captionOf(it) + ', buka pratinjau' }, [
            thumbImg(it, captionOf(it)),
            el('span', { class: 'g-cap', text: captionOf(it) })
          ]),
          el('div', { class: 'g-acts' }, [pick, del])
        ]);
        card.querySelector('.g-open').addEventListener('click', function () { openGpop(it); });
        grid.appendChild(card);
      });
      $('gSummary').textContent = all.length + ' foto' + (all.length > shown.length ? ', menampilkan ' + shown.length : '');
      $('gMore').hidden = all.length <= shown.length;
    }

    function openGpop(it) {
      gpopItem = it;
      renderGpop();
      $('gpop').showModal();
      $('gpClose').focus();
    }

    function renderGpop() {
      var it = gpopItem;
      if (!it) return;
      $('gpCap').textContent = captionOf(it);
      $('gpImg').src = c.safeImgUrl(it.foto_url);
      var badge = it.status === 'diterima' ? 'Diterima' : it.status === 'ditolak' ? 'Ditolak' : 'Menunggu';
      $('gpMeta').textContent = (it.uploader || '-') + ' · ' + c.fmtDate(it.created_at) + ' · ' + badge;
      $('gpAccept').disabled = it.status === 'diterima' || !!state.busy[it.id];
      $('gpDel').disabled = !!state.busy[it.id];
    }

    function closeGpop() {
      gpopItem = null;
      if ($('gpop').open) $('gpop').close();
    }

    function openCtx(e, it) {
      ctxItem = it;
      var m = $('ctx');
      m.style.left = Math.min(e.clientX, window.innerWidth - 180) + 'px';
      m.style.top = Math.min(e.clientY, window.innerHeight - 140) + 'px';
      m.hidden = false;
      $('ctxAccept').disabled = it.status === 'diterima';
      $('ctxView').focus();
    }

    function closeCtx() {
      ctxItem = null;
      $('ctx').hidden = true;
    }

    // Detail SPBU tampil sebagai halaman penuh (bukan popup), menggantikan daftar.
    function openDetail(key) {
      state.openKey = key;
      state.cats = [c.CATEGORIES[0]];
      $('catDrop').open = false;
      var r0 = findRow(key);
      if (r0) pickMap(r0);
      setGalleryMsg('');
      renderDetail();
      $('app').hidden = true;
      $('detail').hidden = false;
      window.scrollTo(0, 0);
      if (r0) autoDiterima(r0);
    }

    // Foto pertama tiap kategori dibuat Diterima (dan jadi utama) kalau kategori itu belum punya yang Diterima.
    // Dikirim satu per satu supaya tidak banyak permintaan bersamaan ke server.
    function autoDiterima(row) {
      return c.defaultDiterima(row.items).reduce(function (p, it) {
        return p.then(function () { return setStatus(it, 'diterima'); });
      }, Promise.resolve());
    }

    function closeDetail() {
      state.openKey = null;
      $('detail').hidden = true;
      $('app').hidden = false;
      renderTable();
    }

    // Diterima atau Tolak per foto. Tampilan langsung berubah, dikembalikan jika server menolak.
    function setStatus(it, next) {
      if (state.busy[it.id] || it.status === next) return Promise.resolve();
      var prev = it.status;
      it.status = next;
      state.busy[it.id] = true;
      setGalleryMsg('');
      refresh();
      return client.accept({ id: it.id, kategori: it.kategori, status: next })
        .catch(function (err) {
          it.status = prev;
          setGalleryMsg('Gagal menyimpan: ' + err.message);
        })
        .then(function () {
          delete state.busy[it.id];
          refresh();
        });
    }

    function showError(msg) { $('pageMsg').textContent = msg || ''; }

    function load() {
      return client.list().then(function (data) {
        state.items = data.items;
        state.locs = data.locs;
        showError(data.error ? 'Data belum lengkap: ' + data.error : '');
        refresh();
      }).catch(function (err) {
        if (err && err.status === 401) return;
        state.items = [];
        state.locs = [];
        showError('Data belum bisa dimuat: ' + (err && err.message ? err.message : 'kesalahan tidak diketahui'));
        refresh();
      });
    }

    $('logout').addEventListener('click', function () {
      fetch('/api/auth/logout', { method: 'POST' }).finally(function () { location.replace('/'); });
    });

    $('search').addEventListener('input', function (e) {
      state.q = e.target.value;
      state.page = 1;
      renderTable();
    });

    $('pageSize').innerHTML = c.PAGE_SIZES.map(function (n) { return '<option value="' + n + '">' + n + '</option>'; }).join('');
    $('pageSize').addEventListener('change', function (e) {
      state.size = Number(e.target.value);
      state.page = 1;
      renderTable();
    });

    $('prev').addEventListener('click', function () { state.page -= 1; renderTable(); });
    $('next').addEventListener('click', function () { state.page += 1; renderTable(); });
    $('detailBack').addEventListener('click', closeDetail);
    $('detailSave').addEventListener('click', saveSelection);
    $('catDrop').addEventListener('change', function (e) {
      var boxes = Array.prototype.slice.call($('catTabs').querySelectorAll('.cat-cb'));
      if (e.target.id === 'catAll') boxes.forEach(function (b) { b.checked = e.target.checked; });
      state.cats = boxes.filter(function (b) { return b.checked; }).map(function (b) { return b.value; });
      syncTabs();
      var row = findRow(state.openKey);
      if (row) renderPhotos(row);
    });
    $('lbClose').addEventListener('click', function () { $('lightbox').close(); });

    $('tblLeft').addEventListener('click', function () { stepTable(-1); });
    $('tblRight').addEventListener('click', function () { stepTable(1); });
    $('tableWrap').addEventListener('scroll', updateTblNav, { passive: true });
    window.addEventListener('resize', updateTblNav);
    $('tableWrap').addEventListener('keydown', function (e) {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault();
      stepTable(e.key === 'ArrowLeft' ? -1 : 1);
    });

    // Ukuran galeri admin: sama dengan galeri publik. Kolom 1..6 dan baris 1..4 diatur pegangan; foto mengisi bingkai.
    var GA = { maxCols: 6, maxRows: 4, minRows: 1, gap: 8, frame: 12 };
    var ga = (function () { try { return JSON.parse(localStorage.getItem('galSizeAdmin')) || {}; } catch (e) { return {}; } })();
    ga = { cols: ga.cols || 6, rows: ga.rows || 4, sb: ga.sb || 0 };
    function gaClamp(v, lo, hi) { return Math.min(hi, Math.max(lo, Math.round(v))); }
    function gaParent() { return $('gFrame').parentElement; }
    function gaColW(cols) { return (gaParent().clientWidth - GA.frame - ga.sb - (cols - 1) * GA.gap) / cols; }
    function gaRowH() { return gaColW(ga.cols) * 0.75 + GA.gap; }
    function applyGA() {
      if (!gaParent().clientWidth) return;
      ga.cols = gaClamp(ga.cols, 1, GA.maxCols);
      ga.rows = gaClamp(ga.rows, GA.minRows, GA.maxRows);
      $('gGrid').style.setProperty('--cols', ga.cols);
      $('gScroll').style.height = (ga.rows * gaRowH() - GA.gap) + 'px';
      var sb = $('gScroll').offsetWidth - $('gScroll').clientWidth;
      if (sb !== ga.sb && sb >= 0) { ga.sb = sb; applyGA(); return; }
      $('gVal').textContent = ga.cols + ' × ' + ga.rows;
      Array.prototype.forEach.call(document.querySelectorAll('#gFrame .gal-edge'), function (h) {
        var wide = h.dataset.edge === 'r' || h.dataset.edge === 'l';
        h.setAttribute('aria-valuenow', String(wide ? ga.cols : ga.rows));
        h.setAttribute('aria-valuetext', wide ? ga.cols + ' kolom' : ga.rows + ' baris');
      });
      $('gHandle').setAttribute('aria-valuetext', ga.cols + ' kolom, ' + ga.rows + ' baris');
    }
    function saveGA() { try { localStorage.setItem('galSizeAdmin', JSON.stringify(ga)); } catch (e) {} }
    function setGEdit(on) {
      $('gFrame').classList.toggle('is-editing', on);
      $('gEdit').textContent = on ? 'Selesai' : 'Atur ukuran';
      $('gEdit').setAttribute('aria-pressed', String(on));
      if (!on) saveGA();
    }
    if (window.ResizeObserver) new ResizeObserver(applyGA).observe(gaParent());
    $('gEdit').addEventListener('click', function () { setGEdit(!$('gFrame').classList.contains('is-editing')); });
    // Pegangan sudut: kolom dan baris. Pegangan tepi: kanan dan kiri = kolom, atas dan bawah = baris (keluar = bertambah).
    // Gerak pegangan dikelompokkan per frame (rAF) supaya bingkai halus, tanpa lompatan.
    var gaRaf = 0;
    function scheduleGA() { if (!gaRaf) gaRaf = requestAnimationFrame(function () { gaRaf = 0; applyGA(); }); }
    function bindGaHandle(h, edge) {
      var d = null;
      h.addEventListener('pointerdown', function (e) {
        d = { x: e.clientX, y: e.clientY, cols: ga.cols, rows: ga.rows, cw: gaColW(ga.cols) + GA.gap, rh: gaRowH() };
        h.setPointerCapture(e.pointerId); $('gFrame').classList.add('is-drag'); e.preventDefault();
      });
      h.addEventListener('pointermove', function (e) {
        if (!d) return;
        var dx = e.clientX - d.x, dy = e.clientY - d.y;
        if (edge === 'corner') { ga.cols = d.cols + Math.round(dx / d.cw); ga.rows = d.rows + Math.round(dy / d.rh); }
        if (edge === 'r') ga.cols = d.cols + Math.round(dx / d.cw);
        if (edge === 'l') ga.cols = d.cols - Math.round(dx / d.cw);
        if (edge === 'b') ga.rows = d.rows + Math.round(dy / d.rh);
        if (edge === 't') ga.rows = d.rows - Math.round(dy / d.rh);
        scheduleGA();
      });
      var end = function () { if (d) { d = null; $('gFrame').classList.remove('is-drag'); applyGA(); saveGA(); } };
      h.addEventListener('pointerup', end);
      h.addEventListener('pointercancel', end);
      h.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' || e.key === 'Enter') { e.preventDefault(); setGEdit(false); return; }
        var map = {
          corner: { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] },
          r: { ArrowRight: [1, 0], ArrowLeft: [-1, 0] }, l: { ArrowLeft: [1, 0], ArrowRight: [-1, 0] },
          b: { ArrowDown: [0, 1], ArrowUp: [0, -1] }, t: { ArrowUp: [0, 1], ArrowDown: [0, -1] }
        }[edge][e.key];
        if (!map) return;
        e.preventDefault();
        ga.cols += map[0]; ga.rows += map[1];
        applyGA(); saveGA();
      });
    }
    bindGaHandle($('gHandle'), 'corner');
    Array.prototype.forEach.call(document.querySelectorAll('#gFrame .gal-edge'), function (h) { bindGaHandle(h, h.dataset.edge); });
    $('viewGallery').addEventListener('click', function () { gal.limit = GAL_STEP; showGallery(true); });
    $('gBack').addEventListener('click', function () { showGallery(false); });
    ['gKat', 'gMor'].forEach(function (id) {
      $(id).addEventListener('change', function (e) {
        var off = id === 'gKat' ? gal.offKat : gal.offMor;
        if (e.target.checked) delete off[e.target.value]; else off[e.target.value] = true;
        gal.limit = GAL_STEP; updateGalDd(); renderGallery();
      });
    });
    document.addEventListener('click', function (e) {
      var act = e.target.closest ? e.target.closest('#gallery .gal-dd-actions button') : null;
      if (act) {
        var id = act.getAttribute('data-gal');
        var off = id === 'gKat' ? gal.offKat : gal.offMor;
        var inputs = Array.prototype.slice.call($(id).querySelectorAll('input'));
        Object.keys(off).forEach(function (k) { delete off[k]; });
        if (act.getAttribute('data-act') === 'none') inputs.forEach(function (i) { off[i.value] = true; });
        fillGalleryFilters(); gal.limit = GAL_STEP; renderGallery();
        return;
      }
      document.querySelectorAll('#gallery .gal-dd[open]').forEach(function (d) { if (!d.contains(e.target)) d.removeAttribute('open'); });
    });
    $('gMore').addEventListener('click', function () { gal.limit += GAL_STEP; renderGallery(); });
    $('gpClose').addEventListener('click', closeGpop);
    $('gpAccept').addEventListener('click', function () { if (gpopItem) setStatus(gpopItem, 'diterima'); });
    $('gpDel').addEventListener('click', function () { if (gpopItem) onDelete(gpopItem); });
    $('gpop').addEventListener('close', function () { gpopItem = null; });
    $('gpImg').addEventListener('error', function () {
      var alts = c.driveFallbacks(this.src);
      var i = Number(this.getAttribute('data-fb') || 0);
      if (i < alts.length) { this.setAttribute('data-fb', String(i + 1)); this.src = alts[i]; }
    });

    $('ctxView').addEventListener('click', function () { var it = ctxItem; closeCtx(); if (it) openGpop(it); });
    $('ctxAccept').addEventListener('click', function () { var it = ctxItem; closeCtx(); if (it) setStatus(it, 'diterima'); });
    $('ctxDel').addEventListener('click', function () { var it = ctxItem; closeCtx(); if (it) onDelete(it); });
    document.addEventListener('click', function (e) { if (!e.target.closest('#ctx')) closeCtx(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeCtx(); });
    window.addEventListener('scroll', closeCtx, { passive: true });

    load().catch(function (err) {
      if (err.status === 401) location.replace('/login');
      else showError('Gagal memuat data: ' + err.message);
    });
  }
})(typeof window !== 'undefined' ? window : globalThis);
