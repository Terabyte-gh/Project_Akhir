const express = require("express");
const { sendSuccess } = require("../utils/response");
const authRoutes = require("./authRoutes");
const userRoutes = require("./userRoutes");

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

module.exports = router;
