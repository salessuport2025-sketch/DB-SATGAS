# DB-SATGAS: backend (Apps Script + Pages Functions)

Kode backend ada di root repo: `functions/`, `shared/`, `apps-script/`, `tests/`. Folder `backend/` sudah tidak dipakai.

```
backend/
├─ apps-script/Code.gs            Apps Script: baca lokasi, simpan foto ke Drive, tulis Sheet response
├─ functions/api/                 Cloudflare Pages Functions (diteruskan ke Apps Script)
│  ├─ locations.js                GET  /api/locations
│  ├─ spbu.js                     POST /api/spbu
│  ├─ submit.js                   POST /api/submit
│  ├─ mine.js                     GET  /api/mine?uploader=ID&date=YYYY-MM-DD
│  ├─ public/points.js            GET  /api/public/points
│  └─ admin/
│     ├─ submissions.js           GET  /api/admin/submissions?modular=&kategori=
│     └─ accept.js                POST /api/admin/accept
├─ shared/forward.js              Helper: validasi, panggil Apps Script, respons JSON
├─ shared/maps.js                 Parser koordinat dari link Google Maps
└─ tests/maps.test.mjs            Test parser link maps
```

## 1. Deploy Apps Script (akun Sales Support)

1. Buka https://script.google.com saat login sebagai akun Sales Support. Buat project baru "DB-SATGAS API".
2. Hapus isi `Code.gs` bawaan, lalu paste isi `apps-script/Code.gs`.
3. Project Settings > Script Properties, tambahkan:
   - `RESPONSE_SHEET_ID` = ID Google Sheet "response" (bagian antara `/d/` dan `/edit` di URL Sheet).
   - `ADMIN_PASSWORD` = password admin. Nilainya harus sama dengan env `ADMIN_PASSWORD` di Pages.
4. Jalankan fungsi apa saja sekali dari editor (misalnya `doPost` tidak perlu, pilih `readLocations_`) lalu klik Review permissions dan izinkan akses Drive dan Sheets.
5. Deploy > New deployment > type Web app. Execute as: **Me**. Who has access: **Anyone**. Salin URL `/exec`-nya.

Setiap ubah `Code.gs`, buat versi deployment baru (Deploy > Manage deployments > Edit > New version). Kalau tidak, URL lama tetap menjalankan kode lama.

## 2. Env di Cloudflare Pages

| Nama | Isi |
|---|---|
| `APPS_SCRIPT_URL` | URL Web app dari langkah 5 |
| `ADMIN_PASSWORD` | Sama dengan Script Property `ADMIN_PASSWORD` |
| `SHEET_WS_ID` | `1k2wXzVDoWC-z053JyOxjRpNwxoMC4yAu_2r7slTs_nE`. Saat ini tidak dipakai, karena Apps Script memakai ID tetap di `Code.gs` (lihat bagian Keamanan) |

## 3. Drive

- Folder utama: https://drive.google.com/drive/folders/1e0A4Vmaw4RTur7cikjjo55_VqjG-_fw-
- Subfolder per kategori (`pra_ops`, `modular`, `tenda`, `istirahat`, `branding`, `equipment`) dibuat otomatis saat foto pertama masuk.
- **Wajib:** folder utama dibagikan "Anyone with the link: Viewer". Tanpa ini, thumbnail dan foto di halaman publik tidak tampil.

## 4. Struktur Sheet

**WS (read-only, jangan ditulis):** data mulai baris 8. Kolom I = modular, J = maps, K = titik.

**Sheet response, tab `response`** (header dibuat otomatis kalau tab kosong):

| Kolom | Isi |
|---|---|
| A | id submisi (UUID) |
| B | timestamp (Asia/Jakarta, `yyyy-MM-dd HH:mm:ss`) |
| C | modular |
| D | titik |
| E | uploader |
| F-K | link foto: pra_ops, modular, tenda, istirahat, branding, equipment |
| L-Q | status foto, urutan kategori sama. Kosong, atau `diterima` setelah di-accept admin |

**Sheet response, tab `extra`** (dibuat otomatis): A = modular, B = titik. Dipakai untuk SPBU yang ditambah lewat `POST /api/spbu`. Baris pertama adalah header.

## 5. Kontrak API (ringkas)

- `GET /api/locations` -> `[{modular, titik, maps}]`
- `POST /api/spbu` `{modular, titik}` -> `{ok, duplicate}`
- `POST /api/submit` `{modular, titik, uploader, photos:{kategori: base64JPEG}}` -> `{id}`. Foto boleh sebagian.
- `GET /api/mine?uploader=ID&date=YYYY-MM-DD` -> `[{id, created_at, modular, titik, photos:{kategori: thumbnailUrl}}]` (`created_at` = ISO 8601, +07:00)
- `GET /api/public/points` -> `[{modular, titik, maps, lat, lng, snapshot_url, areas:{kategori:[url]}}]`
  - Koordinat diambil dari link maps. Titik tanpa koordinat dibuang.
  - `areas[kategori]` memakai foto berstatus `diterima`. Kalau belum ada, dipakai foto terbaru kategori itu.
  - `snapshot_url` = foto pertama dari `areas` menurut urutan kategori di atas. Ini asumsi saya, karena kontrak tidak menjelaskan.
- `GET /api/admin/submissions?modular=&kategori=` dan `POST /api/admin/accept` `{id, kategori, status}`. Keduanya butuh header `X-Admin-Password`. `status` = `"diterima"` atau `""`.

## 6. Tes

```bash
npm test   # node --test tests/*.test.mjs admin/tests/*.test.mjs
```

## 7. Keamanan dan risiko

- URL Apps Script bersifat publik (Anyone). Siapa pun yang tahu URL-nya bisa memanggil `submit`, `addSpbu`, dan `publicPoints` langsung, tanpa lewat Pages. Aksi admin tetap dicek dengan `ADMIN_PASSWORD` di Apps Script.
- Apps Script memakai ID Sheet WS yang tetap. Ia tidak menerima ID dari request, supaya orang luar tidak bisa membaca Sheet lain milik akun Sales Support.
- Foto ditulis ke Drive dulu, baru barisnya ke Sheet. Kalau gagal di tengah (misalnya foto kedua gagal), file foto pertama tetap ada di Drive tanpa baris Sheet. Perlu dibersihkan manual.
- Perbandingan password admin belum memakai constant-time compare. Untuk skala ini risikonya kecil.
- Link `maps.app.goo.gl` (link pendek) tidak bisa dibaca koordinatnya. Titik dengan link jenis ini tidak tampil di peta sampai link panjangnya dipakai.
