// Label kategori (sama dengan CATEGORY_LABELS di apps-script/Code.gs) dan kuncinya di sheet.
export const KATEGORI_KEY = {
  'Pra Ops (Terra, Commisioning)': 'pra_ops',
  'Modular': 'modular',
  'Tenda Kemasan': 'tenda',
  'Tempat Istirahat (Tenda/Kontainer/Kontrakan)': 'istirahat',
  'Branding & Signed (Totem, Sign Jarak, Spanduk Roll Banner)': 'branding',
  'Equipment Pendukung': 'equipment',
};

// Satu SPBU hanya boleh punya satu foto Diterima per kategori. Mengembalikan baris yang sudah Diterima,
// atau null kalau tidak ada. list: hasil adminSubmissions (kategori berupa kunci, mis. pra_ops).
export function diterimaSudahAda(list, id, kategoriLabel) {
  const key = KATEGORI_KEY[kategoriLabel] || kategoriLabel;
  const me = list.find((x) => x.id === id && x.kategori === key);
  if (!me) return null;
  return list.find((x) => x.id !== id && x.modular === me.modular && x.titik === me.titik
    && x.kategori === key && x.status === 'diterima') || null;
}
