// Link pendek (maps.app.goo.gl) dibuka dulu di server supaya alamat panjangnya ketahuan.
// shortcut: tanpa cache, satu fetch per link pendek saat /api/public/points dipanggil; tambah cache (KV/Cache API) kalau titik > 100.
export async function parseMapsLinkResolved(input) {
  if (typeof input !== 'string') return null;
  const direct = parseMapsLink(input);
  if (direct || !/^https?:\/\/maps\.app\.goo\.gl\//i.test(input.trim())) return direct;
  try {
    const res = await fetch(input.trim(), { redirect: 'follow' });
    const fromUrl = parseMapsLink(res.url);
    if (fromUrl) return fromUrl;
    // Kalau alamat akhir tidak memuat koordinat, cari link tempat di isi halaman.
    const html = await res.text();
    const m = html.match(/https:\/\/www\.google\.com\/maps\/place\/[^"'\s<>\\]+/);
    return m ? parseMapsLink(m[0]) : null;
  } catch {
    return null;
  }
}

// Ambil koordinat (lat, lng) dari link Google Maps. Hasil: { lat, lng } atau null.
// Link pendek (maps.app.goo.gl) tidak dibuka di sini; pakai parseMapsLinkResolved.
export function parseMapsLink(input) {
  if (typeof input !== 'string' || !input.trim()) return null;
  let s = input.trim();
  try { s = decodeURIComponent(s); } catch { /* pakai teks asli */ }

  const patterns = [
    /!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/, // pin tempat di link panjang
    /@(-?\d+\.\d+),\s*(-?\d+\.\d+)/,              // tampilan peta: @lat,lng,zoom
    /[?&](?:q|ll|query|center)=(-?\d+\.\d+)\s*,\s*(-?\d+\.\d+)/, // ?q=lat,lng
    /^\s*(-?\d+\.\d+)\s*,\s*(-?\d+\.\d+)\s*$/,    // teks biasa "lat, lng"
  ];

  for (const re of patterns) {
    const m = s.match(re);
    if (!m) continue;
    const lat = Number(m[1]);
    const lng = Number(m[2]);
    if (Math.abs(lat) <= 90 && Math.abs(lng) <= 180) return { lat, lng };
  }
  return null;
}
