# API Perpustakaan Komik + Swagger

Project Express.js, PostgreSQL, dan Sequelize untuk sistem perpustakaan komik (database `perpustakaan`, tabel utama `komik`) dengan relasi User, Penulis, Genre, Komik, Peminjaman, Ulasan, autentikasi JWT (access & refresh token), RBAC, dan upload cover Multer.

## Menjalankan di lokal

1. Clone repository dan buka folder project di VS Code.
2. Jalankan `npm ci` (atau `npm install`).
3. Salin `.env.example` menjadi `.env`, lalu isi konfigurasi PostgreSQL (`DB_DATABASE=perpustakaan`) dan secret JWT sendiri. Pastikan database `perpustakaan` sudah dibuat di PostgreSQL.
4. (Opsional) Jalankan `npm run seed` untuk mengisi data awal (admin, member, penulis, genre, komik, peminjaman, ulasan).
5. Jalankan `npm start` (atau `npm run dev` untuk mode nodemon).
6. Buka http://localhost:3000/api-docs. JSON OpenAPI tersedia di http://localhost:3000/openapi.json.

## Pengujian melalui Swagger UI

1. Buka `POST /auth/register`, klik **Try it out**, isi `nama`, `email`, `password`, dan `role: "admin"` (admin pertama dapat didaftarkan pada database kosong; pendaftaran admin selanjutnya menggunakan `admin_code`), kemudian **Execute**.
2. Buka `POST /auth/login`, isi email dan password yang sama, lalu salin nilai `access_token` dari response.
3. Klik **Authorize**, masukkan `access_token` saja (tanpa awalan `Bearer `), klik **Authorize**, lalu **Close**.
4. Tambahkan penulis melalui `POST /penulis` dan genre melalui `POST /genre`, lalu catat ID hasilnya.
5. Tambahkan komik melalui `POST /komik`. Isi `penulis_id` dengan ID penulis yang sudah terdaftar dan `genre_ids` dengan ID genre yang sudah ada. Contoh:

```json
{
  "judul": "One Piece Vol. 1: Romance Dawn",
  "sinopsis": "Perjalanan Monkey D. Luffy menjadi Raja Bajak Laut.",
  "tahun_terbit": 1997,
  "isbn": "978-4-08-872509-3",
  "stok": 5,
  "penulis_id": 1,
  "genre_ids": [1, 2]
}
```

Ganti ID sesuai data database. Uji upload cover melalui `PATCH /komik/{id}/cover` (field `cover`), transaksi peminjaman melalui `POST /peminjaman` dan `PUT /peminjaman/{id}`, ulasan melalui `POST /ulasan`, pencarian/filter (`search`, `genre_id`, `penulis_id`, `status`, `rating`), rotasi token melalui `POST /auth/refresh`, logout melalui `POST /auth/logout`, serta manajemen pengguna `/users` sesuai kebutuhan. Untuk menghapus penulis atau genre yang masih dipakai komik, lepaskan relasinya terlebih dahulu.

## Deployment Vercel

Hubungkan repository GitHub ke project Vercel, lalu deploy. Pastikan environment variable `NODE_ENV=production`, `POSTGRES_URL` (Supabase), `JWT_SECRET`, `JWT_EXPIRES`, `JWT_REFRESH_SECRET`, `JWT_REFRESH_EXPIRES`, dan `ADMIN_REGISTER_CODE` sudah dikonfigurasi. Express app diekspor melalui `module.exports = app` dan dirutekan oleh `vercel.json`. Akses `https://DOMAIN-VERCEL-ANDA/api-docs` dan `/openapi.json`. Server relatif `/api` membuat Swagger mengikuti domain yang sedang dibuka. Aset Swagger UI versi 5.36.0 dimuat dari jsDelivr, sehingga browser membutuhkan akses internet/CDN.

## Requirement

- `docs/openapi.json`: OpenAPI 3.0.3, 38 operasi yang sesuai router, schema, request, response, parameter ID dan query pencarian, status code, serta JWT bearer security.
- `docs/swagger.js`: menyajikan Swagger UI (`/api-docs`) dan JSON OpenAPI (`/openapi.json`) sebagai route Express.
- `docs/DIAGRAMS.md`: Entity Relationship Diagram (ERD) database `perpustakaan` dan Use Case Diagram untuk berkas pengumpulan.
- `index.js` & `vercel.json`: memasang dokumentasi dan static `/uploads` sebelum middleware database; menambahkan listener lokal dengan tetap mengekspor app untuk Vercel.
- `models/*`: 6 entitas utama saling berelasi (`users`, `penulis`, `genre`, `komik`, `peminjaman`, `ulasan`) beserta tabel relasi Many-to-Many `komik_genre`.
- `controller/*` & `routes/*`: 6 fitur CRUDS lengkap (`auth`/`users`, `penulis`, `genre`, `komik`, `peminjaman`, `ulasan`), pencarian/filter, pagination, manajemen stok peminjaman, dan validasi rating 1-5.
- `middleware/*`: autentikasi JWT access token, refresh token rotation, otorisasi berbasis role (`admin` dan `member`), upload gambar cover menggunakan Multer, serta error handling terpusat.
- `seeders/seed.js`: seeder data contoh idempoten (`npm run seed`).
- `.env.example`: contoh konfigurasi tanpa credential asli.
- `tests/*.test.js` & `package.json`: unit test dan smoke test Swagger-router menggunakan database mock. Jalankan `npm test`.

## Batas pengujian

Pengujian `npm test` memeriksa endpoint health dan fondasi, autentikasi JWT + rotasi refresh token + RBAC, CRUDS katalog + upload cover Multer, CRUDS peminjaman + ulasan, serta smoke test dokumentasi (HTTP 200 `/api-docs` dan `/openapi.json`, kesesuaian 38 operasi dengan router, referensi `$ref`, proteksi JWT tanpa token 401, dan validasi login kosong 400). Pengujian menggunakan mock database sehingga tidak menguji PostgreSQL/Supabase secara langsung, render browser/CDN, atau deployment Vercel langsung. Folder `node_modules` dan file `.env` asli tidak disertakan; jangan mengunggah credential ke GitHub.
