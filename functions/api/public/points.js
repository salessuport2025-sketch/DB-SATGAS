import { callScript, handle, json } from '../../../shared/forward.js';
import { parseMapsLinkResolved } from '../../../shared/maps.js';

// Titik tanpa koordinat dari link maps tetap dikirim, dengan lat dan lng null. Jangan dibuang.
export const onRequestGet = ({ env }) => handle(async () => {
  const points = await callScript(env, 'publicPoints');
  return json(await Promise.all(points.map(async (p) => {
    const c = await parseMapsLinkResolved(p.maps);
    return { ...p, lat: c ? c.lat : null, lng: c ? c.lng : null };
  })));
});
