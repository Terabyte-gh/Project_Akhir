const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const multer = require("multer");
const { AppError } = require("../utils/response");

const UPLOAD_ROOT = process.env.VERCEL
  ? path.join("/tmp", "uploads")
  : path.join(__dirname, "..", "uploads");
const COVER_UPLOAD_DIR = path.join(UPLOAD_ROOT, "covers");

const ALLOWED_MIME_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const ALLOWED_EXTENSIONS = new Set([".jpg", ".jpeg", ".png", ".webp"]);
const MAX_FILE_SIZE_BYTES = 2 * 1024 * 1024;

function ensureUploadDir() {
  if (!fs.existsSync(COVER_UPLOAD_DIR)) {
    fs.mkdirSync(COVER_UPLOAD_DIR, { recursive: true });
  }
}

const storage = multer.diskStorage({
  destination(req, file, cb) {
    try {
      ensureUploadDir();
      cb(null, COVER_UPLOAD_DIR);
    } catch (error) {
      cb(error);
    }
  },
  filename(req, file, cb) {
    const ext = path.extname(file.originalname || "").toLowerCase();
    const safeExt = ALLOWED_EXTENSIONS.has(ext) ? ext : ".jpg";
    const uniqueSuffix = `${Date.now()}-${crypto.randomBytes(6).toString("hex")}`;
    cb(null, `cover-${uniqueSuffix}${safeExt}`);
  }
});

function fileFilter(req, file, cb) {
  const ext = path.extname(file.originalname || "").toLowerCase();
  if (!ALLOWED_MIME_TYPES.has(file.mimetype) || !ALLOWED_EXTENSIONS.has(ext)) {
    return cb(new AppError(400, "Format cover harus berupa gambar JPG, PNG, atau WEBP."));
  }
  return cb(null, true);
}

const uploadCoverMiddleware = multer({
  storage,
  fileFilter,
  limits: {
    fileSize: MAX_FILE_SIZE_BYTES
  }
});

function buildCoverUrl(file) {
  return `/uploads/covers/${file.filename}`;
}

function removeCoverFile(coverUrl) {
  if (!coverUrl || typeof coverUrl !== "string" || !coverUrl.startsWith("/uploads/covers/")) {
    return;
  }

  const filename = path.basename(coverUrl);
  const fullPath = path.join(COVER_UPLOAD_DIR, filename);

  if (fs.existsSync(fullPath)) {
    try {
      fs.unlinkSync(fullPath);
    } catch (error) {
      console.warn("Gagal menghapus file cover lama:", error.message);
    }
  }
}

module.exports = {
  UPLOAD_ROOT,
  COVER_UPLOAD_DIR,
  uploadCoverMiddleware,
  buildCoverUrl,
  removeCoverFile
};
