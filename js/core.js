// Fungsi murni (tanpa DOM) supaya bisa dites di Node.

export const CATEGORIES = [
  ["pra_ops", "Pra Ops"],
  ["modular", "Modular"],
  ["tenda", "Tenda Kemasan"],
  ["istirahat", "Tempat Istirahat"],
  ["branding", "Branding & Signed"],
  ["equipment", "Equipment Pendukung"],
];

export const PAGE_SIZE = 6; // satu halaman = grid 3 x 2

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

function toCoord(v, min, max) {
  const n = typeof v === "string" ? Number(v.trim()) : v;
  return typeof n === "number" && Number.isFinite(n) && n >= min && n <= max ? n : null;
}

// Ubah respons /api/public/points jadi bentuk yang aman dipakai UI.
// Titik tanpa koordinat valid dibuang; URL yang tidak aman dibuang.
export function normalizePoints(raw, base) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const p of raw) {
    if (!p || typeof p !== "object") continue;
    const lat = toCoord(p.lat, -90, 90);
    const lng = toCoord(p.lng, -180, 180);
    if (lat === null || lng === null) continue;
    const areas = {};
    for (const [key] of CATEGORIES) {
      const list = Array.isArray(p.areas?.[key]) ? p.areas[key] : [];
      areas[key] = list.map((u) => safeUrl(u, base)).filter(Boolean);
    }
    out.push({
      modular: String(p.modular ?? ""),
      titik: String(p.titik ?? ""),
      maps: safeUrl(p.maps, base),
      lat,
      lng,
      snapshot: safeUrl(p.snapshot_url, base),
      areas,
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
