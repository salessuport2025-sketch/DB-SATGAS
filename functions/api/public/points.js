import { callScript, handle, json } from '../../../shared/forward.js';

// Koordinat (lat, lng) sudah dihitung di Apps Script. Titik tanpa koordinat tetap dikirim dengan null.
export const onRequestGet = ({ env }) => handle(async () => json(await callScript(env, 'publicPoints')));
