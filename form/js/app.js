// Form publik upload foto Satgas. Tanpa build, tanpa login.
// Kontrak API: GET /api/locations, POST /api/spbu, POST /api/submit, GET /api/mine
import { chunkPayloads, countPhotos, enqueueFiles, slotRoom } from './photos.js';

const SLOTS = [
  { key: 'pra_ops', title: 'Pra Ops (Terra, Commisioning)', items: '' },
  { key: 'modular', title: 'Modular', items: '' },
  { key: 'tenda', title: 'Tenda Kemasan', items: '' },
  { key: 'istirahat', title: 'Tempat Istirahat (Tenda/Kontainer/Kontrakan)', items: '' },
  { key: 'branding', title: 'Branding & Signed (Totem, Sign Jarak, Spanduk Roll Banner)', items: '' },
  { key: 'equipment', title: 'Equipment Pendukung', items: '' },
];
const FW = 800, FH = 600; // ukuran kotak crop (rasio 4:3), dalam piksel canvas pratinjau
const OUT_W = 1280, OUT_H = 960; // hasil akhir 4:3, sisi panjang 1280px (ringan untuk dikirim dari HP)

const $ = (id) => document.getElementById(id);
// photos: kategori -> daftar data URL JPEG (maks MAX_PHOTOS). queue: foto yang menunggu crop, {slot, file}.
const state = { locations: [], photos: {}, queue: [], opening: false, uploader: getUploaderId(), crop: null };

// Mode embed: dipanggil dari popup "Tambah foto" di dashboard lewat iframe (?embed=1).
// Kalau modular dan titik ikut dikirim, lokasi dikunci. Tanpa parameter, form berjalan seperti biasa.
const params = new URLSearchParams(location.search);
const EMBED = params.get('embed') === '1';
const PRESET = EMBED && params.get('modular') && params.get('titik')
  ? { modular: params.get('modular').trim(), titik: params.get('titik').trim() }
  : null;
if (EMBED) document.body.classList.add('embed');

function notifyParent(action) {
  if (EMBED && window.parent !== window) window.parent.postMessage({ type: 'satgas-form', action }, location.origin);
}

function ensurePreset() {
  if (!PRESET) return;
  const exists = state.locations.some((l) => l.modular === PRESET.modular && l.titik === PRESET.titik);
  if (!exists) state.locations.push({ modular: PRESET.modular, titik: PRESET.titik, maps: '' });
}

function applyPreset() {
  if (!PRESET) return;
  $('modular').value = PRESET.modular;
  $('titik').value = PRESET.titik;
  $('locked-modular').textContent = PRESET.modular;
  $('locked-titik').textContent = PRESET.titik;
  document.body.classList.add('locked');
  ensurePreset();
}

function getUploaderId() {
  try {
    let id = localStorage.getItem('satgas_uploader');
    if (!id) {
      id = crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2);
      localStorage.setItem('satgas_uploader', id);
    }
    return id;
  } catch {
    // shortcut: localStorage diblokir, ID baru tiap buka halaman; "Foto saya" tidak akan menampilkan foto lama. Batas: browser privat. Naikkan: pakai cookie atau login.
    return 'anon-' + Math.random().toString(36).slice(2);
  }
}

function setMsg(id, text, isErr = false) {
  const p = $(id);
  p.textContent = text;
  p.className = 'msg' + (text ? (isErr ? ' err' : ' ok') : '');
}

function opt(value) {
  return Object.assign(document.createElement('option'), { value });
}

function uniqueSorted(arr) {
  return [...new Set(arr.filter(Boolean))].sort((a, b) => a.localeCompare(b, 'id'));
}

function findLocation() {
  const mod = $('modular').value.trim();
  const titik = $('titik').value.trim();
  return state.locations.find((l) => l.modular === mod && l.titik === titik);
}

function renderLists() {
  $('dl-modular').replaceChildren(...uniqueSorted(state.locations.map((l) => l.modular)).map(opt));
  const mod = $('modular').value.trim();
  const titik = state.locations.filter((l) => !mod || l.modular === mod).map((l) => l.titik);
  $('dl-titik').replaceChildren(...uniqueSorted(titik).map(opt));
  updateMaps();
}

function updateMaps() {
  const loc = findLocation();
  const a = $('maps');
  const ok = loc && /^https?:\/\//.test(loc.maps || '');
  a.hidden = !ok;
  if (ok) a.href = loc.maps;
}

async function loadLocations() {
  const res = await fetch('/api/locations');
  if (!res.ok) throw new Error('HTTP ' + res.status);
  state.locations = await res.json();
  ensurePreset();
  renderLists();
}

// ---------- Kartu foto ----------
function renderCards() {
  $('cards').replaceChildren(...SLOTS.map(slotCard));
}

function slotCard(s) {
  const list = state.photos[s.key] || [];
  const queued = state.queue.filter((q) => q.slot === s.key).length;
  const left = slotRoom(state.photos, s.key) - queued; // masih boleh tambah berapa foto

  const thumbs = document.createElement('div');
  thumbs.className = 'thumbs';
  if (!list.length) {
    const empty = document.createElement('div');
    empty.className = 'thumb';
    empty.textContent = 'Belum ada foto';
    thumbs.append(empty);
  }
  list.forEach((url, i) => {
    const thumb = document.createElement('div');
    thumb.className = 'thumb has';
    const img = Object.assign(document.createElement('img'), { src: url, alt: `${s.title} ${i + 1}` });
    const del = Object.assign(document.createElement('button'), { type: 'button', className: 'thumb-x', textContent: '×' });
    del.setAttribute('aria-label', `Hapus foto ${i + 1} ${s.title}`);
    del.addEventListener('click', () => { list.splice(i, 1); renderCards(); });
    thumb.append(img, del);
    thumbs.append(thumb);
  });

  const pick = (capture) => {
    const label = document.createElement('label');
    label.className = 'btn' + (left > 0 ? '' : ' disabled');
    label.append(capture ? '📷 Kamera' : '🖼 Galeri');
    // Kamera mengambil satu foto per kali. Galeri boleh pilih beberapa sekaligus.
    const input = Object.assign(document.createElement('input'), {
      type: 'file', accept: 'image/*', className: 'sr', multiple: !capture, disabled: left <= 0,
    });
    if (capture) input.setAttribute('capture', 'environment');
    input.addEventListener('change', () => {
      const files = Array.from(input.files || []);
      input.value = '';
      addFiles(s.key, files);
    });
    // Sebelum kamera dibuka, tampil isyarat singkat: miringkan HP (animasi sekitar 2 detik).
    if (capture) label.addEventListener('click', (e) => {
      if (e.target === input || input.disabled) return;
      e.preventDefault();
      rotateHint(() => input.click());
    });
    label.append(input);
    return label;
  };

  const btns = document.createElement('div');
  btns.className = 'pbtns';
  btns.append(pick(true), pick(false));

  const card = document.createElement('div');
  card.className = 'pcard';
  card.append(Object.assign(document.createElement('h3'), { textContent: s.title }));
  if (s.items) card.append(Object.assign(document.createElement('div'), { className: 'items', textContent: s.items }));
  card.append(
    thumbs,
    Object.assign(document.createElement('div'), { className: 'count', textContent: `${list.length} foto` }),
    btns,
  );
  return card;
}

// Foto yang dipilih masuk antrean, lalu dibuka satu per satu di editor crop.
function addFiles(slot, files) {
  if (!files.length) return;
  const r = enqueueFiles(state.queue, state.photos, slot, files);
  state.queue = r.queue;
  if (r.skipped) setMsg('form-msg', 'Beberapa foto dilewati karena slot penuh.', true);
  else setMsg('form-msg', '');
  renderCards();
  nextCrop();
}

// ---------- Editor crop ----------
// Satu editor terbuka pada satu waktu. Foto berikutnya dibuka setelah "Pakai foto" atau "Batal".
function nextCrop() {
  if (state.crop || state.opening || !state.queue.length) return;
  const next = state.queue.shift();
  state.opening = true;
  openCropper(next.slot, next.file);
}

function openCropper(slot, file) {
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.onload = () => {
    URL.revokeObjectURL(url);
    state.opening = false;
    const s0 = Math.max(FW / img.naturalWidth, FH / img.naturalHeight);
    state.crop = { slot, img, s0, zoom: 1, ox: 0, oy: 0 };
    state.crop.ox = FW / 2 - (img.naturalWidth * s0) / 2;
    state.crop.oy = FH / 2 - (img.naturalHeight * s0) / 2;
    $('zoom').value = '1';
    clampCrop();
    $('crop-info').textContent = state.queue.length ? `${state.queue.length} foto lagi menunggu di antrean.` : '';
    $('cropper').hidden = false;
    drawCrop();
  };
  img.onerror = () => {
    URL.revokeObjectURL(url);
    state.opening = false;
    setMsg('form-msg', 'Foto tidak bisa dibuka. Coba foto lain.', true);
    nextCrop(); // lewati berkas yang rusak, lanjut ke antrean
  };
  img.src = url;
}

function cropScale() { return state.crop.s0 * state.crop.zoom; }

function clampCrop() {
  const c = state.crop;
  const sc = cropScale();
  c.ox = Math.min(0, Math.max(FW - c.img.naturalWidth * sc, c.ox));
  c.oy = Math.min(0, Math.max(FH - c.img.naturalHeight * sc, c.oy));
}

function drawCrop() {
  const c = state.crop;
  const cv = $('crop-canvas');
  const ctx = cv.getContext('2d');
  const sc = cropScale();
  ctx.fillStyle = '#111';
  ctx.fillRect(0, 0, FW, FH);
  ctx.drawImage(c.img, c.ox, c.oy, c.img.naturalWidth * sc, c.img.naturalHeight * sc);
}

function setZoom(z) {
  const c = state.crop;
  const oldSc = cropScale();
  const cx = (FW / 2 - c.ox) / oldSc; // titik tengah kotak dalam koordinat foto
  const cy = (FH / 2 - c.oy) / oldSc;
  c.zoom = z;
  const sc = cropScale();
  c.ox = FW / 2 - cx * sc;
  c.oy = FH / 2 - cy * sc;
  clampCrop();
  drawCrop();
}

// Penajaman ringan: kernel 3x3, tengah 2, tetangga -0.25 (jumlah bobot 1, warna rata tidak berubah).
function sharpen(ctx, w, h) {
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  const src = new Uint8ClampedArray(d);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      for (let ch = 0; ch < 3; ch++) {
        const i = (y * w + x) * 4 + ch;
        d[i] = src[i] * 2 - 0.25 * (src[i - 4] + src[i + 4] + src[i - w * 4] + src[i + w * 4]);
      }
    }
  }
  ctx.putImageData(img, 0, 0);
}

// Putar 90 derajat atau balik horizontal. Foto yang sudah diputar dipakai ulang di editor; zoom dan posisi direset.
let turning = false;
function transformCrop(op) {
  const c = state.crop;
  if (!c || turning) return;
  turning = true;
  const w = c.img.naturalWidth, h = c.img.naturalHeight;
  const quarter = op !== 'flip';
  const cv = document.createElement('canvas');
  cv.width = quarter ? h : w;
  cv.height = quarter ? w : h;
  const ctx = cv.getContext('2d');
  ctx.translate(cv.width / 2, cv.height / 2);
  if (op === 'cw') ctx.rotate(Math.PI / 2);
  if (op === 'ccw') ctx.rotate(-Math.PI / 2);
  if (op === 'flip') ctx.scale(-1, 1);
  ctx.drawImage(c.img, -w / 2, -h / 2);
  const img = new Image();
  img.onload = () => {
    turning = false;
    c.img = img;
    c.s0 = Math.max(FW / img.naturalWidth, FH / img.naturalHeight);
    c.zoom = 1;
    c.ox = FW / 2 - (img.naturalWidth * c.s0) / 2;
    c.oy = FH / 2 - (img.naturalHeight * c.s0) / 2;
    $('zoom').value = '1';
    clampCrop();
    drawCrop();
  };
  img.onerror = () => { turning = false; setMsg('form-msg', 'Foto tidak bisa diputar. Coba lagi.', true); };
  img.src = cv.toDataURL('image/png');
}

function finishCrop() {
  const c = state.crop;
  const out = document.createElement('canvas');
  out.width = OUT_W;
  out.height = OUT_H;
  const ctx = out.getContext('2d');
  const k = OUT_W / FW; // 2x dari pratinjau
  const sc = cropScale();
  ctx.filter = 'contrast(1.06) saturate(1.05) brightness(1.02)'; // Safari lama mengabaikan ini, tidak apa-apa
  ctx.drawImage(c.img, c.ox * k, c.oy * k, c.img.naturalWidth * sc * k, c.img.naturalHeight * sc * k);
  ctx.filter = 'none';
  sharpen(ctx, OUT_W, OUT_H);
  const list = state.photos[c.slot] || (state.photos[c.slot] = []);
  list.push(out.toDataURL('image/jpeg', 0.8));
  state.crop = null;
  $('cropper').hidden = true;
  renderCards();
  nextCrop();
}

(function bindCrop() {
  const cv = $('crop-canvas');
  let drag = null;
  cv.addEventListener('pointerdown', (e) => {
    drag = { x: e.clientX, y: e.clientY, ox: state.crop.ox, oy: state.crop.oy };
    cv.setPointerCapture(e.pointerId);
  });
  cv.addEventListener('pointermove', (e) => {
    if (!drag || !state.crop) return;
    const k = FW / cv.getBoundingClientRect().width;
    state.crop.ox = drag.ox + (e.clientX - drag.x) * k;
    state.crop.oy = drag.oy + (e.clientY - drag.y) * k;
    clampCrop();
    drawCrop();
  });
  const end = () => { drag = null; };
  cv.addEventListener('pointerup', end);
  cv.addEventListener('pointercancel', end);
  $('zoom').addEventListener('input', (e) => setZoom(parseFloat(e.target.value)));
  $('rot-l').addEventListener('click', () => transformCrop('ccw'));
  $('rot-r').addEventListener('click', () => transformCrop('cw'));
  $('flip').addEventListener('click', () => transformCrop('flip'));
  $('crop-ok').addEventListener('click', finishCrop);
  $('crop-cancel').addEventListener('click', () => {
    state.crop = null;
    $('cropper').hidden = true;
    nextCrop(); // hanya foto ini yang dibatalkan
  });
})();

// ---------- Lokasi & tambah SPBU ----------
$('modular').addEventListener('input', () => { renderLists(); });
$('modular').addEventListener('change', renderLists);
$('titik').addEventListener('input', updateMaps);
$('titik').addEventListener('change', updateMaps);

$('btn-add').addEventListener('click', () => {
  if (!$('modular').value.trim()) return setMsg('loc-msg', 'Isi Lokasi Modular dulu.', true);
  $('add-box').hidden = !$('add-box').hidden;
});

$('btn-add-save').addEventListener('click', async () => {
  const modular = $('modular').value.trim();
  const titik = $('new-titik').value.trim();
  if (!modular) return setMsg('loc-msg', 'Isi Lokasi Modular dulu.', true);
  if (!titik) return setMsg('loc-msg', 'Isi nama titik / ID SPBU.', true);
  try {
    const res = await fetch('/api/spbu', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ modular, titik }),
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    await loadLocations(); // ambil ulang supaya entri orang lain ikut muncul
    $('titik').value = titik;
    $('new-titik').value = '';
    $('add-box').hidden = true;
    updateMaps();
    setMsg('loc-msg', 'SPBU ditambahkan dan sudah dipilih.');
  } catch (e) {
    setMsg('loc-msg', 'Gagal menambah SPBU (' + e.message + ').', true);
  }
});

// ---------- Kirim ----------
$('btn-submit').addEventListener('click', () => {
  const loc = findLocation();
  const n = countPhotos(state.photos);
  if (!loc) return setMsg('form-msg', 'Pilih Lokasi Modular dan Titik dari daftar, atau tambah SPBU baru.', true);
  if (!n) return setMsg('form-msg', 'Pilih minimal satu foto.', true);
  $('confirm-text').textContent = `Kirim ${n} foto untuk ${loc.titik} (${loc.modular})?`;
  $('confirm').hidden = false;
});

$('confirm-no').addEventListener('click', () => { $('confirm').hidden = true; });

// Pop-up kecil di bawah layar: konfirmasi foto sudah masuk. Hilang sendiri setelah 4 detik.
function showToast(text) {
  const t = document.createElement('div');
  t.className = 'toast';
  t.setAttribute('role', 'status');
  t.textContent = text;
  document.body.appendChild(t);
  requestAnimationFrame(() => t.classList.add('show'));
  setTimeout(() => {
    t.classList.remove('show');
    setTimeout(() => t.remove(), 300);
  }, 4000);
}

$('confirm-yes').addEventListener('click', async () => {
  const btn = $('confirm-yes');
  const loc = findLocation();
  // Dipecah jadi permintaan berisi maksimal 3 foto, dikirim berurutan.
  const parts = chunkPayloads(state.photos, SLOTS.map((s) => s.key));
  btn.disabled = true;
  try {
    for (let i = 0; i < parts.length; i++) {
      $('confirm-text').textContent = `Mengirim ${i + 1} dari ${parts.length} permintaan...`;
      const res = await fetch('/api/submit', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ modular: loc.modular, titik: loc.titik, uploader: state.uploader, photos: parts[i] }),
      });
      if (!res.ok) {
        // Tampilkan pesan asli dari server (mis. batas ukuran atau respons Apps Script), bukan hanya kode status.
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || ('HTTP ' + res.status));
      }
    }
    $('confirm').hidden = true;
    $('done').hidden = false;
    notifyParent('submitted');
    showToast(`Foto berhasil terkirim (${countPhotos(state.photos)} foto).`);
  } catch (e) {
    $('confirm').hidden = true;
    setMsg('form-msg', 'Gagal mengirim, coba lagi (' + e.message + ').', true);
  } finally {
    btn.disabled = false;
  }
});

$('done-again').addEventListener('click', () => {
  state.photos = {};
  state.queue = [];
  renderCards();
  $('done').hidden = true;
  setMsg('form-msg', '');
  scrollTo(0, 0);
});

$('done-exit').addEventListener('click', () => {
  if (EMBED) return notifyParent('close'); // popup dashboard yang menutup, bukan form
  state.photos = {};
  state.queue = [];
  $('modular').value = '';
  $('titik').value = '';
  renderLists();
  renderCards();
  $('done').hidden = true;
  setMsg('form-msg', '');
});

// ---------- Foto saya ----------
function todayLocal() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function showView(name) {
  $('view-form').hidden = name !== 'form';
  $('view-mine').hidden = name !== 'mine';
  document.querySelectorAll('.nav').forEach((b) => b.classList.toggle('active', b.dataset.view === name));
  if (name === 'mine') {
    if (!$('mine-date').value) $('mine-date').value = todayLocal();
    loadMine();
  }
}

document.querySelectorAll('.nav').forEach((b) => b.addEventListener('click', () => showView(b.dataset.view)));
$('mine-date').addEventListener('change', loadMine);

async function loadMine() {
  const list = $('mine-list');
  list.replaceChildren();
  setMsg('mine-msg', 'Memuat…');
  try {
    const date = $('mine-date').value;
    const res = await fetch(`/api/mine?uploader=${encodeURIComponent(state.uploader)}&date=${encodeURIComponent(date)}`);
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const items = await res.json(); // array; tiap item: {id, timestamp, modular, titik, photos:{kategori: url}}
    if (!items.length) return setMsg('mine-msg', 'Belum ada foto di tanggal ini.');
    setMsg('mine-msg', '');
    list.replaceChildren(...items.map(mineItem));
  } catch (e) {
    setMsg('mine-msg', 'Gagal memuat (' + e.message + ').', true);
  }
}

function mineItem(it) {
  const wrap = document.createElement('div');
  wrap.className = 'mine-item';
  wrap.append(
    Object.assign(document.createElement('h3'), { textContent: it.titik || '-' }),
    Object.assign(document.createElement('div'), { className: 'meta', textContent: `${it.modular || '-'} · ${it.created_at || it.timestamp || ''}` }),
  );
  const grid = document.createElement('div');
  grid.className = 'mine-photos';
  for (const s of SLOTS) {
    // Semua foto per kategori. Server yang lama mengirim satu URL (teks), jadi keduanya diterima.
    const urls = [].concat((it.photos && it.photos[s.key]) || []);
    urls.forEach((url, i) => {
      const cell = document.createElement('div');
      cell.append(
        Object.assign(document.createElement('img'), { src: url, alt: `${s.title} ${i + 1}`, style: 'width:100%;aspect-ratio:4/3;object-fit:cover;border-radius:8px' }),
        urls.length > 1 ? `${s.title} ${i + 1}` : s.title,
      );
      grid.append(cell);
    });
  }
  wrap.append(grid);
  return wrap;
}

// ---------- Mulai ----------
renderCards();
applyPreset();
loadLocations().catch((e) => setMsg('loc-msg', 'Daftar lokasi gagal dimuat (' + e.message + '). Muat ulang halaman.', true));

function rotateHint(done) {
  const o = document.createElement('div');
  o.className = 'rotate-hint';
  const phone = document.createElement('div');
  phone.className = 'rh-phone';
  const txt = document.createElement('p');
  txt.textContent = 'Miringkan HP';
  o.append(phone, txt);
  document.body.append(o);
  setTimeout(() => { o.remove(); done(); }, 2000);
}
