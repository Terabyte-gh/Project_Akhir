const express = require("express");
const { sendSuccess } = require("../utils/response");

const router = express.Router();

router.get("/health", (req, res) => {
  return sendSuccess(res, 200, "API Perpustakaan Komik aktif.", {
    status: "ok",
    database: process.env.DB_DATABASE || "perpustakaan",
    timestamp: new Date().toISOString()
  });
});

module.exports = router;
