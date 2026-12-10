import {
  CATEGORIES, progressByMor, morNames, inMor, progressByCategory, normalizePoints, pageOf, completeness, searchPoints, sortPoints, pointLabel, findPoint,
  spbuUrl, spbuFromSearch, findSpbu, driveFullUrl, mainPhoto, galleryCards, canTakeMapFocus, mapKeyAction, inKategori,
} from "./core.js";
import { buildKm306Pdf, pdfName } from "./km306-pdf.js";
import { buildKm306Pptx } from "./km306-ppt.js";
import { openUpload, closeUpload, isUploadOpen } from "./upload.js";
import { openLogin, closeLogin, isLoginOpen, bindLoginForm } from "./login.js";

const $ = (id) => document.getElementById(id);

// Warna penanda sama dengan token --red, --blue, dan --green di style.css.
const LEVEL_COLOR = { none: "#ed1c24", partial: "#0054a6", full: "#00a651" };
const LEVEL_CHIP = { none: "red", partial: "blue", full: "green" };
const R_NORMAL = 8, R_HOVER = 11, R_SELECTED = 10;

// Tautan satu SPBU (/?spbu=...&modular=...): halaman penuh yang hanya berisi titik itu.
const SPBU_REF = spbuFromSearch(location.search);
if (SPBU_REF) document.body.classList.add("single");

const state = {
  mor: "",
  points: [], sorted: [], loaded: false, fitted: false,
  point: null,            // SPBU yang kartunya terbuka
  selected: null,         // SPBU yang disorot di peta dan rekap
  lb: 0, list: [],
  query: "", kats: CATEGORIES.map(([key]) => key), katStatus: "", recapPage: 1, recapSize: 25,
};

const hasCoords = (p) => p.lat !== null && p.lng !== null;
const count = (p, cat) => p.areas[cat].length;
const totalPhotos = (p) => CATEGORIES.reduce((n, [key]) => n + count(p, key), 0);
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
  const pair = (k, v) => el("div", {}, el("dt", { textContent: k }), el("dd", {}, v));
  return el("dl", { className: "pop-info" },
    pair("MOR", text(p.mor)), pair("Kategori", text(p.kategori)),
    pair("Modular", badge(p.jumlahModular)), pair("Tenda", badge(p.jumlahTenda)));
}

// Isi popup saat lingkaran diklik: nama titik, info WS, dan "Lihat Detail" untuk membuka panel.
function popupFor(p) {
  const btn = el("button", { type: "button", className: "pop-btn", textContent: "Lihat Detail" });
  btn.addEventListener("click", () => { map.closePopup(); showDetail(p); });
  // Share link Maps: pakai Web Share bila ada; kalau tidak, salin ke clipboard dan tampilkan konfirmasi di tombol.
  const label = "Share link Maps";
  const share = el("button", { type: "button", className: "pop-btn pop-btn-alt", textContent: label });
  share.addEventListener("click", async () => {
    const url = `https://www.google.com/maps?q=${p.lat},${p.lng}`;
    const flash = (t) => { share.textContent = t; setTimeout(() => { share.textContent = label; }, 2000); };
    try {
      if (navigator.share) await navigator.share({ title: p.titik || "Titik SPBU", url });
      else { await navigator.clipboard.writeText(url); flash("Link tersalin"); }
    } catch (e) {
      if (e.name !== "AbortError") flash("Gagal menyalin");
    }
  });
  return el("div", { className: "popup" },
    el("strong", { textContent: p.titik || "(tanpa nama)" }),
    infoLines(p),
    btn,
    share);
}

// ---------- Peta ----------
const map = L.map("map", { zoomControl: true, scrollWheelZoom: true }).setView([-2.5, 118], 5);
L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
  maxZoom: 19,
  attribution: "&copy; OpenStreetMap",
}).addTo(map);
// Tombol zoom/geser berlaku saat kursor di atas peta, tanpa perlu fokus di peta. Kalau peta sudah difokus, Leaflet yang menangani.
let cursorOnMap = false;
$("map").addEventListener("mouseenter", () => { cursorOnMap = true; });
$("map").addEventListener("mouseleave", () => { cursorOnMap = false; });
document.addEventListener("keydown", (e) => {
  const act = mapKeyAction(e.key, e.code);
  if (!act || !cursorOnMap || e.altKey || e.ctrlKey || e.metaKey) return;
  const el = document.activeElement;
  if (el === map.getContainer() || !canTakeMapFocus(el)) return;
  e.preventDefault();
  if (act.zoom) (act.zoom > 0 ? map.zoomIn() : map.zoomOut());
  else map.panBy(act.pan.map((v) => v * 80));
});

const markers = L.layerGroup().addTo(map);
// Satu lingkaran per titik. Yang dipilih digambar dari lingkaran itu sendiri (bukan lapisan terpisah),
// jadi selalu tepat di tengah.
const markerByKey = new Map(); // key -> { m, p }

function paint(m, p) {
  const sel = isSame(p, state.selected);
  m.setRadius(sel ? R_SELECTED : R_NORMAL);
  m.setStyle({ color: sel ? "#0054a6" : "#ffffff", weight: sel ? 3 : 2 });
}

function markerFor(p) {
  const { level } = completeness(p);
  const m = L.circleMarker([p.lat, p.lng], {
    radius: R_NORMAL, color: "#ffffff", weight: 2, fillColor: LEVEL_COLOR[level], fillOpacity: 1,
  });
  m.bindTooltip(p.titik || "(tanpa nama)", { direction: "top", offset: [0, -10], className: "titik-tip" });
  // Klik lingkaran hanya membuka popup legenda. Panel kanan dan zoom baru terjadi lewat "Lihat Detail".
  m.bindPopup(popupFor(p), { offset: [0, -R_NORMAL], closeButton: true, minWidth: 320, maxWidth: 340 });
  m.on("mouseover", () => { m.setRadius(R_HOVER); m.bringToFront(); });
  m.on("mouseout", () => paint(m, p));
  return m;
}

function renderMap() {
  markers.clearLayers();
  markerByKey.clear();
  const located = state.points.filter(hasCoords);
  for (const p of located) {
    const m = markerFor(p);
    markerByKey.set(keyOf(p), { m, p });
    m.addTo(markers);
  }
  const missing = state.points.length - located.length;
  $("status").textContent = `${state.points.length} titik · ${located.length} tampil di peta`
    + (missing ? ` · ${missing} belum punya koordinat` : "");
  refreshHighlight();
}

// Sorot SPBU terpilih: lingkaran lebih besar dengan garis biru, digambar pada lingkaran itu sendiri.
function refreshHighlight() {
  for (const { m, p } of markerByKey.values()) {
    const on = inMor(p, state.mor);
    const level = completeness(p).level;
    m.setStyle({ fillColor: on ? LEVEL_COLOR[level] : "#c9ced6", fillOpacity: on ? 1 : 0.7 });
    paint(m, p);
  }
  const sel = state.selected && markerByKey.get(keyOf(state.selected));
  if (sel) sel.m.bringToFront();
}

// ---------- KPI ----------
const REDUCE_MOTION = matchMedia("(prefers-reduced-motion: reduce)").matches;

// Angka naik halus dari nilai sebelumnya ke nilai baru.
function countUp(node, to) {
  const from = Number(node.dataset.v || 0);
  node.dataset.v = String(to);
  if (REDUCE_MOTION || from === to) { node.textContent = String(to); return; }
  const t0 = performance.now();
  const step = (now) => {
    const k = Math.min(1, (now - t0) / 700);
    node.textContent = String(Math.round(from + (to - from) * (1 - (1 - k) ** 3)));
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

// Progress per MOR di atas Rekap SPBU: persen kategori terisi dan jumlah foto.
// Pilih MOR dari daftar atau dari kartu progress: peta, rekap, dan progress ikut berubah.
function setMor(mor) {
  state.mor = mor;
  state.recapPage = 1;
  const sel = $("mor-select");
  if (sel) sel.value = mor;
  // Galeri ikut MOR yang dipilih: centang MOR lain di dropdown galeri dimatikan.
  galOffMors.clear();
  if (mor) [...new Set(state.points.map((p) => p.mor || ""))].forEach((m) => { if (m !== mor) galOffMors.add(m); });
  renderGaleriFilters();
  renderGaleri();
  refreshHighlight();
  renderMorProgress();
  renderRecap();
  const inside = state.points.filter((p) => inMor(p, mor) && hasCoords(p));
  if (mor && inside.length) map.fitBounds(inside.map((p) => [p.lat, p.lng]), { padding: [40, 40], maxZoom: 12 });
}

function renderMorSelect() {
  const sel = $("mor-select");
  if (!sel || sel.options.length) return;
  sel.append(el("option", { value: "", textContent: "Semua MOR" }));
  for (const m of morNames(state.points)) sel.append(el("option", { value: m, textContent: m }));
  sel.addEventListener("change", () => setMor(sel.value));
}

function renderCatProgress() {
  const box = $("cat-progress");
  if (!box) return;
  const scope = state.points.filter((p) => inMor(p, state.mor));
  box.replaceChildren(...progressByCategory(scope).map((r) => {
    const fill = el("i", {});
    fill.style.width = `${r.pct}%`;
    const active = state.kats.length === 1 && state.kats[0] === r.key;
    return el("li", { className: "cat-row" + (active ? " is-active" : ""), tabIndex: 0, role: "button",
      "aria-pressed": String(active), onclick: () => catPick(r.key) },
      el("span", { textContent: r.label.split(" (")[0] }),
      el("span", { className: "mor-bar", "aria-hidden": "true" }, fill),
      el("span", { className: "muted", textContent: `${r.filled}/${r.target} titik · ${r.photos} foto · ${r.pct}%` }));
  }));
}

// Klik kategori: hanya kategori itu yang tampil (Rekap, Export, Galeri). Klik lagi = semua kategori.
function catPick(key) {
  const only = state.kats.length === 1 && state.kats[0] === key;
  state.kats = only ? CATEGORIES.map(([k]) => k) : [key];
  katRefresh();
  galOffCats.clear();
  CATEGORIES.forEach(([k]) => { if (!state.kats.includes(k)) galOffCats.add(k); });
  renderGaleriFilters();
  renderGaleri();
  renderCatProgress();
}

// Klik MOR di tabel atau pilih di daftar: sudah menyaring halaman. Kolom cari ikut dipakai Rekap.
function renderMorProgress() {
  const box = $("mor-progress");
  if (!box) return;
  renderMorSelect();
  renderCatProgress();
  const all = progressByMor(state.points);
  const rows = all.filter((r) => !state.mor || r.mor === state.mor);
  const totalPhotos = rows.reduce((n, r) => n + r.photos, 0);
  $("mor-total").textContent = `${totalPhotos} foto`;
  box.replaceChildren(morOverview(rows), morTable(rows));
}

// Hero: donut besar berisi persen progress (terisi / target) dan kartu KPI. Mengikuti filter MOR.
function morOverview(rows) {
  const titik = rows.reduce((n, r) => n + r.titik, 0);
  const target = rows.reduce((n, r) => n + r.target, 0);
  const filled = rows.reduce((n, r) => n + r.filled, 0);
  const photos = rows.reduce((n, r) => n + r.photos, 0);
  const pct = target ? Math.round((filled / target) * 100) : 0;
  const R = 40, C = 2 * Math.PI * R;
  const NS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", "0 0 100 100");
  svg.setAttribute("class", "donut");
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", `Progress ${pct}%`);
  const track = document.createElementNS(NS, "circle");
  track.setAttribute("cx", "50"); track.setAttribute("cy", "50"); track.setAttribute("r", String(R)); track.setAttribute("class", "donut-track");
  const arc = document.createElementNS(NS, "circle");
  arc.setAttribute("cx", "50"); arc.setAttribute("cy", "50"); arc.setAttribute("r", String(R)); arc.setAttribute("class", "donut-arc");
  arc.setAttribute("stroke-dasharray", `${(C * pct) / 100} ${C}`);
  arc.setAttribute("transform", "rotate(-90 50 50)");
  svg.append(track, arc);
  const kpi = (label, value, sub) => el("div", { className: "kpi" },
    el("span", { className: "kpi-label", textContent: label }),
    el("strong", { textContent: value }),
    el("span", { className: "kpi-sub", textContent: sub }));
  return el("div", { className: "mor-overview" },
    el("div", { className: "mor-hero" },
      el("div", { className: "donut-wrap" }, svg,
        el("div", { className: "donut-label" }, el("strong", { textContent: `${pct}%` }), el("span", { textContent: "progress" }))),
      el("div", { className: "mor-hero-text" },
        el("span", { className: "mor-hero-kicker", textContent: "Progress kategori" }),
        el("h3", { textContent: `${filled} / ${target} kategori terisi` }),
        el("p", { textContent: `${target - filled} kategori belum ada foto` }))),
    el("div", { className: "kpis" },
      kpi("Total titik", String(titik), "titik SPBU dalam cakupan"),
      kpi("Target", String(target), "titik × 6 kategori"),
      kpi("Terisi", String(filled), `${pct}% dari target`),
      kpi("Jumlah foto", String(photos), "semua foto terunggah")));
}

// Tabel per MOR, gaya rekap SITICA: nama, titik, target, terisi, progress, foto, bar mini.
function morTable(rows) {
  const head = ["MOR", "Titik", "Target", "Terisi", "Progress", "Foto", ""].map((h) => el("th", { textContent: h }));
  const body = rows.map((r) => {
    const fill = el("i", {});
    fill.style.width = `${r.pct}%`;
    return el("tr", { className: r.mor === state.mor ? "is-active" : "", tabIndex: 0, onclick: () => setMor(r.mor === state.mor ? "" : r.mor) },
      el("td", { className: "mor-name", textContent: r.mor }),
      el("td", { className: "num", textContent: String(r.titik) }),
      el("td", { className: "num", textContent: String(r.target) }),
      el("td", { className: "num", textContent: String(r.filled) }),
      el("td", { className: "num", textContent: `${r.pct}%` }),
      el("td", { className: "num", textContent: String(r.photos) }),
      el("td", {}, el("span", { className: "mor-bar", "aria-hidden": "true" }, fill)));
  });
  return el("div", { className: "table-wrap" },
    el("table", { className: "mor-table" },
      el("thead", {}, el("tr", {}, ...head)),
      el("tbody", {}, ...body)));
}
function renderKpi() {
  const total = state.points.length;
  const modular = new Set(state.points.map((p) => p.modular).filter(Boolean));
  const map = state.points.filter(hasCoords).length;
  const full = state.points.filter((p) => completeness(p).level === "full").length;
  const none = state.points.filter((p) => completeness(p).level === "none").length;
  countUp($("kpi-total"), total);
  $("kpi-modular").textContent = `${modular.size} modular`;
  countUp($("kpi-map"), map);
  countUp($("kpi-full"), full);
  countUp($("kpi-none"), none);
  for (const [id, n] of [["kpi-bar-map", map], ["kpi-bar-full", full], ["kpi-bar-none", none]]) {
    $(id).style.width = total ? `${Math.round((n / total) * 100)}%` : "0%";
  }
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
function segments(p, kats) {
  return el("span", { className: "seg", "aria-hidden": "true" },
    ...CATEGORIES.filter(([key]) => kats.includes(key)).map(([key, label]) => el("i", {
      className: count(p, key) ? "on" : "",
      title: `${label}: ${count(p, key)} foto`,
    })));
}

function recapItem(p, no) {
  const { filled, total, level } = completeness(p, state.kats);
  const btn = el("button", {
    type: "button",
    className: `rekap-row${isSame(p, state.selected) ? " is-selected" : ""}`,
    "aria-label": `${p.titik || "(tanpa nama)"}, ${p.modular || "tanpa modular"}, ${filled} dari ${total} kategori terdokumentasi`,
  },
    el("span", { className: "rekap-no", textContent: String(no) }),
    el("span", { className: "rekap-main" },
      el("strong", { textContent: p.titik || "(tanpa nama)" }),
      el("span", { className: "muted", textContent: p.modular || "–" })),
    segments(p, state.kats),
    el("span", { className: `chip chip-${LEVEL_CHIP[level]}`, textContent: `${filled}/${total}` }));
  btn.addEventListener("click", () => focusPoint(p));
  btn.addEventListener("mouseenter", () => markerByKey.get(keyOf(p))?.m.setRadius(R_HOVER));
  btn.addEventListener("mouseleave", () => {
    const hit = markerByKey.get(keyOf(p));
    if (hit) paint(hit.m, hit.p);
  });
  return el("li", {}, btn);
}

function renderRecap() {
  const found = searchPoints(state.sorted, state.query).filter((p) => inMor(p, state.mor) && inKategori(p, state.kats, state.katStatus));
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

// ---------- Pilih SPBU ----------
// Dari pencarian dan rekap: terbang ke titik (zoom minimal 14) lalu buka panel.
function focusPoint(p) {
  state.selected = p;
  if (hasCoords(p)) map.flyTo([p.lat, p.lng], Math.max(map.getZoom(), 14), { duration: 0.6 });
  openPanel(p);
  refreshHighlight();
  renderRecap();
}

// Dari lingkaran di peta, setelah "Lihat Detail": tidak mengubah zoom, hanya memusatkan titik.
function showDetail(p) {
  state.selected = p;
  if (hasCoords(p)) map.panTo([p.lat, p.lng], { animate: true, duration: 0.4 });
  openPanel(p);
  refreshHighlight();
  renderRecap();
}

// ---------- Kartu SPBU ----------
// Foto: thumbnail Drive dulu. Kalau gagal dimuat (file baru belum punya thumbnail), pakai file aslinya.
function photoImg(url, alt) {
  const img = el("img", { src: url, alt, loading: "lazy" });
  img.addEventListener("error", () => {
    const full = driveFullUrl(img.src);
    if (full && img.src !== full) img.src = full;
  });
  return img;
}

function openLbList(urls, i, labels) {
  state.list = urls;
  state.labels = labels;
  openLb(i);
}

function openPanel(p) {
  state.point = p;
  $("panel-sub").textContent = p.modular || "";
  $("panel-title").textContent = p.titik || "(tanpa nama)";
  const { filled, total } = completeness(p);
  $("panel-meta").textContent = `${filled} dari ${total} kategori sudah ada foto · ${totalPhotos(p)} foto`;
  const link = $("panel-maps");
  link.hidden = !p.maps;
  if (p.maps) link.href = p.maps;
  const tab = $("panel-newtab");
  tab.hidden = false;
  tab.href = spbuUrl(p);
  $("panel-add").hidden = false;
  $("panel").hidden = false;
  renderPanel();
}

// Panel untuk tautan satu SPBU yang tidak cocok dengan titik mana pun.
function showMissing() {
  $("panel").hidden = false;
  $("panel-sub").textContent = "";
  $("panel-title").textContent = "SPBU tidak ditemukan";
  $("panel-meta").textContent = "Tautan ini tidak cocok dengan titik mana pun. Kembali ke daftar untuk memilih SPBU.";
  $("panel-info").replaceChildren();
  $("panel-maps").hidden = true;
  $("panel-newtab").hidden = true;
  $("panel-add").hidden = true;
  $("cat-rows").replaceChildren();
  $("grid-title").textContent = "";
  $("count").textContent = "";
  $("strip").replaceChildren();
}

function closePanel() {
  $("panel").hidden = true;
  state.point = null;
  state.selected = null;
  refreshHighlight();
  renderRecap();
}

// Tabel 6 kategori. Kategori kosong menulis "Belum ada dokumentasi". Klik baris membuka daftar fotonya.
function renderCatTable() {
  const p = state.point;
  $("cat-rows").replaceChildren(...CATEGORIES.map(([key, label]) => {
    const n = count(p, key);
    const btn = el("button", { type: "button", className: "cat-btn", textContent: label.split(" (")[0] });
    const tr = el("tr", {},
      el("td", {}, btn),
      el("td", { className: "num" }, n
        ? el("span", { textContent: `${n} foto` })
        : el("span", { className: "cat-empty", textContent: "Belum ada dokumentasi" })));
    tr.addEventListener("click", () => openCatModal(key));
    return tr;
  }));
}

// Semua foto yang sudah diupload, urut kategori. Tiap foto diberi nama kategorinya.
function renderPanel() {
  const p = state.point;
  if (!p) return;
  $("panel-info").replaceChildren(infoLines(p));
  renderCatTable();

  const all = CATEGORIES.flatMap(([key, label]) => p.areas[key].map((f) => ({ url: f.url, label: label.split(" (")[0] })));
  const urls = all.map((f) => f.url);
  $("count").textContent = `${all.length} foto`;
  const strip = $("strip");
  strip.replaceChildren();
  if (!all.length) strip.append(el("p", { className: "empty", textContent: "SPBU belum ada dokumentasi" }));
  all.forEach((f, i) => {
    const btn = el("button", {
      type: "button",
      className: "strip-item",
      role: "listitem",
      "aria-label": `${f.label}, foto ${i + 1}. Perbesar`,
    }, photoImg(f.url, `${f.label} ${i + 1}`), el("span", { className: "strip-cap", textContent: f.label }));
    btn.addEventListener("click", () => openLbList(urls, i, all.map((x) => x.label)));
    strip.append(btn);
  });
}

// Pop-up biru di tengah: semua foto satu kategori.
function openCatModal(key) {
  const p = state.point;
  const label = CATEGORIES.find(([k]) => k === key)[1].split(" (")[0];
  const urls = p.areas[key].map((f) => f.url);
  const main = mainPhoto(p, key);
  $("catmodal-sub").textContent = [p.modular, p.titik].filter(Boolean).join(" · ");
  $("catmodal-title").textContent = `${label} (${urls.length} foto)`;
  const grid = $("catmodal-grid");
  if (!urls.length && !main) {
    grid.replaceChildren(el("p", { className: "catmodal-empty", textContent: "Kategori ini belum ada dokumentasi." }));
  } else {
    const parts = [];
    // Foto utama (pilihan admin) tampil besar di atas, lalu semua foto kategori ini.
    if (main) {
      const big = el("button", { type: "button", className: "catmodal-main", "aria-label": `Perbesar foto utama ${label}` },
        photoImg(main, `Foto utama ${label}`), el("span", { className: "catmodal-tag", textContent: "Foto utama" }));
      big.addEventListener("click", () => { const list = [main, ...urls.filter((u) => u !== main)]; openLbList(list, 0, list.map(() => label)); });
      parts.push(big);
    }
    urls.forEach((url, i) => {
      const btn = el("button", { type: "button", className: "catmodal-item", "aria-label": `Perbesar foto ${label} ${i + 1}` },
        photoImg(url, `${label} ${i + 1}`));
      btn.addEventListener("click", () => openLbList(urls, i, urls.map(() => label)));
      parts.push(btn);
    });
    grid.replaceChildren(...parts);
  }
  $("catmodal").hidden = false;
  document.body.classList.add("modal-open");
  $("catmodal-close").focus();
}

function closeCatModal() {
  $("catmodal").hidden = true;
  document.body.classList.remove("modal-open");
}

// ---------- Export PDF KM 306 B ----------
// Pilihan SPBU disimpan sebagai indeks ke state.points. ALL mengekspor semua SPBU, tidak tergantung pilihan.
state.pdfPick = new Set();

// Lengkap = semua 6 kategori punya foto (level "full"). Belum lengkap = selebihnya.
function pdfVisible() {
  const mor = $("pdf-mor").value;
  const st = $("pdf-status").value;
  return state.points.map((p, i) => ({ p, i })).filter(({ p }) => inMor(p, mor)
    && (!st || (st === "lengkap") === (completeness(p).level === "full")) && inKategori(p, state.kats, state.katStatus));
}

function setPdfMsg(text) { $("pdf-msg").textContent = text || ""; }

function renderPdfList() {
  const all = $("pdf-all").checked;
  const rows = pdfVisible();
  $("pdf-list").replaceChildren(...rows.map(({ p, i }) => {
    const cb = el("input", { type: "checkbox", checked: state.pdfPick.has(i) || all, disabled: all });
    cb.addEventListener("change", () => {
      if (cb.checked) state.pdfPick.add(i); else state.pdfPick.delete(i);
      renderPdfList();
    });
    return el("li", {}, el("label", { className: "pdf-row" }, cb,
      el("span", { textContent: `${p.titik || "(tanpa nama)"} · ${p.modular || "-"}${p.mor ? " · " + p.mor : ""}` })));
  }));
  const n = all ? state.points.length : state.pdfPick.size;
  $("pdf-count").textContent = `${n} SPBU akan diekspor${all ? " (ALL)" : ""}`;
}

function openPdf() {
  const sel = $("pdf-mor");
  if (!sel.options.length) {
    sel.append(el("option", { value: "", textContent: "Semua MOR" }));
    for (const m of morNames(state.points)) sel.append(el("option", { value: m, textContent: m }));
    sel.addEventListener("change", renderPdfList);
  }
  setPdfMsg("");
  renderPdfList();
  $("pdfmodal").hidden = false;
  document.body.classList.add("modal-open");
  $("pdf-close").focus();
}

function closePdf() {
  $("pdfmodal").hidden = true;
  document.body.classList.remove("modal-open");
}

// Judul dokumen dan nama file: nama SPBU kalau satu, ringkasan kalau banyak.
function exportTitle(picks, all) {
  const names = picks.map((p) => p.titik || "(tanpa nama)");
  const label = all ? `Semua SPBU (${picks.length})`
    : names.length === 1 ? names[0]
    : `${names[0]} dan ${names.length - 1} SPBU lainnya`;
  return `${label}`.replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim();
}

// Export PPTX yang bisa diedit (foto tiap gambar, teks tiap kotak). Foto diunduh dulu, jadi agak lama.
async function exportPpt() {
  const all = $("pdf-all").checked;
  const picks = all ? state.points : state.points.filter((_, i) => state.pdfPick.has(i));
  if (!picks.length) return setPdfMsg("Pilih minimal satu SPBU, atau centang ALL.");
  if (!window.PptxGenJS) return setPdfMsg("Pustaka PPT belum termuat. Muat ulang halaman, lalu coba lagi.");
  const title = exportTitle(picks, all);
  $("ppt-go").disabled = true;
  setPdfMsg("Membuat PPT, mohon tunggu…");
  try {
    const pptx = await buildKm306Pptx(picks, { PptxGenJS: window.PptxGenJS, title });
    await pptx.writeFile({ fileName: `${title}.pptx` });
    setPdfMsg("");
  } catch (err) {
    setPdfMsg(`Gagal membuat PPT: ${err.message}`);
  } finally {
    $("ppt-go").disabled = false;
  }
}

// Export PDF landscape yang langsung diunduh (cover, ringkasan, satu halaman per SPBU). Foto diunduh dulu, jadi agak lama.
async function exportPdf() {
  const all = $("pdf-all").checked;
  const picks = all ? state.points : state.points.filter((_, i) => state.pdfPick.has(i));
  if (!picks.length) return setPdfMsg("Pilih minimal satu SPBU, atau centang ALL.");
  if (!window.jspdf) return setPdfMsg("Pustaka PDF belum termuat. Muat ulang halaman, lalu coba lagi.");
  $("pdf-go").disabled = true;
  setPdfMsg("Membuat PDF, mohon tunggu…");
  try {
    const doc = await buildKm306Pdf(picks, { jsPDF: window.jspdf.jsPDF });
    doc.save(`${pdfName()}.pdf`);
    setPdfMsg("");
  } catch (err) {
    setPdfMsg(`Gagal membuat PDF: ${err.message}`);
  } finally {
    $("pdf-go").disabled = false;
  }
}

$("pdf-open").addEventListener("click", openPdf);
$("ppt-open").addEventListener("click", openPdf);
$("pdf-close").addEventListener("click", closePdf);
$("pdfmodal").addEventListener("click", (e) => { if (e.target === $("pdfmodal")) closePdf(); });
$("pdf-all").addEventListener("change", renderPdfList);
$("pdf-status").addEventListener("change", renderPdfList);
$("pdf-go").addEventListener("click", exportPdf);
$("ppt-go").addEventListener("click", exportPpt);
$("pdf-pick-visible").addEventListener("click", () => {
  pdfVisible().forEach(({ i }) => state.pdfPick.add(i));
  renderPdfList();
});
$("pdf-pick-clear").addEventListener("click", () => {
  state.pdfPick.clear();
  $("pdf-all").checked = false;
  renderPdfList();
});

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
  $("lb-cap").textContent = state.labels[state.lb];
  $("lb-prev").hidden = n < 2;
  $("lb-next").hidden = n < 2;
}

function closeLb() {
  $("lb").hidden = true;
  $("lb-img").removeAttribute("src");
}

// ---------- Galeri foto ----------
// Satu kartu = foto utama satu kategori di satu titik. Slider 2..10 = kebalikan jumlah kolom (kanan = kartu lebih besar).
// Filter kategori dan MOR disimpan sebagai daftar yang TIDAK dicentang, supaya MOR baru otomatis tampil.
let galItems = [];
const galOffCats = new Set();
const galOffMors = new Set();
const defaultGalCols = () => (innerWidth >= 900 ? 6 : innerWidth >= 600 ? 4 : 3);
// Ukuran galeri dalam petak: kolom x baris. Default 6 x 4 (HP 3 x 4). Disimpan di perangkat ini.
// Filter galeri: tombol Semua dan Hapus pilihan, centang per nilai, dan dropdown menutup saat klik di luar.
function galSetAll(id, on) {
  const off = id === "gal-cats" ? galOffCats : galOffMors;
  const values = id === "gal-cats" ? CATEGORIES.map(([key]) => key) : [...$(id).querySelectorAll("input")].map((i) => i.value);
  off.clear();
  if (!on) values.forEach((v) => off.add(v));
  renderGaleriFilters();
  renderGaleri();
}
document.addEventListener("change", (e) => {
  const box = e.target.closest && e.target.closest("#gal-cats, #gal-mors");
  if (!box || e.target.tagName !== "INPUT") return;
  const off = box.id === "gal-cats" ? galOffCats : galOffMors;
  if (e.target.checked) off.delete(e.target.value); else off.add(e.target.value);
  updateGalDd();
  renderGaleri();
});
document.addEventListener("click", (e) => {
  const act = e.target.closest && e.target.closest(".gal-dd-actions button");
  if (act) { galSetAll(act.dataset.gal, act.dataset.act === "all"); return; }
  document.querySelectorAll(".gal-dd[open]").forEach((d) => { if (!d.contains(e.target)) d.open = false; });
});
// Galeri: bingkai selalu selebar kartu area. Kolom 1..6 dan baris 1..4 diatur pegangan (bilangan bulat, terpisah).
// Ukuran foto = lebar bingkai / kolom; tinggi kartu 4:3. Kolom lebih sedikit = foto lebih besar.
const GAL = { minCols: 1, maxCols: 6, minRows: 1, maxRows: 4, gap: 8, frame: 12 };
let gal = (() => { try { return JSON.parse(localStorage.getItem("galSize")) || {}; } catch { return {}; } })();
gal = { cols: gal.cols ?? defaultGalCols(), rows: gal.rows ?? 4, sb: gal.sb ?? 0 };
const clampTo = (v, lo, hi) => Math.min(hi, Math.max(lo, Math.round(v)));
const galParent = () => $("gal-frame").parentElement;
// Lebar satu kolom (kartu) dalam px untuk jumlah kolom tertentu, dihitung dari lebar bingkai.
const galColW = (cols) => {
  const inner = galParent().clientWidth - GAL.frame - gal.sb;
  return (inner - (cols - 1) * GAL.gap) / cols;
};
const galRowH = () => galColW(gal.cols) * 0.75 + GAL.gap;
function applyGal() {
  gal.cols = clampTo(gal.cols, GAL.minCols, GAL.maxCols);
  gal.rows = clampTo(gal.rows, GAL.minRows, GAL.maxRows);
  $("gal-grid").style.setProperty("--cols", gal.cols);
  $("gal-scroll").style.height = `${gal.rows * galRowH() - GAL.gap}px`;
  const sb = $("gal-scroll").offsetWidth - $("gal-scroll").clientWidth;
  if (sb !== gal.sb && sb >= 0) { gal.sb = sb; applyGal(); return; }
  $("gal-val").textContent = `${gal.cols} × ${gal.rows}`;
  $("gal-slider").value = String(gal.cols);
  document.querySelectorAll(".gal-edge").forEach((h) => {
    const wide = h.dataset.edge === "r" || h.dataset.edge === "l";
    h.setAttribute("aria-valuenow", String(wide ? gal.cols : gal.rows));
    h.setAttribute("aria-valuetext", wide ? `${gal.cols} kolom` : `${gal.rows} baris`);
  });
  $("gal-handle").setAttribute("aria-valuetext", `${gal.cols} kolom, ${gal.rows} baris`);
}
let galRaf = 0;
// Saat digeser, ukuran diperbarui sekali per frame; sisanya dianimasikan lewat transisi tinggi.
function scheduleGal() {
  if (galRaf) return;
  galRaf = requestAnimationFrame(() => { galRaf = 0; applyGal(); });
}
function saveGal() { try { localStorage.setItem("galSize", JSON.stringify(gal)); } catch {} }
new ResizeObserver(applyGal).observe(galParent());
// Mode atur ukuran: bingkai biru dan pegangan hanya tampil saat aktif.
function setGalEdit(on) {
  $("gal-frame").classList.toggle("is-editing", on);
  $("gal-slider").hidden = !on;
  $("gal-edit").textContent = on ? "Selesai" : "Atur ukuran";
  $("gal-edit").setAttribute("aria-pressed", String(on));
  if (!on) saveGal();
}
$("gal-edit").addEventListener("click", () => setGalEdit(!$("gal-frame").classList.contains("is-editing")));
// Slider jumlah kolom (1..6): sejalan dengan pegangan kanan/kiri, keduanya mengubah gal.cols.
$("gal-slider").addEventListener("input", (e) => { gal.cols = Number(e.target.value); applyGal(); saveGal(); });

function renderGaleriFilters() {
  const mors = [...new Set(state.points.map((p) => p.mor || ""))]
    .sort((a, b) => (a === "" ? 1 : b === "" ? -1 : a.localeCompare(b, "id")));
  const box = (id, items, off) => $(id).replaceChildren(
    el("div", { className: "gal-dd-actions" },
      el("button", { type: "button", "data-gal": id, "data-act": "all", textContent: "Semua" }),
      el("button", { type: "button", "data-gal": id, "data-act": "none", textContent: "Hapus pilihan" })),
    ...items.map(([value, label]) => el("label", {},
      el("input", { type: "checkbox", value, checked: !off.has(value) }), ` ${label}`)));
  box("gal-cats", CATEGORIES.map(([key, label]) => [key, label.split(" (")[0]]), galOffCats);
  box("gal-mors", mors.map((m) => [m, m || "Tanpa MOR"]), galOffMors);
  updateGalDd();
}
// Teks di tombol dropdown: "semua", "tidak ada", atau "3 dari 6".
function updateGalDd() {
  const text = (label, total, off) => {
    const on = total - off.size;
    return `${label}: ${on === total ? "semua" : on === 0 ? "tidak ada" : `${on} dari ${total}`}`;
  };
  $("gal-cats-dd").querySelector("summary").textContent = text("Kategori", CATEGORIES.length, galOffCats);
  $("gal-mors-dd").querySelector("summary").textContent = text("MOR", $("gal-mors").querySelectorAll("label").length, galOffMors);
}
function renderGaleri() {
  const cats = new Set(CATEGORIES.map(([key]) => key).filter((key) => !galOffCats.has(key)));
  const mors = new Set(state.points.map((p) => p.mor || "").filter((m) => !galOffMors.has(m)));
  galItems = galleryCards(state.sorted, cats, mors);
  $("gal-count").textContent = state.loaded ? `${galItems.length} foto utama. Klik foto untuk memperbesar.` : "Memuat galeri…";
  $("gal-empty").hidden = galItems.length > 0 || !state.loaded;
  $("gal-grid").replaceChildren(...galItems.map((g, i) => {
    const btn = el("button", { type: "button", className: "gal-card", role: "listitem", "aria-label": `${g.cap}. Perbesar` },
      photoImg(g.url, g.cap), el("span", { className: "gal-cap", textContent: g.cap }));
    btn.addEventListener("click", () => openLbList(galItems.map((x) => x.url), i, galItems.map((x) => x.cap)));
    return btn;
  }));
}
// Pegangan sudut: kanan = kolom, bawah = baris (keluar = bertambah). Pindah per kolom atau baris.
{
  const h = $("gal-handle");
  let d = null;
  h.addEventListener("pointerdown", (e) => {
    d = { x: e.clientX, y: e.clientY, cols: gal.cols, rows: gal.rows, cw: galColW(gal.cols) + GAL.gap, rh: galRowH() };
    h.setPointerCapture(e.pointerId);
    $("gal-frame").classList.add("is-drag");
    e.preventDefault();
  });
  h.addEventListener("pointermove", (e) => {
    if (!d) return;
    gal.cols = d.cols + Math.round((e.clientX - d.x) / d.cw);
    gal.rows = d.rows + Math.round((e.clientY - d.y) / d.rh);
    scheduleGal();
  });
  const end = () => { if (d) { d = null; $("gal-frame").classList.remove("is-drag"); applyGal(); saveGal(); } };
  h.addEventListener("pointerup", end);
  h.addEventListener("pointercancel", end);
  h.addEventListener("keydown", (e) => {
    if (e.key === "Escape" || e.key === "Enter") { e.preventDefault(); setGalEdit(false); return; }
    const step = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] }[e.key];
    if (!step) return;
    e.preventDefault();
    gal.cols += step[0];
    gal.rows += step[1];
    applyGal();
    saveGal();
  });
}
// Pegangan tepi: kanan dan kiri = kolom (keluar = bertambah), atas dan bawah = baris (keluar = bertambah).
document.querySelectorAll(".gal-edge").forEach((h) => {
  const edge = h.dataset.edge;
  let d = null;
  h.addEventListener("pointerdown", (e) => {
    d = { x: e.clientX, y: e.clientY, cols: gal.cols, rows: gal.rows, cw: galColW(gal.cols) + GAL.gap, rh: galRowH() };
    h.setPointerCapture(e.pointerId);
    $("gal-frame").classList.add("is-drag");
    e.preventDefault();
  });
  h.addEventListener("pointermove", (e) => {
    if (!d) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (edge === "r") gal.cols = d.cols + Math.round(dx / d.cw);
    if (edge === "l") gal.cols = d.cols - Math.round(dx / d.cw);
    if (edge === "b") gal.rows = d.rows + Math.round(dy / d.rh);
    if (edge === "t") gal.rows = d.rows - Math.round(dy / d.rh);
    scheduleGal();
  });
  const end = () => { if (d) { d = null; $("gal-frame").classList.remove("is-drag"); applyGal(); saveGal(); } };
  h.addEventListener("pointerup", end);
  h.addEventListener("pointercancel", end);
  h.addEventListener("keydown", (e) => {
    if (e.key === "Escape" || e.key === "Enter") { e.preventDefault(); setGalEdit(false); return; }
    const sign = {
      r: { ArrowRight: [1, 0], ArrowLeft: [-1, 0] }, l: { ArrowLeft: [1, 0], ArrowRight: [-1, 0] },
      b: { ArrowDown: [0, 1], ArrowUp: [0, -1] }, t: { ArrowUp: [0, 1], ArrowDown: [0, -1] },
    }[edge][e.key];
    if (!sign) return;
    e.preventDefault();
    gal.cols += sign[0];
    gal.rows += sign[1];
    applyGal();
    saveGal();
  });
});
applyGal();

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
    renderMorProgress();
    renderMap();
    renderRecap();
    renderGaleriFilters();
    renderGaleri();
    renderFinderOptions();

    // Tautan satu SPBU: langsung buka kartu titik itu saja.
    if (SPBU_REF && !state.point) {
      // Dibuka dari "Buka di tab baru": tombol panah kembali di kiri atas, X disembunyikan.
      $("close").hidden = true;
      $("panel-back").hidden = false;
      const p = findSpbu(state.points, SPBU_REF);
      if (p) openPanel(p);
      else showMissing();
    }

    const plotted = state.points.filter(hasCoords);
    if (!SPBU_REF && !state.fitted && plotted.length) {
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
$("search").addEventListener("input", (e) => { state.query = e.target.value; $("mor-find").value = e.target.value; state.recapPage = 1; renderRecap(); });
$("mor-find").addEventListener("input", (e) => { state.query = e.target.value; $("search").value = e.target.value; state.recapPage = 1; renderRecap(); });
$("tsize").addEventListener("change", (e) => { state.recapSize = Number(e.target.value); state.recapPage = 1; renderRecap(); });
// Filter kategori dipakai bersama Rekap dan Export. Semua kotak .kat-box dan .kat-status selalu disamakan.
function katUi() {
  document.querySelectorAll(".kat-box").forEach((box) => {
    box.querySelectorAll('input[name="kat"]').forEach((b) => { b.checked = state.kats.includes(b.value); });
    box.querySelector(".kat-all").checked = state.kats.length === CATEGORIES.length;
    box.querySelector(".kat-sum").textContent = state.kats.length === CATEGORIES.length ? "Semua kategori"
      : state.kats.length ? `${state.kats.length} kategori dipilih` : "Tidak ada kategori";
  });
  document.querySelectorAll(".kat-status").forEach((s) => { s.value = state.katStatus; });
}
function katRefresh() {
  katUi();
  state.recapPage = 1;
  renderRecap();
  renderPdfList();
}
// "Semua" mencentang semua. Tanpa centang sama sekali = tidak ada SPBU yang tampil.
document.addEventListener("change", (e) => {
  if (e.target.matches('.kat-box input[type="checkbox"]')) {
    const cbs = [...e.target.closest(".kat-box").querySelectorAll('input[name="kat"]')];
    if (e.target.classList.contains("kat-all")) cbs.forEach((b) => { b.checked = e.target.checked; });
    state.kats = cbs.filter((b) => b.checked).map((b) => b.value);
    katRefresh();
  } else if (e.target.matches(".kat-status")) {
    state.katStatus = e.target.value;
    katRefresh();
  }
});
document.addEventListener("click", (e) => {
  if (e.target.matches(".kat-reset")) { state.kats = []; state.katStatus = ""; katRefresh(); return; }
  // Dropdown kategori menutup saat klik di luar kotaknya.
  document.querySelectorAll(".kat-box").forEach((b) => { if (!b.contains(e.target)) b.open = false; });
});
$("tprev").addEventListener("click", () => { state.recapPage--; renderRecap(); });
$("tnext").addEventListener("click", () => { state.recapPage++; renderRecap(); });

$("close").addEventListener("click", closePanel);
$("catmodal-close").addEventListener("click", closeCatModal);
$("catmodal").addEventListener("click", (e) => { if (e.target === $("catmodal")) closeCatModal(); });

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

// Tombol + di pojok: pilih titik dulu, lalu popup Tambah dokumentasi untuk titik itu.
function renderPick() {
  const found = searchPoints(state.points, $("pick-search").value);
  $("pick-list").replaceChildren(...found.map((p) => {
    const b = el("button", { type: "button", className: "pick-item", textContent: pointLabel(p) });
    b.addEventListener("click", () => { closePick(); openUpload({ modular: p.modular, titik: p.titik }, { onChange: loadPoints }); });
    return b;
  }));
  $("pick-empty").hidden = found.length > 0;
}
function openPick() {
  $("pick").hidden = false;
  document.body.classList.add("modal-open");
  $("pick-search").value = "";
  renderPick();
  $("pick-search").focus();
}
function closePick() {
  $("pick").hidden = true;
  document.body.classList.remove("modal-open");
}
$("fab-add").addEventListener("click", openPick);
$("pick-close").addEventListener("click", closePick);
$("pick-search").addEventListener("input", renderPick);
$("pick").addEventListener("click", (e) => { if (e.target === $("pick")) closePick(); });

// Escape menutup lapisan paling atas: lightbox, login, pilih titik, popup tambah dokumentasi, lalu kartu.
document.addEventListener("keydown", (e) => {
  if (!$("lb").hidden) {
    if (e.key === "Escape") closeLb();
    if (e.key === "ArrowLeft") { state.lb--; showLb(); }
    if (e.key === "ArrowRight") { state.lb++; showLb(); }
  } else if (isLoginOpen()) {
    if (e.key === "Escape") closeLogin();
  } else if (!$("pick").hidden) {
    if (e.key === "Escape") closePick();
  } else if (isUploadOpen()) {
    if (e.key === "Escape") closeUpload();
  } else if (!$("catmodal").hidden) {
    if (e.key === "Escape") { closeCatModal(); closePdf(); }
  } else if (!$("panel").hidden && e.key === "Escape" && !SPBU_REF) {
    closePanel();
  }
});

loadPoints();
