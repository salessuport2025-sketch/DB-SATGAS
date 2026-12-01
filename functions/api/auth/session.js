import { handle, HttpError, json } from '../../../shared/forward.js';
import { cookieToken, ppSession, staffRole } from '../../../shared/auth.js';

export const onRequestGet = ({ request }) => handle(async () => {
  const token = cookieToken(request);
  if (!token) throw new HttpError(401, 'Login diperlukan');
  const user = await ppSession(token);
  const role = staffRole(user);
  if (!role) throw new HttpError(401, 'Sesi habis. Login ulang.');
  return json({ success: true, name: user.name, role });
});
