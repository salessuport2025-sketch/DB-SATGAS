import { callScript, handle, HttpError, json, needText, readBody } from '../../../shared/forward.js';
import { requireStaff } from '../../../shared/auth.js';

const MAX_ITEMS = 200;

// Simpan foto utama per SPBU. Body: { "items": [{ "modular", "titik", "kategori", "id", "link" }] }.
// link kosong = kosongkan pilihan kategori itu. Maksimal satu foto utama per kategori per SPBU.
export const onRequestPost = ({ request, env }) => handle(async () => {
  const { token, adminSecret } = await requireStaff(request, env);
  const b = await readBody(request);
  if (!b || !Array.isArray(b.items)) throw new HttpError(400, 'items harus berupa daftar');
  if (b.items.length < 1 || b.items.length > MAX_ITEMS) throw new HttpError(400, `items berisi 1 sampai ${MAX_ITEMS} pilihan`);
  const items = b.items.map((raw) => {
    const x = raw && typeof raw === 'object' ? raw : {};
    return {
      modular: needText(x.modular, 'modular', 200),
      titik: needText(x.titik, 'titik', 200),
      kategori: needText(x.kategori, 'kategori', 100),
      id: needText(x.id, 'id', 64),
      link: typeof x.link === 'string' ? x.link.trim().slice(0, 500) : '',
    };
  });
  return json(await callScript(env, 'adminSelect', { token, adminSecret, items }));
});
