import { callScript, handle, json } from '../../../shared/forward.js';

// Koordinat (lat, lng) sudah dihitung di Apps Script. Titik tanpa koordinat tetap dikirim dengan null.
// shortcut: override manual untuk satu link pendek (Japek II), hapus bila koordinat sudah masuk tab coords.
const MANUAL_COORDS = { 'https://maps.app.goo.gl/wzgq8ocmkzEmoQ8E8': { lat: -6.4615314, lng: 107.3885963 } };

export const onRequestGet = ({ env }) => handle(async () => {
  const rows = await callScript(env, 'publicPoints');
  return json(rows.map((r) => {
    const key = Object.keys(MANUAL_COORDS).find((k) => String(r.maps || '').includes(k));
    return key && r.lat == null ? { ...r, ...MANUAL_COORDS[key] } : r;
  }));
});
