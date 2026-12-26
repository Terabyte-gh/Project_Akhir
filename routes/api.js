const express = require("express");
const { sendSuccess } = require("../utils/response");
const authRoutes = require("./authRoutes");
const userRoutes = require("./userRoutes");
const penulisRoutes = require("./penulisRoutes");
const genreRoutes = require("./genreRoutes");
const komikRoutes = require("./komikRoutes");
const peminjamanRoutes = require("./peminjamanRoutes");
const ulasanRoutes = require("./ulasanRoutes");

const router = express.Router();

router.get("/health", (req, res) => {
  return sendSuccess(res, 200, "API Perpustakaan Komik aktif.", {
    status: "ok",
    database: process.env.DB_DATABASE || "perpustakaan",
    timestamp: new Date().toISOString()
  });
});

router.use("/auth", authRoutes);
router.use("/users", userRoutes);
router.use("/penulis", penulisRoutes);
router.use("/genre", genreRoutes);
router.use("/komik", komikRoutes);
router.use("/peminjaman", peminjamanRoutes);
router.use("/ulasan", ulasanRoutes);

module.exports = router;
