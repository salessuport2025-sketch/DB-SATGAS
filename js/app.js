import {
  CATEGORIES, normalizePoints, pageOf, completeness, hasPhotosIn, searchPoints, sortPoints,
} from "./core.js";
import { openUpload, closeUpload, isUploadOpen } from "./upload.js";

const $ = (id) => document.getElementById(id);

// Warna penanda sama dengan token --red, --blue, dan --green di style.css.
const LEVEL_COLOR = { none: "#ed1c24", partial: "#0054a6", full: "#00a651" };
const LEVEL_CHIP = { none: "red", partial: "blue", full: "green" };
const R_NORMAL = 8, R_HOVER = 11, R_SELECTED = 9;

const state = {
  points: [], sorted: [], loaded: false, fitted: false,
  point: null,            // titik yang panelnya terbuka
  selected: null,         // titik yang disorot di peta dan tabel
  cat: CATEGORIES[0][0], page: 1, lb: 0, list: [],
  query: "", tablePage: 1, tableSize: 25,
};

const hasCoords = (p) => p.lat !== null && p.lng !== null;
const count = (p, cat) => p.areas[cat].length;
const totalPhotos = (p) => CATEGORIES.reduce((n, [key]) => n + count(p, key), 0);
const keyOf = (p) => `${p.modular}|${p.titik}`;
const isSame = (a, b) => !!a && !!b && keyOf(a) === keyOf(b);

function el(tag, props = {}, ...kids) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...kids);
  return node;
}

// ---------- Peta ----------
const map = L.map("map", { zoomControl: true, scrollWheelZoom: false }).setView([-2.5, 118], 5);
L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
  maxZoom: 19,
  attribution: "&copy; OpenStreetMap",
}).addTo(map);

const markers = L.layerGroup().addTo(map);
const markerByKey = new Map();
// Lingkaran sorot untuk titik yang dipilih. Tidak bisa diklik, jadi tidak menghalangi penanda.
const halo = L.circleMarker([0, 0], { radius: 16, color: "#0054a6", weight: 3, fill: false, interactive: false });

function markerFor(p) {
  const { level } = completeness(p);
  const m = L.circleMarker([p.lat, p.lng], {
    radius: R_NORMAL, color: "#ffffff", weight: 2, fillColor: LEVEL_COLOR[level], fillOpacity: 1,
  });
  m.bindTooltip(p.titik || "(tanpa nama)", { direction: "top", offset: [0, -10], className: "titik-tip" });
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

// Sorot titik terpilih: lingkaran biru di sekeliling penanda, penanda sedikit lebih besar.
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

// ---------- Tabel ----------
function rowFor(p) {
  const { filled, total, level } = completeness(p);
  const tr = el("tr", { className: isSame(p, state.selected) ? "is-selected" : "" },
    el("td", { textContent: p.modular || "–" }),
    el("td", {}, el("button", { type: "button", className: "titik-btn", textContent: p.titik || "(tanpa nama)" })),
    ...CATEGORIES.map(([key]) => el("td", { className: `num${count(p, key) ? "" : " zero"}`, textContent: String(count(p, key)) })),
    el("td", { className: "num" }, el("span", { className: `chip chip-${LEVEL_CHIP[level]}`, textContent: `${filled}/${total}` })));
  tr.addEventListener("click", () => focusPoint(p));
  tr.addEventListener("mouseenter", () => markerByKey.get(keyOf(p))?.setRadius(R_HOVER));
  tr.addEventListener("mouseleave", () => markerByKey.get(keyOf(p))?.setRadius(isSame(p, state.selected) ? R_SELECTED : R_NORMAL));
  return tr;
}

function renderTable() {
  const found = searchPoints(state.sorted, state.query);
  const { items, page, pages } = pageOf(found, state.tablePage, state.tableSize);
  state.tablePage = page;

  $("thead").replaceChildren(el("tr", {},
    el("th", { textContent: "Modular" }),
    el("th", { textContent: "Titik" }),
    ...CATEGORIES.map(([, label]) => el("th", { className: "num", textContent: label })),
    el("th", { className: "num", textContent: "Lengkap" })));

  const colSpan = CATEGORIES.length + 3;
  if (!state.loaded) {
    $("rows").replaceChildren(el("tr", {}, el("td", { colSpan, className: "empty", textContent: "Memuat titik…" })));
  } else if (!items.length) {
    $("rows").replaceChildren(el("tr", {}, el("td", { colSpan, className: "empty", textContent: "Tidak ada titik yang cocok." })));
  } else {
    $("rows").replaceChildren(...items.map(rowFor));
  }

  const q = state.query.trim();
  $("table-count").textContent = q ? `${found.length} dari ${state.points.length} titik cocok` : `${state.points.length} titik`;
  const start = found.length ? (page - 1) * state.tableSize + 1 : 0;
  const end = Math.min(page * state.tableSize, found.length);
  $("tinfo").textContent = found.length ? `Menampilkan ${start}–${end} dari ${found.length}` : "";
  $("tpage").textContent = `Hal ${page} / ${pages}`;
  $("tprev").disabled = page <= 1;
  $("tnext").disabled = page >= pages;
}

// ---------- Pilih titik (dari baris tabel atau lingkaran peta) ----------
function focusPoint(p) {
  state.selected = p;
  if (hasCoords(p)) map.flyTo([p.lat, p.lng], Math.max(map.getZoom(), 14), { duration: 0.6 });
  openPanel(p);
  refreshHighlight();
  renderTable();
}

// ---------- Panel dokumentasi ----------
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
  renderTable();
}

function renderPanel() {
  const p = state.point;
  if (!p) return;
  const total = totalPhotos(p);
  $("none-note").hidden = total > 0;

  $("cat").replaceChildren(...CATEGORIES.map(([key, label]) =>
    el("option", { value: key, textContent: `${label} (${count(p, key)})` })));
  $("cat").value = state.cat;

  const urls = p.areas[state.cat];
  const { items, page, pages } = pageOf(urls, state.page);
  state.page = page;
  state.list = items;
  $("count").textContent = `${urls.length} foto di kategori ini`;

  const grid = $("grid");
  grid.replaceChildren();
  if (!urls.length && total > 0) grid.append(el("p", { className: "empty", textContent: "Belum ada foto di kategori ini." }));
  const label = CATEGORIES.find(([k]) => k === state.cat)[1];
  items.forEach((src, i) => {
    const img = el("img", { src, alt: `${label} ${i + 1}`, loading: "lazy" });
    const btn = el("button", { type: "button", className: "thumb", "aria-label": `Perbesar foto ${i + 1}` }, img);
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

    // Kalau panel sedang terbuka (mis. habis tambah foto), tampilkan data terbaru.
    if (state.point) {
      const fresh = state.points.find((p) => isSame(p, state.point)) ?? null;
      state.point = fresh;
      state.selected = fresh;
      if (fresh) renderPanel(); else closePanel();
    }

    renderKpi();
    renderMap();
    renderTable();

    const plotted = state.points.filter(hasCoords);
    if (!state.fitted && plotted.length) {
      map.fitBounds(plotted.map((p) => [p.lat, p.lng]), { padding: [40, 40], maxZoom: 12 });
      state.fitted = true;
    }
  } catch (err) {
    $("status").textContent = `Gagal memuat data (${err.message}). Coba muat ulang.`;
    state.loaded = true;
    renderTable();
  }
}

// ---------- Kontrol ----------
$("search").addEventListener("input", (e) => { state.query = e.target.value; state.tablePage = 1; renderTable(); });
$("tsize").addEventListener("change", (e) => { state.tableSize = Number(e.target.value); state.tablePage = 1; renderTable(); });
$("tprev").addEventListener("click", () => { state.tablePage--; renderTable(); });
$("tnext").addEventListener("click", () => { state.tablePage++; renderTable(); });

$("cat").addEventListener("change", (e) => { state.cat = e.target.value; state.page = 1; renderPanel(); });
$("prev").addEventListener("click", () => { state.page--; renderPanel(); });
$("next").addEventListener("click", () => { state.page++; renderPanel(); });
$("close").addEventListener("click", closePanel);

$("lb-close").addEventListener("click", closeLb);
$("lb-prev").addEventListener("click", () => { state.lb--; showLb(); });
$("lb-next").addEventListener("click", () => { state.lb++; showLb(); });

$("open-upload").addEventListener("click", () => openUpload(null, { onChange: loadPoints }));
$("panel-add").addEventListener("click", () => {
  const p = state.point;
  if (p) openUpload({ modular: p.modular, titik: p.titik }, { onChange: loadPoints });
});

// Escape menutup lapisan paling atas: lightbox, lalu popup upload, lalu panel.
document.addEventListener("keydown", (e) => {
  if (!$("lb").hidden) {
    if (e.key === "Escape") closeLb();
    if (e.key === "ArrowLeft") { state.lb--; showLb(); }
    if (e.key === "ArrowRight") { state.lb++; showLb(); }
  } else if (isUploadOpen()) {
    if (e.key === "Escape") closeUpload();
  } else if (!$("panel").hidden && e.key === "Escape") {
    closePanel();
  }
});

loadPoints();
