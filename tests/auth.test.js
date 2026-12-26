const assert = require("node:assert/strict");
const test = require("node:test");
const { Op } = require("sequelize");

process.env.NODE_ENV = "test";
process.env.DB_DIALECT = "postgres";
process.env.DB_DATABASE = "perpustakaan";
process.env.DB_USER = "postgres";
process.env.DB_PASS = "postgres";
process.env.JWT_SECRET = "test-access-secret-perpustakaan";
process.env.JWT_EXPIRES = "15m";
process.env.JWT_REFRESH_SECRET = "test-refresh-secret-perpustakaan";
process.env.JWT_REFRESH_EXPIRES = "7d";
process.env.ADMIN_REGISTER_CODE = "kode-rahasia-admin";

const dbPath = require.resolve("../config/db");
require.cache[dbPath] = {
  id: dbPath,
  filename: dbPath,
  loaded: true,
  exports: async () => {}
};

const db = require("../models");
const app = require("../index");

function createInMemoryUserModel() {
  let seq = 1;
  const records = [];

  function wrap(record) {
    return {
      ...record,
      async update(values) {
        Object.assign(record, values, { updatedAt: new Date().toISOString() });
        Object.assign(this, record);
        return this;
      },
      async destroy() {
        const idx = records.findIndex((item) => item.id === record.id);
        if (idx !== -1) {
          records.splice(idx, 1);
        }
      }
    };
  }

  function matchesWhere(record, where = {}) {
    for (const [key, condition] of Object.entries(where)) {
      if (condition && typeof condition === "object" && Op.ne in condition) {
        if (record[key] === condition[Op.ne]) return false;
      } else if (record[key] !== condition) {
        return false;
      }
    }

    if (where[Op.or]) {
      const orMatched = where[Op.or].some((clause) => {
        return Object.entries(clause).every(([field, expr]) => {
          if (expr && typeof expr === "object" && Op.iLike in expr) {
            const pattern = String(expr[Op.iLike]).replace(/%/g, "").toLowerCase();
            return String(record[field] || "").toLowerCase().includes(pattern);
          }
          return record[field] === expr;
        });
      });
      if (!orMatched) return false;
    }

    return true;
  }

  function project(record, attributes) {
    if (!attributes) return wrap(record);
    const out = {};
    for (const attr of attributes) {
      out[attr] = record[attr];
    }
    return out;
  }

  return {
    async count({ where = {} } = {}) {
      return records.filter((r) => matchesWhere(r, where)).length;
    },
    async findOne({ where = {}, attributes } = {}) {
      const found = records.find((r) => matchesWhere(r, where));
      return found ? project(found, attributes) : null;
    },
    async findByPk(id, { attributes } = {}) {
      const found = records.find((r) => r.id === Number(id));
      return found ? project(found, attributes) : null;
    },
    async findAndCountAll({ where = {}, attributes, limit = 10, offset = 0 } = {}) {
      const filtered = records.filter((r) => matchesWhere(r, where));
      const sliced = filtered.slice(offset, offset + limit);
      return {
        count: filtered.length,
        rows: sliced.map((r) => project(r, attributes))
      };
    },
    async create(payload) {
      const now = new Date().toISOString();
      const record = {
        id: seq++,
        nama: payload.nama,
        email: payload.email,
        password: payload.password,
        role: payload.role || "member",
        refresh_token: payload.refresh_token || null,
        createdAt: now,
        updatedAt: now
      };
      records.push(record);
      return wrap(record);
    }
  };
}

test("Alur lengkap autentikasi JWT, refresh token rotation, logout, dan RBAC user CRUDS", async () => {
  const originalUserModel = db.User;
  db.User = createInMemoryUserModel();

  const server = app.listen(0, "127.0.0.1");

  try {
    await new Promise((resolve, reject) => {
      server.once("listening", resolve);
      server.once("error", reject);
    });

    const base = `http://127.0.0.1:${server.address().port}`;
    const jsonHeaders = { "Content-Type": "application/json" };

    // Validasi register kosong dan password terlalu pendek
    const badReg = await fetch(`${base}/api/auth/register`, {
      method: "POST",
      headers: jsonHeaders,
      body: JSON.stringify({ nama: "A", email: "invalid", password: "123" })
    });
    assert.equal(badReg.status, 400);

    // Bootstrap admin pertama pada database kosong
    const adminReg = await fetch(`${base}/api/auth/register`, {
      method: "POST",
      headers: jsonHeaders,
      body: JSON.stringify({
        nama: "Admin Perpustakaan",
        email: "admin@perpustakaan.id",
        password: "Password123!",
        role: "admin"
      })
    });
    assert.equal(adminReg.status, 201);
    const adminRegBody = await adminReg.json();
    assert.equal(adminRegBody.data.role, "admin");
    assert.equal(adminRegBody.data.password, undefined);

    // Pendaftaran admin kedua tanpa admin_code ditolak 403
    const forbiddenAdmin = await fetch(`${base}/api/auth/register`, {
      method: "POST",
      headers: jsonHeaders,
      body: JSON.stringify({
        nama: "Admin Gelap",
        email: "gelap@perpustakaan.id",
        password: "Password123!",
        role: "admin"
      })
    });
    assert.equal(forbiddenAdmin.status, 403);

    // Pendaftaran member normal berhasil
    const memberReg = await fetch(`${base}/api/auth/register`, {
      method: "POST",
      headers: jsonHeaders,
      body: JSON.stringify({
        nama: "Rina Pembaca",
        email: "rina@perpustakaan.id",
        password: "Password123!"
      })
    });
    assert.equal(memberReg.status, 201);
    const memberRegBody = await memberReg.json();
    assert.equal(memberRegBody.data.role, "member");

    // Duplikat email ditolak 409
    const dupReg = await fetch(`${base}/api/auth/register`, {
      method: "POST",
      headers: jsonHeaders,
      body: JSON.stringify({
        nama: "Rina Duplikat",
        email: "rina@perpustakaan.id",
        password: "Password123!"
      })
    });
    assert.equal(dupReg.status, 409);

    // Login salah password -> 401
    const badLogin = await fetch(`${base}/api/auth/login`, {
      method: "POST",
      headers: jsonHeaders,
      body: JSON.stringify({
        email: "admin@perpustakaan.id",
        password: "SalahPassword"
      })
    });
    assert.equal(badLogin.status, 401);

    // Login admin & member berhasil
    const adminLogin = await fetch(`${base}/api/auth/login`, {
      method: "POST",
      headers: jsonHeaders,
      body: JSON.stringify({
        email: "admin@perpustakaan.id",
        password: "Password123!"
      })
    });
    assert.equal(adminLogin.status, 200);
    assert.equal(adminLogin.headers.get("cache-control"), "no-store");
    const adminAuth = await adminLogin.json();
    assert.ok(adminAuth.access_token);
    assert.ok(adminAuth.refresh_token);
    assert.equal(adminAuth.data.password, undefined);

    const memberLogin = await fetch(`${base}/api/auth/login`, {
      method: "POST",
      headers: jsonHeaders,
      body: JSON.stringify({
        email: "rina@perpustakaan.id",
        password: "Password123!"
      })
    });
    assert.equal(memberLogin.status, 200);
    const memberAuth = await memberLogin.json();

    // Refresh token tidak boleh dipakai sebagai Bearer access token
    const refreshAsAccess = await fetch(`${base}/api/auth/me`, {
      headers: { Authorization: `Bearer ${adminAuth.refresh_token}` }
    });
    assert.equal(refreshAsAccess.status, 401);

    // Refresh token rotation
    const refreshRes = await fetch(`${base}/api/auth/refresh`, {
      method: "POST",
      headers: jsonHeaders,
      body: JSON.stringify({ refresh_token: adminAuth.refresh_token })
    });
    assert.equal(refreshRes.status, 200);
    const rotated = await refreshRes.json();
    assert.ok(rotated.access_token);
    assert.ok(rotated.refresh_token);
    assert.notEqual(rotated.refresh_token, adminAuth.refresh_token);

    // Refresh token lama tidak bisa dipakai ulang
    const reuseOldRefresh = await fetch(`${base}/api/auth/refresh`, {
      method: "POST",
      headers: jsonHeaders,
      body: JSON.stringify({ refresh_token: adminAuth.refresh_token })
    });
    assert.equal(reuseOldRefresh.status, 401);

    // Profil sendiri & update profil
    const meRes = await fetch(`${base}/api/auth/me`, {
      headers: { Authorization: `Bearer ${memberAuth.access_token}` }
    });
    assert.equal(meRes.status, 200);
    assert.equal((await meRes.json()).data.email, "rina@perpustakaan.id");

    const updateMeRes = await fetch(`${base}/api/auth/me`, {
      method: "PUT",
      headers: {
        ...jsonHeaders,
        Authorization: `Bearer ${memberAuth.access_token}`
      },
      body: JSON.stringify({ nama: "Rina Komikus" })
    });
    assert.equal(updateMeRes.status, 200);
    assert.equal((await updateMeRes.json()).data.nama, "Rina Komikus");

    // RBAC: tanpa token 401, member 403, admin 200
    const noTokenUsers = await fetch(`${base}/api/users`);
    assert.equal(noTokenUsers.status, 401);

    const memberUsers = await fetch(`${base}/api/users`, {
      headers: { Authorization: `Bearer ${memberAuth.access_token}` }
    });
    assert.equal(memberUsers.status, 403);

    const adminHeaders = {
      ...jsonHeaders,
      Authorization: `Bearer ${rotated.access_token}`
    };

    // Admin CRUDS users: Create, Read+Search, Update, Delete
    const createdUserRes = await fetch(`${base}/api/users`, {
      method: "POST",
      headers: adminHeaders,
      body: JSON.stringify({
        nama: "Budi Anggota",
        email: "budi@perpustakaan.id",
        password: "Password123!",
        role: "member"
      })
    });
    assert.equal(createdUserRes.status, 201);
    const createdUser = (await createdUserRes.json()).data;

    const searchUsersRes = await fetch(`${base}/api/users?search=budi&role=member`, {
      headers: { Authorization: `Bearer ${rotated.access_token}` }
    });
    assert.equal(searchUsersRes.status, 200);
    const searchUsersBody = await searchUsersRes.json();
    assert.equal(searchUsersBody.data.length, 1);
    assert.equal(searchUsersBody.data[0].email, "budi@perpustakaan.id");
    assert.equal(searchUsersBody.meta.totalItems, 1);

    const updateUserRes = await fetch(`${base}/api/users/${createdUser.id}`, {
      method: "PUT",
      headers: adminHeaders,
      body: JSON.stringify({ nama: "Budi Senior" })
    });
    assert.equal(updateUserRes.status, 200);
    assert.equal((await updateUserRes.json()).data.nama, "Budi Senior");

    // Admin tidak boleh menghapus dirinya sendiri
    const selfDelete = await fetch(`${base}/api/users/${adminRegBody.data.id}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${rotated.access_token}` }
    });
    assert.equal(selfDelete.status, 400);

    const deleteUserRes = await fetch(`${base}/api/users/${createdUser.id}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${rotated.access_token}` }
    });
    assert.equal(deleteUserRes.status, 200);

    // Logout mencabut refresh token
    const logoutRes = await fetch(`${base}/api/auth/logout`, {
      method: "POST",
      headers: { Authorization: `Bearer ${rotated.access_token}` }
    });
    assert.equal(logoutRes.status, 200);

    const afterLogoutRefresh = await fetch(`${base}/api/auth/refresh`, {
      method: "POST",
      headers: jsonHeaders,
      body: JSON.stringify({ refresh_token: rotated.refresh_token })
    });
    assert.equal(afterLogoutRefresh.status, 401);
  } finally {
    db.User = originalUserModel;
    await new Promise((resolve) => server.close(resolve));
  }
});
