const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { Op } = require("sequelize");

process.env.NODE_ENV = "test";
process.env.DB_DIALECT = "postgres";
process.env.DB_DATABASE = "perpustakaan";
process.env.DB_USER = "postgres";
process.env.DB_PASS = "postgres";
process.env.JWT_SECRET = "test-catalog-secret-perpustakaan";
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
const { COVER_UPLOAD_DIR } = require("../middleware/uploadMiddleware");

function matchCondition(value, condition) {
  if (condition && typeof condition === "object") {
    if (Op.ne in condition) return value !== condition[Op.ne];
    if (Op.gt in condition) return Number(value) > Number(condition[Op.gt]);
    if (Op.iLike in condition) {
      const pattern = String(condition[Op.iLike]);
      const raw = pattern.replace(/%/g, "").toLowerCase();
      if (pattern.includes("%")) {
        return String(value || "").toLowerCase().includes(raw);
      }
      return String(value || "").toLowerCase() === raw;
    }
  }
  if (Array.isArray(condition)) {
    return condition.includes(value);
  }
  return value === condition;
}

function matchesWhere(record, where = {}) {
  for (const [key, condition] of Object.entries(where)) {
    if (!matchCondition(record[key], condition)) {
      return false;
    }
  }

  if (where[Op.or]) {
    const matched = where[Op.or].some((clause) =>
      Object.entries(clause).every(([field, expr]) =>
        matchCondition(record[field], expr)
      )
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

function createInMemoryCatalogModels() {
  let penulisSeq = 1;
  let genreSeq = 1;
  let komikSeq = 1;

  const penulisStore = [];
  const genreStore = [];
  const komikStore = [];
  const komikGenreMap = new Map();

  function getGenresForKomik(komikId) {
    const ids = komikGenreMap.get(komikId) || [];
    return genreStore.filter((g) => ids.includes(g.id));
  }

  function getKomikForGenre(genreId) {
    return komikStore.filter((k) => (komikGenreMap.get(k.id) || []).includes(genreId));
  }

  function wrapPenulis(record) {
    return {
      ...record,
      async getKomik() {
        return komikStore.filter((k) => k.penulis_id === record.id);
      },
      async update(values) {
        Object.assign(record, values, { updatedAt: new Date().toISOString() });
        Object.assign(this, record);
        return this;
      },
      async destroy() {
        const idx = penulisStore.findIndex((item) => item.id === record.id);
        if (idx !== -1) penulisStore.splice(idx, 1);
      }
    };
  }

  function wrapGenre(record) {
    return {
      ...record,
      async getKomik() {
        return getKomikForGenre(record.id);
      },
      async update(values) {
        Object.assign(record, values, { updatedAt: new Date().toISOString() });
        Object.assign(this, record);
        return this;
      },
      async destroy() {
        const idx = genreStore.findIndex((item) => item.id === record.id);
        if (idx !== -1) genreStore.splice(idx, 1);
      }
    };
  }

  function wrapKomik(record) {
    return {
      ...record,
      async setGenre(genres) {
        komikGenreMap.set(
          record.id,
          genres.map((g) => g.id)
        );
      },
      async update(values) {
        Object.assign(record, values, { updatedAt: new Date().toISOString() });
        Object.assign(this, record);
        return this;
      },
      async destroy() {
        const idx = komikStore.findIndex((item) => item.id === record.id);
        if (idx !== -1) komikStore.splice(idx, 1);
        komikGenreMap.delete(record.id);
      }
    };
  }

  function attachPenulisIncludes(record, include = []) {
    const item = wrapPenulis(record);
    for (const inc of include) {
      if (inc.as === "komik") {
        item.komik = komikStore
          .filter((k) => k.penulis_id === record.id)
          .map((k) => pickAttributes(k, inc.attributes));
      }
    }
    return item;
  }

  function attachGenreIncludes(record, include = []) {
    const item = wrapGenre(record);
    for (const inc of include) {
      if (inc.as === "komik") {
        item.komik = getKomikForGenre(record.id).map((k) =>
          pickAttributes(k, inc.attributes)
        );
      }
    }
    return item;
  }

  function attachKomikIncludes(record, include = []) {
    const item = wrapKomik(record);
    for (const inc of include) {
      if (inc.as === "penulis") {
        const author = penulisStore.find((p) => p.id === record.penulis_id);
        item.penulis = author ? pickAttributes(author, inc.attributes) : null;
      }
      if (inc.as === "genre") {
        let linked = getGenresForKomik(record.id);
        if (inc.where) {
          linked = linked.filter((g) => matchesWhere(g, inc.where));
        }
        item.genre = linked.map((g) => pickAttributes(g, inc.attributes));
      }
    }
    return item;
  }

  const Penulis = {
    async findAndCountAll({ where = {}, include = [], limit = 10, offset = 0 } = {}) {
      const filtered = penulisStore.filter((r) => matchesWhere(r, where));
      return {
        count: filtered.length,
        rows: filtered
          .slice(offset, offset + limit)
          .map((r) => attachPenulisIncludes(r, include))
      };
    },
    async findByPk(id, { include = [] } = {}) {
      const found = penulisStore.find((r) => r.id === Number(id));
      return found ? attachPenulisIncludes(found, include) : null;
    },
    async create(payload) {
      const now = new Date().toISOString();
      const record = {
        id: penulisSeq++,
        nama: payload.nama,
        negara: payload.negara ?? null,
        biografi: payload.biografi ?? null,
        createdAt: now,
        updatedAt: now
      };
      penulisStore.push(record);
      return wrapPenulis(record);
    }
  };

  const Genre = {
    async findAndCountAll({ where = {}, limit = 10, offset = 0 } = {}) {
      const filtered = genreStore.filter((r) => matchesWhere(r, where));
      return {
        count: filtered.length,
        rows: filtered.slice(offset, offset + limit).map((r) => wrapGenre(r))
      };
    },
    async findAll({ where = {} } = {}) {
      return genreStore.filter((r) => matchesWhere(r, where)).map((r) => wrapGenre(r));
    },
    async findOne({ where = {} } = {}) {
      const found = genreStore.find((r) => matchesWhere(r, where));
      return found ? wrapGenre(found) : null;
    },
    async findByPk(id, { include = [] } = {}) {
      const found = genreStore.find((r) => r.id === Number(id));
      return found ? attachGenreIncludes(found, include) : null;
    },
    async create(payload) {
      const now = new Date().toISOString();
      const record = {
        id: genreSeq++,
        nama: payload.nama,
        deskripsi: payload.deskripsi ?? null,
        createdAt: now,
        updatedAt: now
      };
      genreStore.push(record);
      return wrapGenre(record);
    }
  };

  const Komik = {
    async findAndCountAll({ where = {}, include = [], limit = 10, offset = 0 } = {}) {
      const genreInclude = include.find((inc) => inc.as === "genre");
      const filtered = komikStore.filter((r) => {
        if (!matchesWhere(r, where)) return false;
        if (genreInclude && genreInclude.required && genreInclude.where) {
          const linked = getGenresForKomik(r.id);
          return linked.some((g) => matchesWhere(g, genreInclude.where));
        }
        return true;
      });
      return {
        count: filtered.length,
        rows: filtered
          .slice(offset, offset + limit)
          .map((r) => attachKomikIncludes(r, include))
      };
    },
    async findOne({ where = {} } = {}) {
      const found = komikStore.find((r) => matchesWhere(r, where));
      return found ? wrapKomik(found) : null;
    },
    async findByPk(id, { include = [] } = {}) {
      const found = komikStore.find((r) => r.id === Number(id));
      return found ? attachKomikIncludes(found, include) : null;
    },
    async create(payload) {
      const now = new Date().toISOString();
      const record = {
        id: komikSeq++,
        judul: payload.judul,
        sinopsis: payload.sinopsis,
        tahun_terbit: payload.tahun_terbit,
        isbn: payload.isbn ?? null,
        stok: payload.stok ?? 1,
        cover_url: payload.cover_url ?? null,
        penulis_id: payload.penulis_id,
        createdAt: now,
        updatedAt: now
      };
      komikStore.push(record);
      komikGenreMap.set(record.id, []);
      return wrapKomik(record);
    }
  };

  return { Penulis, Genre, Komik };
}

test("CRUDS katalog Penulis, Genre, dan Komik beserta relasi, filter, RBAC, dan upload cover", async () => {
  const originalPenulis = db.Penulis;
  const originalGenre = db.Genre;
  const originalKomik = db.Komik;

  const mocks = createInMemoryCatalogModels();
  db.Penulis = mocks.Penulis;
  db.Genre = mocks.Genre;
  db.Komik = mocks.Komik;

  const adminToken = generateAccessToken({
    id: 1,
    nama: "Admin",
    email: "admin@perpustakaan.id",
    role: "admin"
  });
  const memberToken = generateAccessToken({
    id: 2,
    nama: "Member",
    email: "member@perpustakaan.id",
    role: "member"
  });

  const server = app.listen(0, "127.0.0.1");

  try {
    await new Promise((resolve, reject) => {
      server.once("listening", resolve);
      server.once("error", reject);
    });

    const base = `http://127.0.0.1:${server.address().port}`;
    const adminJsonHeaders = {
      "Content-Type": "application/json",
      Authorization: `Bearer ${adminToken}`
    };

    // Public GET berjalan tanpa token
    assert.equal((await fetch(`${base}/api/komik`)).status, 200);

    // RBAC: POST tanpa token -> 401, POST dengan token member -> 403
    assert.equal(
      (
        await fetch(`${base}/api/penulis`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ nama: "Eiichiro Oda" })
        })
      ).status,
      401
    );
    assert.equal(
      (
        await fetch(`${base}/api/penulis`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${memberToken}`
          },
          body: JSON.stringify({ nama: "Eiichiro Oda" })
        })
      ).status,
      403
    );

    // Create & Search Penulis
    const createPenulisRes = await fetch(`${base}/api/penulis`, {
      method: "POST",
      headers: adminJsonHeaders,
      body: JSON.stringify({
        nama: "Eiichiro Oda",
        negara: "Jepang",
        biografi: "Mangaka pencipta seri petualangan laut."
      })
    });
    assert.equal(createPenulisRes.status, 201);
    const penulis = (await createPenulisRes.json()).data;

    const searchPenulisRes = await fetch(`${base}/api/penulis?search=oda&negara=jepang`);
    assert.equal(searchPenulisRes.status, 200);
    assert.equal((await searchPenulisRes.json()).data.length, 1);

    // Create Genre & validasi duplikat
    const g1Res = await fetch(`${base}/api/genre`, {
      method: "POST",
      headers: adminJsonHeaders,
      body: JSON.stringify({ nama: "Petualangan", deskripsi: "Cerita eksplorasi" })
    });
    assert.equal(g1Res.status, 201);
    const g1 = (await g1Res.json()).data;

    const g2Res = await fetch(`${base}/api/genre`, {
      method: "POST",
      headers: adminJsonHeaders,
      body: JSON.stringify({ nama: "Fantasi", deskripsi: "Dunia imajinatif" })
    });
    assert.equal(g2Res.status, 201);
    const g2 = (await g2Res.json()).data;

    const dupGenreRes = await fetch(`${base}/api/genre`, {
      method: "POST",
      headers: adminJsonHeaders,
      body: JSON.stringify({ nama: "petualangan" })
    });
    assert.equal(dupGenreRes.status, 409);

    // Create Komik gagal bila penulis_id atau genre_ids tidak ada
    const missingAuthorRes = await fetch(`${base}/api/komik`, {
      method: "POST",
      headers: adminJsonHeaders,
      body: JSON.stringify({
        judul: "Komik Uji",
        sinopsis: "Sinopsis singkat",
        tahun_terbit: 2024,
        penulis_id: 999
      })
    });
    assert.equal(missingAuthorRes.status, 404);

    // Create Komik dengan relasi 1:N penulis & M:N genre
    const createKomikRes = await fetch(`${base}/api/komik`, {
      method: "POST",
      headers: adminJsonHeaders,
      body: JSON.stringify({
        judul: "One Piece Vol. 1",
        sinopsis: "Petualangan bajak laut mencari harta karun legendaris.",
        tahun_terbit: 1997,
        isbn: "978-4-08-872509-3",
        stok: 4,
        penulis_id: penulis.id,
        genre_ids: [g1.id, g2.id]
      })
    });
    assert.equal(createKomikRes.status, 201);
    const komik = (await createKomikRes.json()).data;
    assert.equal(komik.penulis.nama, "Eiichiro Oda");
    assert.equal(komik.genre.length, 2);

    // Duplikat ISBN ditolak 409
    const dupIsbnRes = await fetch(`${base}/api/komik`, {
      method: "POST",
      headers: adminJsonHeaders,
      body: JSON.stringify({
        judul: "One Piece Duplikat",
        sinopsis: "Sinopsis",
        tahun_terbit: 1998,
        isbn: "978-4-08-872509-3",
        penulis_id: penulis.id
      })
    });
    assert.equal(dupIsbnRes.status, 409);

    // Search & filter Komik
    const searchKomikRes = await fetch(
      `${base}/api/komik?search=bajak&genre_id=${g2.id}&penulis_id=${penulis.id}&tersedia=true`
    );
    assert.equal(searchKomikRes.status, 200);
    const searchKomikBody = await searchKomikRes.json();
    assert.equal(searchKomikBody.data.length, 1);
    assert.equal(searchKomikBody.meta.totalItems, 1);

    const unavailableRes = await fetch(`${base}/api/komik?tersedia=false`);
    assert.equal((await unavailableRes.json()).data.length, 0);

    // Proteksi hapus penulis & genre saat masih dipakai komik
    assert.equal(
      (
        await fetch(`${base}/api/penulis/${penulis.id}`, {
          method: "DELETE",
          headers: { Authorization: `Bearer ${adminToken}` }
        })
      ).status,
      400
    );
    assert.equal(
      (
        await fetch(`${base}/api/genre/${g2.id}`, {
          method: "DELETE",
          headers: { Authorization: `Bearer ${adminToken}` }
        })
      ).status,
      400
    );

    // Update Komik melepas genre g2 agar g2 dapat dihapus
    const updateKomikRes = await fetch(`${base}/api/komik/${komik.id}`, {
      method: "PUT",
      headers: adminJsonHeaders,
      body: JSON.stringify({ stok: 5, genre_ids: [g1.id] })
    });
    assert.equal(updateKomikRes.status, 200);
    const updatedKomik = (await updateKomikRes.json()).data;
    assert.equal(updatedKomik.stok, 5);
    assert.equal(updatedKomik.genre.length, 1);

    assert.equal(
      (
        await fetch(`${base}/api/genre/${g2.id}`, {
          method: "DELETE",
          headers: { Authorization: `Bearer ${adminToken}` }
        })
      ).status,
      200
    );

    // Upload cover menolak tipe file non-gambar
    const invalidForm = new FormData();
    invalidForm.append("cover", new Blob(["teks biasa"], { type: "text/plain" }), "catatan.txt");
    const badUploadRes = await fetch(`${base}/api/komik/${komik.id}/cover`, {
      method: "PATCH",
      headers: { Authorization: `Bearer ${adminToken}` },
      body: invalidForm
    });
    assert.equal(badUploadRes.status, 400);

    // Upload cover valid PNG berhasil dan dapat diakses lewat /uploads
    const pngSignature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
    const validForm = new FormData();
    validForm.append("cover", new Blob([pngSignature], { type: "image/png" }), "cover.png");
    const uploadRes = await fetch(`${base}/api/komik/${komik.id}/cover`, {
      method: "PATCH",
      headers: { Authorization: `Bearer ${adminToken}` },
      body: validForm
    });
    assert.equal(uploadRes.status, 200);
    const uploadedKomik = (await uploadRes.json()).data;
    assert.match(uploadedKomik.cover_url, /^\/uploads\/covers\/cover-.*\.png$/);

    const staticCoverRes = await fetch(`${base}${uploadedKomik.cover_url}`);
    assert.equal(staticCoverRes.status, 200);

    const uploadedFilePath = path.join(COVER_UPLOAD_DIR, path.basename(uploadedKomik.cover_url));
    assert.equal(fs.existsSync(uploadedFilePath), true);

    // Hapus Komik ikut membersihkan file cover dan mengizinkan penghapusan Penulis & Genre
    const deleteKomikRes = await fetch(`${base}/api/komik/${komik.id}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    assert.equal(deleteKomikRes.status, 200);
    assert.equal(fs.existsSync(uploadedFilePath), false);

    assert.equal(
      (
        await fetch(`${base}/api/penulis/${penulis.id}`, {
          method: "DELETE",
          headers: { Authorization: `Bearer ${adminToken}` }
        })
      ).status,
      200
    );
    assert.equal(
      (
        await fetch(`${base}/api/genre/${g1.id}`, {
          method: "DELETE",
          headers: { Authorization: `Bearer ${adminToken}` }
        })
      ).status,
      200
    );
  } finally {
    db.Penulis = originalPenulis;
    db.Genre = originalGenre;
    db.Komik = originalKomik;
    await new Promise((resolve) => server.close(resolve));
  }
});
