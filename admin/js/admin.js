/* Dashboard admin foto SATGAS. Logika murni diuji di tests/, tampilan dipasang jika ada document. */
(function (root) {
  'use strict';

  var CATEGORIES = ['Pra Ops', 'Modular', 'Tenda Kemasan', 'Tempat Istirahat', 'Branding & Signed', 'Equipment Pendukung'];
  var PAGE_SIZES = [25, 50, 100];
  var PW_KEY = 'satgasAdminPw';

  // Backend mengirim kunci (pra_ops, dst.). Diubah ke label agar cocok dengan CATEGORIES.
  var KEY_TO_LABEL = {
    pra_ops: 'Pra Ops',
    modular: 'Modular',
    tenda: 'Tenda Kemasan',
    istirahat: 'Tempat Istirahat',
    branding: 'Branding & Signed',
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
        CATEGORIES.forEach(function (c) { diterima[c] = 0; });
        map.set(key, { key: key, modular: modular, titik: titik, submisi: 0, diterima: diterima, items: [] });
      }
      var row = map.get(key);
      row.submisi += 1;
      row.items.push(it);
      if (it.status === 'diterima' && Object.prototype.hasOwnProperty.call(row.diterima, it.kategori)) {
        row.diterima[it.kategori] += 1;
      }
    });
    return Array.from(map.values()).sort(function (a, b) {
      return a.modular.localeCompare(b.modular, 'id') || a.titik.localeCompare(b.titik, 'id');
    });
  }

  function filterRows(rows, q) {
    var needle = String(q || '').trim().toLowerCase();
    if (!needle) return rows;
    return rows.filter(function (r) {
      return (r.modular + ' ' + r.titik).toLowerCase().indexOf(needle) !== -1;
    });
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

  function request(url, init, pw) {
    var headers = { 'Content-Type': 'application/json', 'X-Admin-Password': pw };
    return fetch(url, Object.assign({}, init, { headers: headers })).then(function (res) {
      if (res.status === 401) throw new Error('Password salah');
      if (!res.ok) throw new Error('Server menolak permintaan (' + res.status + ')');
      return res.json().catch(function () { return {}; });
    });
  }

  // mock: true memakai mock/submissions.json dan menyimpan perubahan di memori saja.
  function createClient(opts) {
    if (opts.mock) {
      var store = null;
      return {
        list: function () {
          if (store) return Promise.resolve(store);
          return fetch('mock/submissions.json').then(function (r) { return r.json(); }).then(function (d) {
            store = normalize(d);
            return store;
          });
        },
        accept: function (body) {
          var it = (store || []).find(function (i) { return i.id === body.id; });
          if (!it) return Promise.reject(new Error('Foto tidak ditemukan'));
          it.status = body.status;
          return Promise.resolve({ ok: true });
        }
      };
    }
    return {
      list: function (pw) {
        return request('/api/admin/submissions', { method: 'GET' }, pw).then(normalize);
      },
      accept: function (body, pw) {
        return request('/api/admin/accept', { method: 'POST', body: JSON.stringify(body) }, pw);
      }
    };
  }

  var core = {
    CATEGORIES: CATEGORIES,
    PAGE_SIZES: PAGE_SIZES,
    normalize: normalize,
    groupRows: groupRows,
    filterRows: filterRows,
    paginate: paginate,
    fmtDate: fmtDate,
    safeImgUrl: safeImgUrl,
    createClient: createClient
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = core;
  if (typeof document !== 'undefined') initUi(core);

  function initUi(c) {
    var $ = function (id) { return document.getElementById(id); };
    var params = new URLSearchParams(root.location ? root.location.search : '');
    var client = c.createClient({ mock: params.get('mock') === '1' });
    var state = { items: [], busy: {}, q: '', page: 1, size: 25, openKey: null, tab: c.CATEGORIES[0], pw: '' };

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
      return c.groupRows(state.items).find(function (r) { return r.key === key; });
    }

    function renderTable() {
      var rows = c.filterRows(c.groupRows(state.items), state.q);
      var pg = c.paginate(rows, state.page, state.size);
      state.page = pg.page;
      var tbody = $('rows');
      tbody.textContent = '';
      if (!pg.rows.length) {
        tbody.appendChild(el('tr', {}, [el('td', { colspan: 3 + c.CATEGORIES.length, text: 'Tidak ada data' })]));
      }
      pg.rows.forEach(function (r) {
        var open = function () { openGallery(r.key); };
        var cells = [el('td', { class: 'sticky c1', text: r.modular }), el('td', { text: r.titik }), el('td', { class: 'num', text: String(r.submisi) })];
        c.CATEGORIES.forEach(function (cat) {
          cells.push(el('td', { class: 'num', text: String(r.diterima[cat]) }));
        });
        tbody.appendChild(el('tr', { tabindex: '0', on: { click: open, keydown: function (e) { if (e.key === 'Enter') open(); } } }, cells));
      });
      $('summary').textContent = pg.total + ' SPBU';
      $('pageInfo').textContent = 'Halaman ' + pg.page + ' dari ' + pg.pages;
      $('prev').disabled = pg.page <= 1;
      $('next').disabled = pg.page >= pg.pages;
    }

    function openLightbox(src, alt) {
      $('lbImg').src = src;
      $('lbImg').alt = alt;
      $('lightbox').showModal();
    }

    function setGalleryMsg(text) { $('galleryMsg').textContent = text || ''; }

    function card(it) {
      var src = c.safeImgUrl(it.foto_url);
      var diterima = it.status === 'diterima';
      var media = src
        ? el('img', { src: src, alt: 'Foto ' + it.kategori + ' dari ' + (it.uploader || '-'), loading: 'lazy', on: { click: function () { openLightbox(src, this.alt); } } })
        : el('div', { class: 'noimg', text: 'Foto tidak tersedia' });
      var btn = el('button', {
        type: 'button',
        class: diterima ? 'btn-cabut' : 'btn-terima',
        'aria-pressed': String(diterima),
        text: diterima ? 'Cabut' : 'Tandai Diterima',
        on: { click: function () { toggle(it); } }
      });
      if (state.busy[it.id]) btn.disabled = true;
      return el('figure', { class: 'card-foto' + (diterima ? ' is-diterima' : '') }, [
        media,
        el('figcaption', {}, [
          el('div', { class: 'muted', text: (it.uploader || '-') + ' · ' + c.fmtDate(it.created_at) }),
          btn
        ])
      ]);
    }

    function renderGallery() {
      var row = findRow(state.openKey);
      if (!row) { $('gallery').close(); return; }
      $('galleryTitle').textContent = row.modular + ' · ' + row.titik;
      var tabs = $('tabs');
      tabs.textContent = '';
      c.CATEGORIES.forEach(function (cat) {
        var n = row.items.filter(function (i) { return i.kategori === cat; }).length;
        tabs.appendChild(el('button', {
          type: 'button',
          role: 'tab',
          class: cat === state.tab ? 'tab active' : 'tab',
          'aria-selected': String(cat === state.tab),
          text: cat + ' (' + n + ')',
          on: { click: function () { state.tab = cat; renderGallery(); } }
        }));
      });
      var grid = $('grid');
      grid.textContent = '';
      var photos = row.items
        .filter(function (i) { return i.kategori === state.tab; })
        .sort(function (a, b) { return String(b.created_at).localeCompare(String(a.created_at)); });
      if (!photos.length) grid.appendChild(el('p', { class: 'muted', text: 'Belum ada foto di kategori ini.' }));
      photos.forEach(function (it) { grid.appendChild(card(it)); });
    }

    function refresh() {
      renderTable();
      if ($('gallery').open) renderGallery();
    }

    function openGallery(key) {
      state.openKey = key;
      state.tab = c.CATEGORIES[0];
      setGalleryMsg('');
      renderGallery();
      $('gallery').showModal();
    }

    // Tandai Diterima atau cabut. Tampilan langsung berubah, dikembalikan jika server menolak.
    function toggle(it) {
      if (state.busy[it.id]) return;
      var prev = it.status;
      var next = prev === 'diterima' ? '' : 'diterima';
      it.status = next;
      state.busy[it.id] = true;
      setGalleryMsg('');
      refresh();
      client.accept({ id: it.id, kategori: it.kategori, status: next }, state.pw)
        .catch(function (err) {
          it.status = prev;
          setGalleryMsg('Gagal menyimpan: ' + err.message);
        })
        .then(function () {
          delete state.busy[it.id];
          refresh();
        });
    }

    function showApp() {
      $('login').classList.add('hidden');
      $('app').classList.remove('hidden');
    }

    function showLogin(msg) {
      $('app').classList.add('hidden');
      $('login').classList.remove('hidden');
      $('loginError').textContent = msg || '';
    }

    function load(pw) {
      state.pw = pw;
      return client.list(pw).then(function (items) {
        state.items = items;
        showApp();
        refresh();
      });
    }

    function storage(action, value) {
      try {
        if (action === 'set') sessionStorage.setItem(PW_KEY, value);
        else if (action === 'get') return sessionStorage.getItem(PW_KEY);
        else sessionStorage.removeItem(PW_KEY);
      } catch (e) { /* sessionStorage diblokir: admin cukup login ulang */ }
      return null;
    }

    $('loginForm').addEventListener('submit', function (e) {
      e.preventDefault();
      var pw = $('pw').value.trim();
      if (!pw) return;
      load(pw).then(function () {
        storage('set', pw);
      }).catch(function (err) {
        showLogin(err.message);
      });
    });

    $('logout').addEventListener('click', function () {
      storage('remove');
      location.reload();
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
    $('galleryClose').addEventListener('click', function () { $('gallery').close(); });
    $('lbClose').addEventListener('click', function () { $('lightbox').close(); });

    var saved = storage('get');
    if (saved) {
      load(saved).catch(function () {
        storage('remove');
        showLogin('Sesi habis, masukkan password lagi.');
      });
    } else {
      showLogin();
    }
  }
})(typeof window !== 'undefined' ? window : globalThis);
