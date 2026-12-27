# Diagram Sistem Perpustakaan Komik

Dokumen ini berisi **Entity Relationship Diagram (ERD)** untuk database `perpustakaan` (dengan tabel utama `komik`) dan **Use Case Diagram** untuk membantu penyusunan berkas pengumpulan di Google Docs.

## 1. Entity Relationship Diagram (ERD)

Database: `perpustakaan` (PostgreSQL + Sequelize ORM)
Entitas utama (6 entitas): `users`, `penulis`, `genre`, `komik`, `peminjaman`, `ulasan`, ditambah tabel relasi Many-to-Many `komik_genre`.

```mermaid
erDiagram
    USERS {
        int id PK
        string nama
        string email UK
        string password
        enum role "admin | member"
        text refresh_token
        timestamp createdAt
        timestamp updatedAt
    }

    PENULIS {
        int id PK
        string nama
        string negara
        text biografi
        timestamp createdAt
        timestamp updatedAt
    }

    GENRE {
        int id PK
        string nama UK
        text deskripsi
        timestamp createdAt
        timestamp updatedAt
    }

    KOMIK {
        int id PK
        string judul
        text sinopsis
        int tahun_terbit
        string isbn UK
        int stok
        string cover_url
        int penulis_id FK
        timestamp createdAt
        timestamp updatedAt
    }

    KOMIK_GENRE {
        int komik_id FK
        int genre_id FK
    }

    PEMINJAMAN {
        int id PK
        int user_id FK
        int komik_id FK
        date tanggal_pinjam
        date tanggal_jatuh_tempo
        date tanggal_kembali
        enum status "dipinjam | dikembalikan | terlambat"
        text catatan
        timestamp createdAt
        timestamp updatedAt
    }

    ULASAN {
        int id PK
        int user_id FK
        int komik_id FK
        int rating "1-5"
        text komentar
        timestamp createdAt
        timestamp updatedAt
    }

    PENULIS ||--o{ KOMIK : "menulis (1:N)"
    KOMIK ||--o{ KOMIK_GENRE : "memiliki"
    GENRE ||--o{ KOMIK_GENRE : "mengelompokkan"
    USERS ||--o{ PEMINJAMAN : "meminjam (1:N)"
    KOMIK ||--o{ PEMINJAMAN : "dipinjam_dalam (1:N)"
    USERS ||--o{ ULASAN : "menulis_ulasan (1:N)"
    KOMIK ||--o{ ULASAN : "diulas_dalam (1:N)"
```

### Ringkasan Relasi Database
- **One-to-Many (`penulis` -> `komik`)**: Satu penulis dapat menulis banyak komik (`komik.penulis_id` -> `penulis.id`).
- **Many-to-Many (`komik` <-> `genre`)**: Satu komik dapat memiliki banyak genre dan satu genre dapat dipakai banyak komik melalui tabel perantara `komik_genre`.
- **One-to-Many (`users` -> `peminjaman` & `komik` -> `peminjaman`)**: Pengguna dapat melakukan banyak transaksi peminjaman terhadap komik yang tersedia; pembuatan dan pengembalian peminjaman memperbarui `komik.stok` dalam transaksi database.
- **One-to-Many (`users` -> `ulasan` & `komik` -> `ulasan`)**: Pengguna dapat memberikan rating (1-5) dan komentar untuk komik (maksimal 1 ulasan unik per pasangan `user_id` dan `komik_id`).

## 2. Use Case Diagram

```mermaid
flowchart LR
    Guest["Pengunjung (Publik)"]
    Member["Member (Anggota)"]
    Admin["Admin (Pustakawan)"]

    subgraph System["Sistem REST API Perpustakaan Komik"]
        UC1["Lihat & Cari Katalog (Komik, Penulis, Genre, Ulasan)"]
        UC2["Register, Login, Refresh Token & Logout"]
        UC3["Lihat & Perbarui Profil Sendiri"]
        UC4["Pinjam & Kembalikan Komik Sendiri"]
        UC5["Kelola Ulasan & Rating Milik Sendiri"]
        UC6["Kelola CRUDS Penulis, Genre & Komik"]
        UC7["Unggah Gambar Cover Komik"]
        UC8["Kelola CRUDS Semua Peminjaman & Moderasi Ulasan"]
        UC9["Kelola CRUDS Pengguna & Role"]
    end

    Guest --> UC1
    Guest --> UC2

    Member --> UC1
    Member --> UC2
    Member --> UC3
    Member --> UC4
    Member --> UC5

    Admin --> UC1
    Admin --> UC2
    Admin --> UC3
    Admin --> UC6
    Admin --> UC7
    Admin --> UC8
    Admin --> UC9
```

### Matriks Hak Akses (RBAC)
| Fitur | Publik | Member | Admin |
| :--- | :---: | :---: | :---: |
| Cek Health & Swagger UI (`/api-docs`) | Ya | Ya | Ya |
| Auth (`register`, `login`, `refresh`) | Ya | Ya | Ya |
| Profil & Logout (`/auth/me`, `/auth/logout`) | Tidak | Ya | Ya |
| Baca & Cari Katalog (`komik`, `penulis`, `genre`, `ulasan`) | Ya | Ya | Ya |
| Tambah/Ubah/Hapus Katalog & Upload Cover | Tidak | Tidak | Ya |
| Peminjaman (`GET`, `POST`, `PUT`) | Tidak | Milik sendiri | Semua data |
| Hapus Peminjaman (`DELETE /peminjaman/:id`) | Tidak | Tidak | Ya |
| Ulasan (`POST`, `PUT`, `DELETE`) | Tidak | Milik sendiri | Semua data |
| Manajemen Pengguna (`/users`) | Tidak | Tidak | Ya |
