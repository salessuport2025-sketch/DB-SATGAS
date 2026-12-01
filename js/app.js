import {
  CATEGORIES, normalizePoints, pageOf, completeness, searchPoints, sortPoints, pointLabel, findPoint,
} from "./core.js";
import { openUpload, closeUpload, isUploadOpen } from "./upload.js";
import { openLogin, closeLogin, isLoginOpen, bindLoginForm } from "./login.js";

const $ = (id) => document.getElementById(id);

// Warna penanda sama dengan token --red, --blue, dan --green di style.css.
const LEVEL_COLOR = { none: "#ed1c24", partial: "#0054a6", full: "#00a651" };
const LEVEL_CHIP = { none: "red", partial: "blue", full: "green" };
const R_NORMAL = 8, R_HOVER = 11, R_SELECTED = 9;

const state = {
  points: [], sorted: [], loaded: false, fitted: false,
  point: null,            // SPBU yang kartunya terbuka
  selected: null,         // SPBU yang disorot di peta dan rekap
  cat: CATEGORIES[0][0], page: 1, lb: 0, list: [],
  query: "", recapPage: 1, recapSize: 25,
};

const hasCoords = (p) => p.lat !== null && p.lng !== null;
const count = (p, cat) => p.areas[cat].length;
const totalPhotos = (p) => CATEGORIES.reduce((n, [key]) => n + count(p, key), 0);
const categoryLabel = (key) => CATEGORIES.find(([k]) => k === key)[1];
const keyOf = (p) => `${p.modular}|${p.titik}`;
const isSame = (a, b) => !!a && !!b && keyOf(a) === keyOf(b);

// Atribut dengan tanda hubung (aria-*, data-*) harus lewat setAttribute, bukan properti.
function el(tag, props = {}, ...kids) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k.includes("-")) node.setAttribute(k, v);
    else node[k] = v;
  }
  node.append(...kids);
  return node;
}

// Info titik dari sheet WS (MOR, Kategori, Modular, Tenda). Jumlah tampil sebagai badge oranye; kosong tampil "–".
function infoLines(p) {
  const text = (v) => (v ? String(v) : "–");
  const badge = (n) => el("span", { className: "pop-badge", textContent: n === null || n === undefined ? "–" : String(n) });
  return el("dl", { className: "pop-info" },
    el("dt", { textContent: "MOR" }), el("dd", { textContent: text(p.mor) }),
    el("dt", { textContent: "Kategori" }), el("dd", { textContent: text(p.kategori) }),
    el("dt", { textContent: "Modular" }), el("dd", {}, badge(p.jumlahModular)),
    el("dt", { textContent: "Tenda" }), el("dd", {}, badge(p.jumlahTenda)));
}

// Isi popup di peta: nama titik, info WS, dan tombol untuk membuka kartu.
function popupFor(p) {
  const btn = el("button", { type: "button", className: "pop-btn", textContent: "Lihat dokumentasi" });
  btn.addEventListener("click", () => focusPoint(p));
  return el("div", { className: "popup" },
    el("strong", { textContent: p.titik || "(tanpa nama)" }),
    infoLines(p),
    btn);
}

// ---------- Peta ----------
const map = L.map("map", { zoomControl: true, scrollWheelZoom: false }).setView([-2.5, 118], 5);
L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
  maxZoom: 19,
  attribution: "&copy; OpenStreetMap",
}).addTo(map);

const markers = L.layerGroup().addTo(map);
const markerByKey = new Map();
// Lingkaran sorot untuk SPBU yang dipilih. Tidak bisa diklik, jadi tidak menghalangi penanda.
const halo = L.circleMarker([0, 0], { radius: 16, color: "#0054a6", weight: 3, fill: false, interactive: false });

function markerFor(p) {
  const { level } = completeness(p);
  const m = L.circleMarker([p.lat, p.lng], {
    radius: R_NORMAL, color: "#ffffff", weight: 2, fillColor: LEVEL_COLOR[level], fillOpacity: 1,
  });
  m.bindTooltip(p.titik || "(tanpa nama)", { direction: "top", offset: [0, -10], className: "titik-tip" });
  m.bindPopup(popupFor(p), { offset: [0, -6], closeButton: true });
  m.on("click", () => focusPoint(p));
  m.on("mouseover", () => { m.setRadius(R_HOVER); m.bringToFront(); });
  m.on("mouseout", () => m.setRadius(isSame(p, state.selected) ? R_SELECTED : R_NORMAL));
  return m;
}

function renderMap() {
  markers.clearLayers();
  markerByKey.clear();
  const located = state.points.filter(hasCoords);
  for (const p of located) {
    const m = markerFor(p);
    markerByKey.set(keyOf(p), m);
    m.addTo(markers);
  }
  const missing = state.points.length - located.length;
  $("status").textContent = `${state.points.length} titik · ${located.length} tampil di peta`
    + (missing ? ` · ${missing} belum punya koordinat` : "");
  refreshHighlight();
}

// Sorot SPBU terpilih: lingkaran biru di sekeliling penanda, penanda sedikit lebih besar.
function refreshHighlight() {
  const p = state.selected;
  const selKey = p ? keyOf(p) : null;
  for (const [key, m] of markerByKey) m.setRadius(key === selKey ? R_SELECTED : R_NORMAL);
  if (p && hasCoords(p)) {
    halo.setLatLng([p.lat, p.lng]);
    if (!map.hasLayer(halo)) halo.addTo(map);
    markerByKey.get(keyOf(p))?.bringToFront();
  } else if (map.hasLayer(halo)) {
    halo.remove();
  }
}

// ---------- KPI ----------
function renderKpi() {
  const modular = new Set(state.points.map((p) => p.modular).filter(Boolean));
  $("kpi-total").textContent = state.points.length;
  $("kpi-modular").textContent = `${modular.size} modular`;
  $("kpi-map").textContent = state.points.filter(hasCoords).length;
  $("kpi-full").textContent = state.points.filter((p) => completeness(p).level === "full").length;
  $("kpi-none").textContent = state.points.filter((p) => completeness(p).level === "none").length;
}

// ---------- Pencarian SPBU (Lokasi Modular atau Titik Satgas) ----------
function renderFinderOptions() {
  $("dl-points").replaceChildren(...state.sorted.map((p) => el("option", { value: pointLabel(p) })));
}

function setFinderMsg(text) {
  $("finder-msg").textContent = text;
}

function openFromFinder(p) {
  setFinderMsg("");
  focusPoint(p);
}

// Pilihan dari daftar isian memunculkan label persis. Ketik manual juga cocok kalau label lengkapnya diketik.
$("finder").addEventListener("input", (e) => {
  const exact = state.sorted.find((p) => pointLabel(p) === e.target.value);
  if (exact) openFromFinder(exact);
});
// Enter memakai pencocokan sebagian (kata di Lokasi Modular atau Titik).
$("finder").addEventListener("keydown", (e) => {
  if (e.key !== "Enter") return;
  e.preventDefault();
  if (!e.target.value.trim()) return setFinderMsg("");
  const p = findPoint(state.sorted, e.target.value);
  if (p) openFromFinder(p);
  else setFinderMsg("SPBU tidak ditemukan. Coba kata lain, atau pilih dari daftar.");
});

// ---------- Rekap SPBU ----------
// Enam segmen kecil: hijau = kategori sudah ada foto, abu-abu = belum. Nama kategori di tooltip.
function segments(p) {
  return el("span", { className: "seg", "aria-hidden": "true" },
    ...CATEGORIES.map(([key, label]) => el("i", {
      className: count(p, key) ? "on" : "",
      title: `${label}: ${count(p, key)} foto`,
    })));
}

function recapItem(p, no) {
  const { filled, total, level } = completeness(p);
  const btn = el("button", {
    type: "button",
    className: `rekap-row${isSame(p, state.selected) ? " is-selected" : ""}`,
    "aria-label": `${p.titik || "(tanpa nama)"}, ${p.modular || "tanpa modular"}, ${filled} dari ${total} kategori terdokumentasi`,
  },
    el("span", { className: "rekap-no", textContent: String(no) }),
    el("span", { className: "rekap-main" },
      el("strong", { textContent: p.titik || "(tanpa nama)" }),
      el("span", { className: "muted", textContent: p.modular || "–" })),
    segments(p),
    el("span", { className: `chip chip-${LEVEL_CHIP[level]}`, textContent: `${filled}/${total}` }));
  btn.addEventListener("click", () => focusPoint(p));
  btn.addEventListener("mouseenter", () => markerByKey.get(keyOf(p))?.setRadius(R_HOVER));
  btn.addEventListener("mouseleave", () => markerByKey.get(keyOf(p))?.setRadius(isSame(p, state.selected) ? R_SELECTED : R_NORMAL));
  return el("li", {}, btn);
}

function renderRecap() {
  const found = searchPoints(state.sorted, state.query);
  const { items, page, pages } = pageOf(found, state.recapPage, state.recapSize);
  state.recapPage = page;

  if (!state.loaded) {
    $("rekap-list").replaceChildren(el("li", { className: "rekap-empty", textContent: "Memuat SPBU…" }));
  } else if (!items.length) {
    $("rekap-list").replaceChildren(el("li", { className: "rekap-empty", textContent: "Tidak ada SPBU yang cocok." }));
  } else {
    const offset = (page - 1) * state.recapSize;
    $("rekap-list").replaceChildren(...items.map((p, i) => recapItem(p, offset + i + 1)));
  }

  const q = state.query.trim();
  $("rekap-count").textContent = q ? `${found.length} dari ${state.points.length} SPBU cocok` : `${state.points.length} SPBU`;
  const start = found.length ? (page - 1) * state.recapSize + 1 : 0;
  const end = Math.min(page * state.recapSize, found.length);
  $("tinfo").textContent = found.length ? `Menampilkan ${start}–${end} dari ${found.length}` : "";
  $("tpage").textContent = `Hal ${page} / ${pages}`;
  $("tprev").disabled = page <= 1;
  $("tnext").disabled = page >= pages;
}

// ---------- Pilih SPBU (dari pencarian, rekap, atau lingkaran peta) ----------
function focusPoint(p) {
  state.selected = p;
  if (hasCoords(p)) map.flyTo([p.lat, p.lng], Math.max(map.getZoom(), 14), { duration: 0.6 });
  openPanel(p);
  refreshHighlight();
  renderRecap();
}

// ---------- Kartu SPBU ----------
function openPanel(p) {
  state.point = p;
  state.cat = CATEGORIES.find(([key]) => count(p, key) > 0)?.[0] ?? CATEGORIES[0][0];
  state.page = 1;
  $("panel-sub").textContent = p.modular || "";
  $("panel-title").textContent = p.titik || "(tanpa nama)";
  const { filled, total } = completeness(p);
  $("panel-meta").textContent = `${filled} dari ${total} kategori sudah ada foto · ${totalPhotos(p)} foto`;
  const link = $("panel-maps");
  link.hidden = !p.maps;
  if (p.maps) link.href = p.maps;
  $("panel").hidden = false;
  renderPanel();
}

function closePanel() {
  $("panel").hidden = true;
  state.point = null;
  state.selected = null;
  refreshHighlight();
  renderRecap();
}

function selectCat(key) {
  state.cat = key;
  state.page = 1;
  renderPanel();
}

// Tabel 6 kategori. Kategori kosong menulis "Belum ada dokumentasi". Baris yang dipilih menampilkan fotonya.
function renderCatTable() {
  const p = state.point;
  $("cat-rows").replaceChildren(...CATEGORIES.map(([key, label]) => {
    const n = count(p, key);
    const active = key === state.cat;
    const btn = el("button", { type: "button", className: "cat-btn", textContent: label, "aria-pressed": String(active) });
    const tr = el("tr", { className: active ? "is-active" : "" },
      el("td", {}, btn),
      el("td", { className: "num" }, n
        ? el("span", { textContent: `${n} foto` })
        : el("span", { className: "cat-empty", textContent: "Belum ada dokumentasi" })));
    tr.addEventListener("click", () => selectCat(key));
    return tr;
  }));
}

function renderPanel() {
  const p = state.point;
  if (!p) return;
  $("panel-info").replaceChildren(infoLines(p));
  renderCatTable();

  const urls = p.areas[state.cat];
  const { items, page, pages } = pageOf(urls, state.page);
  state.page = page;
  state.list = items.map((f) => f.url);
  $("grid-title").textContent = categoryLabel(state.cat);
  $("count").textContent = `${urls.length} foto`;

  const grid = $("grid");
  grid.replaceChildren();
  if (!urls.length) grid.append(el("p", { className: "empty", textContent: "Belum ada dokumentasi di kategori ini." }));
  const label = categoryLabel(state.cat);
  items.forEach((f, i) => {
    const img = el("img", { src: f.url, alt: `${label} ${i + 1}`, loading: "lazy" });
    // Hijau = sudah diterima, oranye = menunggu. Teks di pojok supaya tidak hanya warna.
    const tag = el("span", { className: "thumb-tag", textContent: f.diterima ? "Diterima" : "Menunggu" });
    const btn = el("button", {
      type: "button",
      className: `thumb ${f.diterima ? "is-diterima" : "is-menunggu"}`,
      "aria-label": `Perbesar foto ${i + 1}, ${f.diterima ? "sudah diterima" : "menunggu"}`,
    }, img, tag);
    btn.addEventListener("click", () => openLb(i));
    grid.append(btn);
  });

  $("pageinfo").textContent = `Hal ${page} / ${pages}`;
  $("prev").disabled = page <= 1;
  $("next").disabled = page >= pages;
}

// ---------- Lightbox ----------
function openLb(i) {
  state.lb = i;
  $("lb").hidden = false;
  showLb();
  $("lb-close").focus();
}

function showLb() {
  const n = state.list.length;
  state.lb = (state.lb + n) % n;
  $("lb-img").src = state.list[state.lb];
  $("lb-prev").hidden = n < 2;
  $("lb-next").hidden = n < 2;
}

function closeLb() {
  $("lb").hidden = true;
  $("lb-img").removeAttribute("src");
}

// ---------- Data ----------
async function loadPoints() {
  try {
    const res = await fetch("/api/public/points", { headers: { Accept: "application/json" } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    state.points = normalizePoints(await res.json(), location.href);
    state.sorted = sortPoints(state.points);
    state.loaded = true;

    // Kartu yang sedang terbuka (mis. habis tambah dokumentasi) menampilkan data terbaru.
    if (state.point) {
      const fresh = state.points.find((p) => isSame(p, state.point)) ?? null;
      state.point = fresh;
      state.selected = fresh;
      if (fresh) renderPanel(); else closePanel();
    }

    renderKpi();
    renderMap();
    renderRecap();
    renderFinderOptions();

    const plotted = state.points.filter(hasCoords);
    if (!state.fitted && plotted.length) {
      map.fitBounds(plotted.map((p) => [p.lat, p.lng]), { padding: [40, 40], maxZoom: 12 });
      state.fitted = true;
    }
  } catch (err) {
    $("status").textContent = `Gagal memuat data (${err.message}). Coba muat ulang.`;
    state.loaded = true;
    renderRecap();
  }
}

// ---------- Kontrol ----------
$("search").addEventListener("input", (e) => { state.query = e.target.value; state.recapPage = 1; renderRecap(); });
$("tsize").addEventListener("change", (e) => { state.recapSize = Number(e.target.value); state.recapPage = 1; renderRecap(); });
$("tprev").addEventListener("click", () => { state.recapPage--; renderRecap(); });
$("tnext").addEventListener("click", () => { state.recapPage++; renderRecap(); });

$("prev").addEventListener("click", () => { state.page--; renderPanel(); });
$("next").addEventListener("click", () => { state.page++; renderPanel(); });
$("close").addEventListener("click", closePanel);

$("lb-close").addEventListener("click", closeLb);
$("lb-prev").addEventListener("click", () => { state.lb--; showLb(); });
$("lb-next").addEventListener("click", () => { state.lb++; showLb(); });

// Login dari tombol kanan atas: pop up di atas halaman, bukan halaman terpisah.
bindLoginForm($("login-form"));
$("login-open").addEventListener("click", openLogin);
$("login-close").addEventListener("click", closeLogin);
$("login").addEventListener("click", (e) => { if (e.target === $("login")) closeLogin(); });

// Tambah dokumentasi hanya dari kartu SPBU, jadi lokasinya selalu terkunci ke titik itu.
$("panel-add").addEventListener("click", () => {
  const p = state.point;
  if (p) openUpload({ modular: p.modular, titik: p.titik }, { onChange: loadPoints });
});

// Escape menutup lapisan paling atas: lightbox, lalu popup tambah dokumentasi, lalu kartu.
document.addEventListener("keydown", (e) => {
  if (!$("lb").hidden) {
    if (e.key === "Escape") closeLb();
    if (e.key === "ArrowLeft") { state.lb--; showLb(); }
    if (e.key === "ArrowRight") { state.lb++; showLb(); }
  } else if (isLoginOpen()) {
    if (e.key === "Escape") closeLogin();
  } else if (isUploadOpen()) {
    if (e.key === "Escape") closeUpload();
  } else if (!$("panel").hidden && e.key === "Escape") {
    closePanel();
  }
});

loadPoints();
