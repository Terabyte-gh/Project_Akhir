// Smoke test dokumentasi OpenAPI, Swagger UI, JWT, dan kesesuaian operasi dengan router.
const assert = require("node:assert/strict");
const test = require("node:test");

process.env.NODE_ENV = "test";
process.env.DB_DIALECT = "postgres";
process.env.DB_USER = "postgres";
process.env.DB_PASS = "postgres";
process.env.DB_DATABASE = "perpustakaan";
process.env.JWT_SECRET = "test-only-swagger-secret";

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
const apiRouter = require("../routes/api");

const mountedRouters = [
  { prefix: "", router: apiRouter },
  { prefix: "/auth", router: require("../routes/authRoutes") },
  { prefix: "/users", router: require("../routes/userRoutes") },
  { prefix: "/penulis", router: require("../routes/penulisRoutes") },
  { prefix: "/genre", router: require("../routes/genreRoutes") },
  { prefix: "/komik", router: require("../routes/komikRoutes") },
  { prefix: "/peminjaman", router: require("../routes/peminjamanRoutes") },
  { prefix: "/ulasan", router: require("../routes/ulasanRoutes") }
];

const PUBLIC_OPERATIONS = new Set([
  "get /health",
  "post /auth/register",
  "post /auth/login",
  "post /auth/refresh",
  "get /penulis",
  "get /penulis/{id}",
  "get /genre",
  "get /genre/{id}",
  "get /komik",
  "get /komik/{id}",
  "get /ulasan",
  "get /ulasan/{id}"
]);

function verifyRefs(node, spec) {
  if (!node || typeof node !== "object") return;
  if (typeof node.$ref === "string") {
    const parts = node.$ref.replace(/^#\//, "").split("/");
    let target = spec;
    for (const part of parts) {
      target = target && target[part];
    }
    assert.ok(target, `Referensi OpenAPI tidak ditemukan: ${node.$ref}`);
  }
  for (const child of Object.values(node)) {
    verifyRefs(child, spec);
  }
}

test("Swagger, OpenAPI, JWT dan kecocokan seluruh operasi dengan router", async () => {
  const server = app.listen(0, "127.0.0.1");

  try {
    await new Promise((resolve, reject) => {
      server.once("listening", resolve);
      server.once("error", reject);
    });

    const base = `http://127.0.0.1:${server.address().port}`;

    const docsRes = await fetch(`${base}/api-docs`);
    assert.equal(docsRes.status, 200);
    assert.match(await docsRes.text(), /SwaggerUIBundle/);

    const openApiRes = await fetch(`${base}/openapi.json`);
    assert.equal(openApiRes.status, 200);
    const spec = await openApiRes.json();
    assert.equal(spec.openapi, "3.0.3");
    assert.equal(spec.servers[0].url, "/api");
    assert.equal(databaseCalls, 0);

    // Pastikan seluruh sub-router pada routes/api.js ikut diverifikasi.
    const mountedSubRouterCount = apiRouter.stack.filter(
      (layer) => layer.name === "router"
    ).length;
    assert.equal(mountedSubRouterCount, mountedRouters.length - 1);

    const actual = mountedRouters.flatMap(({ prefix, router }) =>
      router.stack
        .filter((layer) => layer.route)
        .flatMap((layer) => {
          const joined =
            `${prefix}${layer.route.path}`.replace(/\/+/g, "/").replace(/\/$/, "") || "/";
          const normalizedPath = joined.replace(/:(\w+)/g, "{$1}");
          return Object.keys(layer.route.methods).map(
            (method) => `${method} ${normalizedPath}`
          );
        })
    );

    const documented = Object.entries(spec.paths).flatMap(([routePath, ops]) =>
      Object.keys(ops).map((method) => `${method} ${routePath}`)
    );

    assert.deepEqual(documented.sort(), actual.sort());
    assert.equal(documented.length, 38);

    for (const [routePath, ops] of Object.entries(spec.paths)) {
      for (const [method, op] of Object.entries(ops)) {
        const key = `${method} ${routePath}`;
        assert.deepEqual(
          op.security,
          PUBLIC_OPERATIONS.has(key) ? [] : [{ bearerAuth: [] }],
          `Konfigurasi security tidak sesuai untuk ${key}`
        );
      }
    }

    verifyRefs(spec, spec);

    const protectedUsers = await fetch(`${base}/api/users`);
    assert.equal(protectedUsers.status, 401);
    assert.equal(
      (await protectedUsers.json()).message,
      "Authorization token tidak ditemukan."
    );
    assert.equal(databaseCalls, 1);

    const protectedLoans = await fetch(`${base}/api/peminjaman`);
    assert.equal(protectedLoans.status, 401);

    const emptyLogin = await fetch(`${base}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}"
    });
    assert.equal(emptyLogin.status, 400);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
