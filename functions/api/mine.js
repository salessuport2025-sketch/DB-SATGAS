import { callScript, handle, HttpError, json, needText } from '../../shared/forward.js';

export const onRequestGet = ({ request, env }) => handle(async () => {
  const q = new URL(request.url).searchParams;
  const uploader = needText(q.get('uploader'), 'uploader', 100);
  const date = needText(q.get('date'), 'date', 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new HttpError(400, 'date harus YYYY-MM-DD');
  return json(await callScript(env, 'mine', { uploader, date }));
});
