// Fungsi murni (tanpa DOM) supaya bisa dites di Node.

export const CATEGORIES = [
  ["pra_ops", "Pra Ops (Terra, Commisioning)"],
  ["modular", "Modular"],
  ["tenda", "Tenda Kemasan"],
  ["istirahat", "Tempat Istirahat (Tenda/Kontainer/Kontrakan)"],
  ["branding", "Branding & Signed (Totem, Sign Jarak, Spanduk Roll Banner)"],
  ["equipment", "Equipment Pendukung"],
];

export const PAGE_SIZE = 12; // satu halaman foto = thumbnail kecil, 3 baris di kartu SPBU

// Hanya terima link http(s). Selain itu dianggap kosong (cegah javascript: dan data: aneh).
// base dipakai untuk path relatif (mock lokal); API asli memberi URL https penuh.
export function safeUrl(value, base) {
  if (typeof value !== "string") return null;
  try {
    const u = new URL(value.trim(), base);
    return u.protocol === "http:" || u.protocol === "https:" ? u.href : null;
  } catch {
    return null;
  }
}

// Jumlah dari sheet WS. Bukan angka (kosong) jadi null, supaya UI menampilkan "–".
function countOrNull(v) {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

function toCoord(v, min, max) {
  const n = typeof v === "string" ? Number(v.trim()) : v;
  return typeof n === "number" && Number.isFinite(n) && n >= min && n <= max ? n : null;
}

// Satu foto: { url, diterima }. Menerima objek { url, status } dari API, atau string (format lama, dianggap menunggu).
// Foto utama per kategori yang dipilih admin: {kategori: url | null}. Kategori tanpa pilihan bernilai null.
function mainPhotos(raw, base) {
  const out = {};
  for (const [key] of CATEGORIES) out[key] = safeUrl(typeof raw?.[key] === "string" ? raw[key] : null, base) || null;
  return out;
}

// Foto utama satu kategori: pilihan admin, lalu foto diterima pertama, lalu foto pertama yang tidak ditolak, lalu null.
export function mainPhoto(p, key) {
  const chosen = p.terpilih?.[key];
  if (chosen) return chosen;
  const photos = p.areas?.[key] || [];
  return (photos.find((f) => f.diterima) || photos.find((f) => !f.ditolak))?.url || null;
}

function photoItem(v, base) {
  const url = safeUrl(typeof v === "string" ? v : v?.url, base);
  if (!url) return null;
  const status = typeof v === "object" && v !== null ? v.status : null;
  return { url, diterima: status === "diterima", ...(status === "ditolak" ? { ditolak: true } : {}) };
}

// Ubah respons /api/public/points jadi bentuk yang aman dipakai UI.
// Titik tanpa koordinat valid tetap ada dengan lat/lng null; URL yang tidak aman dibuang.
export function normalizePoints(raw, base) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const p of raw) {
    if (!p || typeof p !== "object") continue;
    const lat = toCoord(p.lat, -90, 90);
    const lng = toCoord(p.lng, -180, 180);
    const areas = {};
    for (const [key] of CATEGORIES) {
      const list = Array.isArray(p.areas?.[key]) ? p.areas[key] : [];
      areas[key] = list.map((v) => photoItem(v, base)).filter(Boolean);
    }
    out.push({
      modular: String(p.modular ?? ""),
      titik: String(p.titik ?? ""),
      maps: safeUrl(p.maps, base),
      mor: String(p.mor ?? ""),
      kategori: String(p.kategori ?? ""),
      jumlahModular: countOrNull(p.jumlah_modular),
      jumlahTenda: countOrNull(p.jumlah_tenda),
      lat,
      lng,
      snapshot: safeUrl(p.snapshot_url, base),
      areas,
      terpilih: mainPhotos(p.terpilih, base),
    });
  }
  return out;
}

// Ambil satu halaman dari daftar. Halaman di luar batas dijepit ke rentang yang ada.
export function pageOf(items, page, size = PAGE_SIZE) {
  const pages = Math.max(1, Math.ceil(items.length / size));
  const current = Math.min(Math.max(1, page), pages);
  const start = (current - 1) * size;
  return { items: items.slice(start, start + size), page: current, pages };
}

// Otomatis selesai dari WS: Modular dengan Jumlah Modular 0 dianggap selesai, dan Tenda Kemasan dengan Jumlah Tenda 0 juga.
export function autoDone(p, key) {
  if (key === "modular") return p.jumlahModular === 0;
  if (key === "tenda") return p.jumlahTenda === 0;
  return false;
}

// Kategori terisi = ada foto, atau selesai otomatis dari WS.
export function isFilled(p, key) {
  return (p.areas?.[key]?.length ?? 0) > 0 || autoDone(p, key);
}

// Kelengkapan titik = berapa kategori sudah terisi (foto atau otomatis selesai).
// level: none (0 kategori), full (semua kategori), partial (sebagian).
export function completeness(p, kats = CATEGORIES.map(([key]) => key)) {
  const total = kats.length;
  const filled = kats.filter((key) => isFilled(p, key)).length;
  const level = filled === 0 ? "none" : filled === total ? "full" : "partial";
  return { filled, total, level };
}

// Daftar MOR unik (urut), untuk pilihan filter.
export function morNames(points) {
  return [...new Set(points.map((p) => (p.mor || "").trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, "id"));
}

// Titik masuk filter MOR? Kosong berarti semua MOR.
export function inMor(p, mor) {
  return !mor || (p.mor || "").trim() === mor;
}

// Filter rekap. Tanpa kategori terpilih tidak ada yang lolos. status "sudah" = ada foto di minimal satu kategori terpilih, "belum" = tidak ada sama sekali, "" = semua.
export function inKategori(p, kats, status = "") {
  if (!kats.length) return false;
  const filled = kats.filter((k) => isFilled(p, k)).length;
  if (status === "sudah") return filled > 0;
  if (status === "belum") return filled === 0;
  return true;
}

// Progress per kategori untuk himpunan titik (mis. satu MOR atau semua).
export function progressByCategory(points) {
  return CATEGORIES.map(([key, label]) => {
    const filled = points.filter((p) => isFilled(p, key)).length;
    const photos = points.reduce((n, p) => n + (p.areas?.[key]?.length ?? 0), 0);
    const target = points.length;
    return { key, label, filled, target, photos, pct: target ? Math.round((filled / target) * 100) : 0 };
  });
}

// Progress per MOR. Target = jumlah titik x 6 kategori. Progress = kategori yang sudah ada fotonya.
// photos = jumlah semua foto (satu kategori boleh berisi lebih dari satu foto).
export function progressByMor(points) {
  const groups = new Map();
  for (const p of points) {
    const mor = (p.mor || "").trim() || "Tanpa MOR";
    let g = groups.get(mor);
    if (!g) {
      g = { mor, titik: 0, filled: 0, photos: 0, perCat: Object.fromEntries(CATEGORIES.map(([k]) => [k, 0])) };
      groups.set(mor, g);
    }
    g.titik += 1;
    for (const [k] of CATEGORIES) {
      const n = p.areas?.[k]?.length ?? 0;
      if (isFilled(p, k)) {
        g.filled += 1;
        g.perCat[k] += 1;
      }
      g.photos += n;
    }
  }
  return [...groups.values()]
    .map((g) => {
      const target = g.titik * CATEGORIES.length;
      return { ...g, target, pct: target ? Math.round((g.filled / target) * 100) : 0 };
    })
    .sort((a, b) => a.mor.localeCompare(b.mor, "id"));
}

// Titik punya foto di kategori ini? Kategori kosong berarti semua titik lolos.
export function hasPhotosIn(p, cat) {
  return !cat || (p.areas?.[cat]?.length ?? 0) > 0;
}

// Urutkan per Lokasi Modular, lalu Titik. Angka dibandingkan sebagai angka ("KM 9" sebelum "KM 10").
// Mengembalikan salinan; array asli tidak berubah.
const collator = new Intl.Collator("id", { numeric: true, sensitivity: "base" });
export function sortPoints(points) {
  return points.slice().sort((a, b) => collator.compare(a.modular, b.modular) || collator.compare(a.titik, b.titik));
}

// Cari semua kata di Lokasi Modular dan Titik, tanpa huruf besar/kecil. Kosong berarti semua titik.
export function searchPoints(points, query) {
  const words = String(query ?? "").trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return points;
  return points.filter((p) => {
    const hay = `${p.modular} ${p.titik}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}

// Tautan satu SPBU: halaman penuh yang hanya berisi titik itu. Dibuka dari tombol "Buka di tab baru".
export function spbuUrl(p) {
  return `/?${new URLSearchParams({ spbu: p.titik || "", modular: p.modular || "" }).toString()}`;
}

// Baca tautan satu SPBU dari alamat halaman. Null kalau bukan tautan satu SPBU.
export function spbuFromSearch(search) {
  const params = new URLSearchParams(search);
  const titik = (params.get("spbu") || "").trim();
  if (!titik) return null;
  return { titik, modular: (params.get("modular") || "").trim() };
}

// Cari titik dari tautan satu SPBU. Titik dan Lokasi Modular dicocokkan tanpa huruf besar/kecil; modular boleh kosong.
export function findSpbu(points, ref) {
  if (!ref) return null;
  const titik = ref.titik.toLowerCase();
  const modular = ref.modular.toLowerCase();
  return points.find((p) => (p.titik || "").toLowerCase() === titik
    && (!modular || (p.modular || "").toLowerCase() === modular)) ?? null;
}

// Label satu titik untuk kotak pencarian: "Titik · Lokasi Modular".
export function pointLabel(p) {
  return `${p.titik || "(tanpa nama)"} · ${p.modular || "-"}`;
}

// Cari satu titik dari teks yang diketik. Label persis, lalu titik persis, lalu titik yang diawali teks, lalu semua kata cocok.
// Mengembalikan null kalau tidak ada yang cocok.
export function findPoint(points, query) {
  const q = String(query ?? "").trim().toLowerCase();
  if (!q) return null;
  const exact = points.find((p) => pointLabel(p).toLowerCase() === q);
  if (exact) return exact;
  const byTitik = points.find((p) => (p.titik || "").toLowerCase() === q);
  if (byTitik) return byTitik;
  const hits = searchPoints(points, q);
  return hits.find((p) => (p.titik || "").toLowerCase().startsWith(q)) ?? hits[0] ?? null;
}

// Thumbnail Drive bisa kosong untuk file yang baru diunggah. Cadangannya: file asli lewat uc?export=view.
// Bukan thumbnail Drive, kembali string kosong.
export function driveFullUrl(url) {
  const m = /drive\.google\.com\/thumbnail\?id=([\w-]+)/.exec(String(url || ""));
  return m ? `https://drive.google.com/uc?export=view&id=${m[1]}` : "";
}

// Peta boleh diambil fokus kecuali pengguna sedang mengetik, supaya kursor di kolom isian tidak direbut.
export function canTakeMapFocus(el) {
  return !(/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable);
}

// Tombol peta: +/= dan keypad NumpadAdd untuk zoom masuk; -/_ dan NumpadSubtract untuk zoom keluar; panah untuk geser.
export function mapKeyAction(key, code) {
  if (["+", "=", "Add"].includes(key) || code === "NumpadAdd") return { zoom: 1 };
  if (["-", "_", "Subtract"].includes(key) || code === "NumpadSubtract") return { zoom: -1 };
  const pan = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[key];
  return pan ? { pan } : null;
}

// Kartu galeri publik: foto utama tiap kategori (yang dicentang) di tiap titik (MOR yang dicentang). Urutan titik dipertahankan.
export function galleryCards(points, cats, mors) {
  const out = [];
  for (const p of points) {
    if (!mors.has(p.mor || "")) continue;
    for (const [key, label] of CATEGORIES) {
      if (!cats.has(key)) continue;
      const url = mainPhoto(p, key);
      if (url) out.push({ url, cap: `${label.split(" (")[0]} - ${p.titik || "(tanpa nama)"}` });
    }
  }
  return out;
}
