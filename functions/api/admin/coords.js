import { callScript, handle, HttpError, json, readBody } from '../../../shared/forward.js';
import { requireStaff } from '../../../shared/auth.js';

const MAX_ITEMS = 200;

// Jalur cadangan koordinat: isi lat/lng titik dari luar (misalnya diambil manual di Chrome).
// Body: { "items": [{ "titik": "KM 41 A", "modular": "Sumut 1", "lat": 3.6, "lng": 98.6 }] }
// atau lewat link langsung: { "items": [{ "maps": "https://maps.app.goo.gl/...", "lat": 3.6, "lng": 98.6 }] }. Maksimal 200 item.
// Koordinat masuk ke tab coords di Sheet response, bukan ke WS.
export const onRequestPost = ({ request, env }) => handle(async () => {
  const { token, adminSecret } = await requireStaff(request, env);
  const b = await readBody(request);
  if (!b || !Array.isArray(b.items)) throw new HttpError(400, 'items harus berupa daftar');
  if (b.items.length < 1 || b.items.length > MAX_ITEMS) throw new HttpError(400, `items berisi 1 sampai ${MAX_ITEMS} titik`);
  const text = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
  const items = b.items.map((raw) => {
    const x = raw && typeof raw === 'object' ? raw : {};
    return { titik: text(x.titik, 200), modular: text(x.modular, 200), maps: text(x.maps, 500), lat: x.lat, lng: x.lng };
  });
  return json(await callScript(env, 'saveCoords', { token, adminSecret, items }));
});
