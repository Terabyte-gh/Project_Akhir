const assert = require("node:assert/strict");
const test = require("node:test");
const { Op } = require("sequelize");

process.env.NODE_ENV = "test";
process.env.DB_DIALECT = "postgres";
process.env.DB_DATABASE = "perpustakaan";
process.env.DB_USER = "postgres";
process.env.DB_PASS = "postgres";
process.env.JWT_SECRET = "test-transaction-secret-perpustakaan";
process.env.JWT_EXPIRES = "15m";

const dbPath = require.resolve("../config/db");
require.cache[dbPath] = {
  id: dbPath,
  filename: dbPath,
  loaded: true,
  exports: async () => {}
};

const db = require("../models");
const app = require("../index");
const { generateAccessToken } = require("../utils/token");

function getNestedValue(record, key, resolver) {
  if (key.startsWith("$") && key.endsWith("$")) {
    const [assoc, field] = key.slice(1, -1).split(".");
    const related = resolver(record, assoc);
    return related ? related[field] : undefined;
  }
  return record[key];
}

function matchCondition(value, condition) {
  if (condition && typeof condition === "object") {
    if (Op.in in condition) return condition[Op.in].includes(value);
    if (Op.gte in condition) return Number(value) >= Number(condition[Op.gte]);
    if (Op.iLike in condition) {
      const pattern = String(condition[Op.iLike]).replace(/%/g, "").toLowerCase();
      return String(value || "").toLowerCase().includes(pattern);
    }
  }
  return value === condition;
}

function matchesWhere(record, where = {}, resolver = () => null) {
  for (const [key, condition] of Object.entries(where)) {
    const value = getNestedValue(record, key, resolver);
    if (!matchCondition(value, condition)) {
      return false;
    }
  }

  if (where[Op.or]) {
    const matched = where[Op.or].some((clause) =>
      Object.entries(clause).every(([field, expr]) => {
        const value = getNestedValue(record, field, resolver);
        return matchCondition(value, expr);
      })
    );
    if (!matched) return false;
  }

  return true;
}

function pickAttributes(obj, attributes) {
  if (!attributes) return { ...obj };
  const picked = {};
  for (const attr of attributes) {
    picked[attr] = obj[attr];
  }
  return picked;
}

function createInMemoryTransactionModels() {
  const userStore = [
    { id: 1, nama: "Admin Perpustakaan", email: "admin@perpustakaan.id", role: "admin" },
    { id: 2, nama: "Rina Pembaca", email: "rina@perpustakaan.id", role: "member" },
    { id: 3, nama: "Budi Anggota", email: "budi@perpustakaan.id", role: "member" }
  ];

  const komikStore = [
    {
      id: 1,
      judul: "One Piece Vol. 1",
      tahun_terbit: 1997,
      stok: 2,
      cover_url: null
    }
  ];

  let peminjamanSeq = 1;
  let ulasanSeq = 1;
  const peminjamanStore = [];
  const ulasanStore = [];

  function resolveRelation(record, assoc) {
    if (assoc === "user") return userStore.find((u) => u.id === record.user_id) || null;
    if (assoc === "komik") return komikStore.find((k) => k.id === record.komik_id) || null;
    return null;
  }

  function wrapKomik(record) {
    return {
      ...record,
      async update(values) {
        Object.assign(record, values);
        Object.assign(this, record);
        return this;
      }
    };
  }

  function wrapStoreItem(store, record, include = []) {
    const item = {
      ...record,
      async update(values) {
        Object.assign(record, values, { updatedAt: new Date().toISOString() });
        Object.assign(this, record);
        return this;
      },
      async destroy() {
        const idx = store.findIndex((entry) => entry.id === record.id);
        if (idx !== -1) store.splice(idx, 1);
      }
    };

    for (const inc of include) {
      const related = resolveRelation(record, inc.as);
      item[inc.as] = related ? pickAttributes(related, inc.attributes) : null;
    }

    return item;
  }

  const User = {
    async findByPk(id) {
      const found = userStore.find((u) => u.id === Number(id));
      return found ? { ...found } : null;
    }
  };

  const Komik = {
    async findByPk(id) {
      const found = komikStore.find((k) => k.id === Number(id));
      return found ? wrapKomik(found) : null;
    },
    getRaw(id) {
      return komikStore.find((k) => k.id === Number(id));
    }
  };

  const Peminjaman = {
    async findAndCountAll({ where = {}, include = [], limit = 10, offset = 0 } = {}) {
      const filtered = peminjamanStore.filter((r) =>
        matchesWhere(r, where, resolveRelation)
      );
      return {
        count: filtered.length,
        rows: filtered
          .slice(offset, offset + limit)
          .map((r) => wrapStoreItem(peminjamanStore, r, include))
      };
    },
    async findOne({ where = {} } = {}) {
      const found = peminjamanStore.find((r) => matchesWhere(r, where, resolveRelation));
      return found ? wrapStoreItem(peminjamanStore, found) : null;
    },
    async findByPk(id, { include = [] } = {}) {
      const found = peminjamanStore.find((r) => r.id === Number(id));
      return found ? wrapStoreItem(peminjamanStore, found, include) : null;
    },
    async create(payload) {
      const now = new Date().toISOString();
      const record = {
        id: peminjamanSeq++,
        user_id: payload.user_id,
        komik_id: payload.komik_id,
        tanggal_pinjam: payload.tanggal_pinjam,
        tanggal_jatuh_tempo: payload.tanggal_jatuh_tempo,
        tanggal_kembali: payload.tanggal_kembali ?? null,
        status: payload.status || "dipinjam",
        catatan: payload.catatan ?? null,
        createdAt: now,
        updatedAt: now
      };
      peminjamanStore.push(record);
      return wrapStoreItem(peminjamanStore, record);
    }
  };

  const Ulasan = {
    async findAndCountAll({ where = {}, include = [], limit = 10, offset = 0 } = {}) {
      const filtered = ulasanStore.filter((r) =>
        matchesWhere(r, where, resolveRelation)
      );
      return {
        count: filtered.length,
        rows: filtered
          .slice(offset, offset + limit)
          .map((r) => wrapStoreItem(ulasanStore, r, include))
      };
    },
    async findOne({ where = {} } = {}) {
      const found = ulasanStore.find((r) => matchesWhere(r, where, resolveRelation));
      return found ? wrapStoreItem(ulasanStore, found) : null;
    },
    async findByPk(id, { include = [] } = {}) {
      const found = ulasanStore.find((r) => r.id === Number(id));
      return found ? wrapStoreItem(ulasanStore, found, include) : null;
    },
    async create(payload) {
      const now = new Date().toISOString();
      const record = {
        id: ulasanSeq++,
        user_id: payload.user_id,
        komik_id: payload.komik_id,
        rating: payload.rating,
        komentar: payload.komentar,
        createdAt: now,
        updatedAt: now
      };
      ulasanStore.push(record);
      return wrapStoreItem(ulasanStore, record);
    }
  };

  return { User, Komik, Peminjaman, Ulasan };
}

test("CRUDS Peminjaman (stok & ownership) dan Ulasan (rating & moderasi)", async () => {
  const originalUser = db.User;
  const originalKomik = db.Komik;
  const originalPeminjaman = db.Peminjaman;
  const originalUlasan = db.Ulasan;
  const originalTransaction = db.sequelize.transaction;

  const mocks = createInMemoryTransactionModels();
  db.User = mocks.User;
  db.Komik = mocks.Komik;
  db.Peminjaman = mocks.Peminjaman;
  db.Ulasan = mocks.Ulasan;
  db.sequelize.transaction = async (handler) => handler({});

  const adminToken = generateAccessToken({
    id: 1,
    nama: "Admin Perpustakaan",
    email: "admin@perpustakaan.id",
    role: "admin"
  });
  const rinaToken = generateAccessToken({
    id: 2,
    nama: "Rina Pembaca",
    email: "rina@perpustakaan.id",
    role: "member"
  });
  const budiToken = generateAccessToken({
    id: 3,
    nama: "Budi Anggota",
    email: "budi@perpustakaan.id",
    role: "member"
  });

  const server = app.listen(0, "127.0.0.1");

  try {
    await new Promise((resolve, reject) => {
      server.once("listening", resolve);
      server.once("error", reject);
    });

    const base = `http://127.0.0.1:${server.address().port}`;
    const withAuth = (token) => ({
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`
    });

    // Peminjaman wajib login
    assert.equal((await fetch(`${base}/api/peminjaman`)).status, 401);

    // Rina tidak boleh membuat peminjaman atas nama user lain (user_id=3) -> 403
    const otherUserLoanRes = await fetch(`${base}/api/peminjaman`, {
      method: "POST",
      headers: withAuth(rinaToken),
      body: JSON.stringify({ komik_id: 1, user_id: 3 })
    });
    assert.equal(otherUserLoanRes.status, 403);

    // Rina meminjam One Piece dengan menyertakan user_id miliknya sendiri (stok 2 -> 1)
    const rinaLoanRes = await fetch(`${base}/api/peminjaman`, {
      method: "POST",
      headers: withAuth(rinaToken),
      body: JSON.stringify({
        komik_id: 1,
        user_id: 2,
        tanggal_pinjam: "2026-12-26",
        tanggal_jatuh_tempo: "2027-01-02",
        catatan: "Pinjam untuk liburan"
      })
    });
    assert.equal(rinaLoanRes.status, 201);
    const rinaLoan = (await rinaLoanRes.json()).data;
    assert.equal(rinaLoan.status, "dipinjam");
    assert.equal(mocks.Komik.getRaw(1).stok, 1);

    // Rina tidak boleh meminjam komik yang sama saat masih aktif -> 409
    const dupLoanRes = await fetch(`${base}/api/peminjaman`, {
      method: "POST",
      headers: withAuth(rinaToken),
      body: JSON.stringify({ komik_id: 1 })
    });
    assert.equal(dupLoanRes.status, 409);

    // Budi meminjam eksemplar terakhir (stok 1 -> 0)
    const budiLoanRes = await fetch(`${base}/api/peminjaman`, {
      method: "POST",
      headers: withAuth(budiToken),
      body: JSON.stringify({ komik_id: 1 })
    });
    assert.equal(budiLoanRes.status, 201);
    const budiLoan = (await budiLoanRes.json()).data;
    assert.equal(mocks.Komik.getRaw(1).stok, 0);

    // Stok habis -> 400
    const outOfStockRes = await fetch(`${base}/api/peminjaman`, {
      method: "POST",
      headers: withAuth(adminToken),
      body: JSON.stringify({ komik_id: 1 })
    });
    assert.equal(outOfStockRes.status, 400);

    // Proteksi IDOR: Rina tidak bisa melihat atau mengubah peminjaman Budi
    assert.equal(
      (
        await fetch(`${base}/api/peminjaman/${budiLoan.id}`, {
          headers: { Authorization: `Bearer ${rinaToken}` }
        })
      ).status,
      403
    );

    const rinaListBody = await (
      await fetch(`${base}/api/peminjaman`, {
        headers: { Authorization: `Bearer ${rinaToken}` }
      })
    ).json();
    assert.equal(rinaListBody.data.length, 1);
    assert.equal(rinaListBody.data[0].user_id, 2);

    // Member tidak bisa mengubah status ke 'terlambat' maupun menghapus data peminjaman
    assert.equal(
      (
        await fetch(`${base}/api/peminjaman/${rinaLoan.id}`, {
          method: "PUT",
          headers: withAuth(rinaToken),
          body: JSON.stringify({ status: "terlambat" })
        })
      ).status,
      403
    );
    assert.equal(
      (
        await fetch(`${base}/api/peminjaman/${rinaLoan.id}`, {
          method: "DELETE",
          headers: { Authorization: `Bearer ${rinaToken}` }
        })
      ).status,
      403
    );

    // Rina mengembalikan komik -> stok naik (0 -> 1) dan tanggal_kembali terisi otomatis
    const returnRes = await fetch(`${base}/api/peminjaman/${rinaLoan.id}`, {
      method: "PUT",
      headers: withAuth(rinaToken),
      body: JSON.stringify({ status: "dikembalikan" })
    });
    assert.equal(returnRes.status, 200);
    const returnedLoan = (await returnRes.json()).data;
    assert.equal(returnedLoan.status, "dikembalikan");
    assert.ok(returnedLoan.tanggal_kembali);
    assert.equal(mocks.Komik.getRaw(1).stok, 1);

    // Admin search & filter peminjaman aktif
    const adminSearchRes = await fetch(
      `${base}/api/peminjaman?search=One%20Piece&status=dipinjam`,
      { headers: { Authorization: `Bearer ${adminToken}` } }
    );
    assert.equal(adminSearchRes.status, 200);
    assert.equal((await adminSearchRes.json()).data.length, 1);

    // Admin menghapus peminjaman aktif Budi -> stok kembali penuh (1 -> 2)
    const adminDeleteRes = await fetch(`${base}/api/peminjaman/${budiLoan.id}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    assert.equal(adminDeleteRes.status, 200);
    assert.equal(mocks.Komik.getRaw(1).stok, 2);

    // Ulasan: publik GET, validasi rating 1-5, duplikat 409, ownership & moderasi admin
    assert.equal((await fetch(`${base}/api/ulasan`)).status, 200);

    assert.equal(
      (
        await fetch(`${base}/api/ulasan`, {
          method: "POST",
          headers: withAuth(rinaToken),
          body: JSON.stringify({ komik_id: 1, rating: 6, komentar: "Terlalu tinggi" })
        })
      ).status,
      400
    );

    const createReviewRes = await fetch(`${base}/api/ulasan`, {
      method: "POST",
      headers: withAuth(rinaToken),
      body: JSON.stringify({
        komik_id: 1,
        rating: 5,
        komentar: "Komik petualangan paling seru untuk diikuti!"
      })
    });
    assert.equal(createReviewRes.status, 201);
    const review = (await createReviewRes.json()).data;

    // Duplikat ulasan oleh user yang sama pada komik yang sama -> 409
    assert.equal(
      (
        await fetch(`${base}/api/ulasan`, {
          method: "POST",
          headers: withAuth(rinaToken),
          body: JSON.stringify({ komik_id: 1, rating: 4, komentar: "Ulasan kedua" })
        })
      ).status,
      409
    );

    // Search & filter ulasan
    const searchReviewRes = await fetch(
      `${base}/api/ulasan?search=seru&min_rating=4&komik_id=1`
    );
    assert.equal(searchReviewRes.status, 200);
    assert.equal((await searchReviewRes.json()).data.length, 1);

    // Budi tidak dapat mengubah/menghapus ulasan Rina
    assert.equal(
      (
        await fetch(`${base}/api/ulasan/${review.id}`, {
          method: "PUT",
          headers: withAuth(budiToken),
          body: JSON.stringify({ rating: 1 })
        })
      ).status,
      403
    );
    assert.equal(
      (
        await fetch(`${base}/api/ulasan/${review.id}`, {
          method: "DELETE",
          headers: { Authorization: `Bearer ${budiToken}` }
        })
      ).status,
      403
    );

    // Rina memperbarui ulasannya sendiri
    const updateReviewRes = await fetch(`${base}/api/ulasan/${review.id}`, {
      method: "PUT",
      headers: withAuth(rinaToken),
      body: JSON.stringify({ rating: 4, komentar: "Sangat bagus dan konsisten." })
    });
    assert.equal(updateReviewRes.status, 200);
    assert.equal((await updateReviewRes.json()).data.rating, 4);

    // Admin dapat memoderasi/menghapus ulasan
    const adminDeleteReview = await fetch(`${base}/api/ulasan/${review.id}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    assert.equal(adminDeleteReview.status, 200);
  } finally {
    db.User = originalUser;
    db.Komik = originalKomik;
    db.Peminjaman = originalPeminjaman;
    db.Ulasan = originalUlasan;
    db.sequelize.transaction = originalTransaction;
    await new Promise((resolve) => server.close(resolve));
  }
});
