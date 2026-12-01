import { CATEGORIES, normalizePoints, pageOf } from "./core.js";

const $ = (id) => document.getElementById(id);
const SRC = "/api/public/points";
const state = { points: [], point: null, cat: CATEGORIES[0][0], page: 1, lb: 0, list: [] };

function el(tag, props = {}, ...kids) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...kids);
  return node;
}

const map = L.map("map", { zoomControl: true }).setView([-2.5, 118], 5);
L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
  maxZoom: 19,
  attribution: "&copy; OpenStreetMap",
}).addTo(map);

function popupFor(p) {
  const btn = el("button", { type: "button", textContent: "Lihat dokumentasi" });
  btn.addEventListener("click", () => openPanel(p));
  const kids = [el("strong", { textContent: p.titik || "(tanpa nama)" })];
  if (p.modular) kids.push(el("div", { className: "muted", textContent: p.modular }));
  if (p.snapshot) kids.push(el("img", { src: p.snapshot, alt: `Foto ${p.titik}`, loading: "lazy" }));
  if (p.maps) kids.push(el("div", {}, el("a", { href: p.maps, target: "_blank", rel: "noopener", textContent: "Buka di Google Maps" })));
  kids.push(btn);
  return el("div", { className: "popup" }, ...kids);
}

function render() {
  const plotted = state.points.filter((p) => p.lat !== null && p.lng !== null);
  for (const p of plotted) {
    L.circleMarker([p.lat, p.lng], { radius: 8, color: "#fff", weight: 2, fillColor: "#0b4f8a", fillOpacity: 0.9 })
      .bindPopup(popupFor(p))
      .addTo(map);
  }
  const missing = state.points.length - plotted.length;
  $("status").textContent = `${plotted.length} titik SPBU` + (missing ? ` (${missing} belum punya koordinat)` : "");
}

function openPanel(p) {
  state.point = p;
  state.cat = CATEGORIES[0][0];
  state.page = 1;
  $("panel-title").textContent = p.titik || "(tanpa nama)";
  $("panel-sub").textContent = p.modular;
  $("panel").hidden = false;
  renderPanel();
}

function renderPanel() {
  const p = state.point;
  const sel = $("cat");
  if (!sel.options.length) {
    for (const [key, label] of CATEGORIES) sel.append(el("option", { value: key }));
  }
  for (const opt of sel.options) {
    const [, label] = CATEGORIES.find(([k]) => k === opt.value);
    opt.textContent = `${label} (${p.areas[opt.value].length})`;
  }
  sel.value = state.cat;

  const urls = p.areas[state.cat];
  const { items, page, pages } = pageOf(urls, state.page);
  state.page = page;
  state.list = items;
  $("count").textContent = `${urls.length} foto`;

  const grid = $("grid");
  grid.replaceChildren();
  if (!urls.length) grid.append(el("p", { className: "empty", textContent: "Belum ada foto di kategori ini." }));
  items.forEach((src, i) => {
    const img = el("img", { src, alt: `${CATEGORIES.find(([k]) => k === state.cat)[1]} ${i + 1}`, loading: "lazy" });
    const btn = el("button", { type: "button", className: "thumb", "aria-label": `Perbesar foto ${i + 1}` }, img);
    btn.addEventListener("click", () => openLb(i));
    grid.append(btn);
  });

  $("pageinfo").textContent = `Hal ${page} / ${pages}`;
  $("prev").disabled = page <= 1;
  $("next").disabled = page >= pages;
}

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

function closeLb() { $("lb").hidden = true; $("lb-img").removeAttribute("src"); }

$("cat").addEventListener("change", (e) => { state.cat = e.target.value; state.page = 1; renderPanel(); });
$("prev").addEventListener("click", () => { state.page--; renderPanel(); });
$("next").addEventListener("click", () => { state.page++; renderPanel(); });
$("close").addEventListener("click", () => { $("panel").hidden = true; });
$("lb-close").addEventListener("click", closeLb);
$("lb-prev").addEventListener("click", () => { state.lb--; showLb(); });
$("lb-next").addEventListener("click", () => { state.lb++; showLb(); });
document.addEventListener("keydown", (e) => {
  if ($("lb").hidden === false) {
    if (e.key === "Escape") closeLb();
    if (e.key === "ArrowLeft") { state.lb--; showLb(); }
    if (e.key === "ArrowRight") { state.lb++; showLb(); }
  } else if (e.key === "Escape") {
    $("panel").hidden = true;
  }
});

fetch(SRC, { headers: { Accept: "application/json" } })
  .then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); })
  .then((raw) => {
    state.points = normalizePoints(raw, location.href);
    render();
    const plotted = state.points.filter((p) => p.lat !== null && p.lng !== null);
    if (plotted.length) map.fitBounds(plotted.map((p) => [p.lat, p.lng]), { padding: [30, 30], maxZoom: 12 });
  })
  .catch((err) => { $("status").textContent = `Gagal memuat data (${err.message}). Coba muat ulang.`; });
