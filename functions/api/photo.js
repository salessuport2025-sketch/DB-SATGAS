// Foto dari Drive diambil lewat server (same-origin), supaya export PPT di browser tidak kena batas CORS.
// Hanya host Drive dan hanya respons gambar yang diteruskan. Batas ukuran 10 MB.
const HOSTS = new Set(['drive.google.com', 'lh3.googleusercontent.com']);
const MAX_BYTES = 10 * 1024 * 1024;

export async function onRequestGet({ request }) {
  let target;
  try {
    target = new URL(new URL(request.url).searchParams.get('u') || '');
  } catch {
    return new Response('URL tidak valid', { status: 400 });
  }
  if (target.protocol !== 'https:' || !HOSTS.has(target.hostname)) return new Response('Host tidak diizinkan', { status: 400 });

  let res;
  try {
    res = await fetch(target, { redirect: 'follow' });
  } catch {
    return new Response('Gagal mengambil foto', { status: 502 });
  }
  const type = res.headers.get('content-type') || '';
  if (!res.ok || !type.startsWith('image/')) return new Response('Bukan gambar', { status: 502 });
  const body = await res.arrayBuffer();
  if (body.byteLength > MAX_BYTES) return new Response('Foto terlalu besar', { status: 413 });
  return new Response(body, { headers: { 'Content-Type': type, 'Cache-Control': 'public, max-age=86400' } });
}
