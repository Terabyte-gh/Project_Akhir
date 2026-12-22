const assert = require("node:assert/strict");
const test = require("node:test");

process.env.NODE_ENV = "test";
process.env.DB_DIALECT = "postgres";
process.env.DB_DATABASE = "perpustakaan";
process.env.DB_USER = "postgres";
process.env.DB_PASS = "postgres";

let databaseCalls = 0;
const dbPath = require.resolve("../config/db");
require.cache[dbPath] = {
  id: dbPath,
  filename: dbPath,
  loaded: true,
  exports: async () => {
    databaseCalls += 1;
  }
};

const app = require("../index");
const { parsePagination, buildPaginationMeta } = require("../utils/response");
const {
  isNonEmptyString,
  isValidEmail,
  isPositiveInteger,
  isNonNegativeInteger,
  parseIdParam,
  isValidDateString
} = require("../utils/validator");

test("Endpoint root, health check, 404, dan JSON body tidak valid", async () => {
  const server = app.listen(0, "127.0.0.1");

  try {
    await new Promise((resolve, reject) => {
      server.once("listening", resolve);
      server.once("error", reject);
    });

    const base = `http://127.0.0.1:${server.address().port}`;

    const rootRes = await fetch(`${base}/`);
    assert.equal(rootRes.status, 200);
    const rootJson = await rootRes.json();
    assert.equal(rootJson.database, "perpustakaan");
    assert.equal(databaseCalls, 0);

    const healthRes = await fetch(`${base}/api/health`);
    assert.equal(healthRes.status, 200);
    const healthJson = await healthRes.json();
    assert.equal(healthJson.data.status, "ok");
    assert.equal(healthJson.data.database, "perpustakaan");
    assert.equal(databaseCalls, 1);

    const secondHealthRes = await fetch(`${base}/api/health`);
    assert.equal(secondHealthRes.status, 200);
    assert.equal(databaseCalls, 1);

    const notFoundRes = await fetch(`${base}/api/tidak-ada`);
    assert.equal(notFoundRes.status, 404);
    const notFoundJson = await notFoundRes.json();
    assert.match(notFoundJson.message, /tidak ditemukan/i);

    const invalidJsonRes = await fetch(`${base}/api/health`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{bad-json"
    });
    assert.equal(invalidJsonRes.status, 400);
    const invalidJsonBody = await invalidJsonRes.json();
    assert.match(invalidJsonBody.message, /JSON/i);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("Helper validasi dan pagination bekerja sesuai kontrak", () => {
  assert.equal(isNonEmptyString("One Piece"), true);
  assert.equal(isNonEmptyString("   "), false);
  assert.equal(isValidEmail("pustakawan@perpustakaan.id"), true);
  assert.equal(isValidEmail("bukan-email"), false);
  assert.equal(isPositiveInteger(5), true);
  assert.equal(isPositiveInteger(0), false);
  assert.equal(isNonNegativeInteger(0), true);
  assert.equal(isNonNegativeInteger(-1), false);
  assert.equal(parseIdParam("12"), 12);
  assert.equal(parseIdParam("0"), null);
  assert.equal(parseIdParam("abc"), null);
  assert.equal(isValidDateString("2026-12-22"), true);
  assert.equal(isValidDateString("2026-02-30"), false);

  const paging = parsePagination({ page: "2", limit: "250" });
  assert.deepEqual(paging, { page: 2, limit: 100, offset: 100 });

  const meta = buildPaginationMeta(25, 2, 10);
  assert.deepEqual(meta, { page: 2, limit: 10, totalItems: 25, totalPages: 3 });
});
