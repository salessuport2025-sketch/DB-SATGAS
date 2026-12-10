// Proxy foto Drive untuk export PDF/PPT. Browser tidak bisa membaca Drive langsung (CORS), jadi server yang mengambilnya.
// Hanya thumbnail dan file Drive yang diizinkan, supaya endpoint ini tidak jadi proxy umum.
export function driveTarget(raw) {
  let u;
  try { u = new URL(raw); } catch { return null; }
  if (u.protocol !== 'https:' || u.hostname !== 'drive.google.com') return null;
  if (u.pathname !== '/thumbnail' && u.pathname !== '/uc') return null;
  const id = u.searchParams.get('id');
  return id && /^[\w-]{10,}$/.test(id) ? u.href : null;
}

export async function onRequestGet({ request }) {
  const target = driveTarget(new URL(request.url).searchParams.get('url') || '');
  if (!target) return new Response('Bad request', { status: 400 });
  const res = await fetch(target, { redirect: 'follow' });
  const type = res.headers.get('content-type') || '';
  if (!res.ok || !type.startsWith('image/')) return new Response('Not found', { status: 404 });
  return new Response(res.body, { headers: { 'content-type': type, 'cache-control': 'public, max-age=86400' } });
}
