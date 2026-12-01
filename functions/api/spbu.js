import { callScript, handle, json, needText, readBody } from '../../shared/forward.js';

export const onRequestPost = ({ request, env }) => handle(async () => {
  const b = await readBody(request);
  const modular = needText(b.modular, 'modular');
  const titik = needText(b.titik, 'titik');
  return json(await callScript(env, 'addSpbu', { modular, titik }));
});
