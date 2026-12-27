require("dotenv").config();
const express = require("express");
const cors = require("cors");
const connectDatabase = require("./config/db");
const apiRoutes = require("./routes/api");
const { notFoundHandler, errorHandler } = require("./middleware/errorMiddleware");
const { UPLOAD_ROOT } = require("./middleware/uploadMiddleware");

const app = express();

const allowedOrigins = (process.env.CORS_ORIGIN || "")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

app.use(
  cors(
    allowedOrigins.length > 0
      ? { origin: allowedOrigins, credentials: true }
      : { origin: "*", credentials: false }
  )
);

app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true }));
app.use("/uploads", express.static(UPLOAD_ROOT));

// Info dasar layanan dan dokumentasi dapat diakses tanpa koneksi database.
app.use(require("./docs/swagger"));

app.get("/", (req, res) => {
  return res.status(200).json({
    message: "Selamat datang di API Perpustakaan Komik.",
    database: process.env.DB_DATABASE || "perpustakaan",
    endpoints: {
      health: "/api/health",
      docs: "/api-docs",
      openapi: "/openapi.json"
    }
  });
});

let databaseReady = false;
let databasePromise = null;

async function ensureDatabaseMiddleware(req, res, next) {
  try {
    if (!databaseReady) {
      if (!databasePromise) {
        databasePromise = connectDatabase();
      }
      await databasePromise;
      databaseReady = true;
    }
    return next();
  } catch (error) {
    console.error("Database initialization failed:", error.message);
    databasePromise = null;
    return res.status(500).json({
      message: "Database initialization failed."
    });
  }
}

app.use("/api", ensureDatabaseMiddleware, apiRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

if (require.main === module && !process.env.VERCEL) {
  const port = Number(process.env.PORT) || 3000;
  app.listen(port, () => {
    console.log(`Server running at http://localhost:${port}`);
    console.log(`Swagger UI: http://localhost:${port}/api-docs`);
    console.log(`Health check: http://localhost:${port}/api/health`);
  });
}

module.exports = app;
