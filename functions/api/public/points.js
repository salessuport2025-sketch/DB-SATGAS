import { callScript, handle, json } from '../../../shared/forward.js';
import { parseMapsLinkResolved } from '../../../shared/maps.js';

// Titik yang tidak punya koordinat dari link maps dibuang, karena tidak bisa ditampilkan di peta.
export const onRequestGet = ({ env }) => handle(async () => {
  const points = await callScript(env, 'publicPoints');
  const withCoords = await Promise.all(points.map(async (p) => {
    const c = await parseMapsLinkResolved(p.maps);
    return c ? { ...p, lat: c.lat, lng: c.lng } : null;
  }));
  return json(withCoords.filter(Boolean));
});
