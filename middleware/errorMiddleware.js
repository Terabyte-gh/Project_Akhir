const { AppError, sendError } = require("../utils/response");

function notFoundHandler(req, res) {
  return sendError(
    res,
    404,
    `Endpoint ${req.method} ${req.originalUrl} tidak ditemukan.`
  );
}

function errorHandler(err, req, res, next) {
  if (res.headersSent) {
    return next(err);
  }

  if (err instanceof AppError) {
    return sendError(res, err.statusCode, err.message, err.errors);
  }

  if (err instanceof SyntaxError && err.status === 400 && "body" in err) {
    return sendError(res, 400, "Format JSON pada request body tidak valid.");
  }

  if (err.name === "MulterError") {
    const message =
      err.code === "LIMIT_FILE_SIZE"
        ? "Ukuran file melebihi batas maksimal 2 MB."
        : `Gagal mengunggah file: ${err.message}`;
    return sendError(res, 400, message);
  }

  if (err.name === "SequelizeValidationError") {
    const errors = err.errors.map((item) => item.message);
    return sendError(res, 400, "Validasi data gagal.", errors);
  }

  if (err.name === "SequelizeUniqueConstraintError") {
    const errors = err.errors.map((item) => item.message);
    return sendError(res, 409, "Data sudah terdaftar (duplikat).", errors);
  }

  if (err.name === "SequelizeForeignKeyConstraintError") {
    return sendError(
      res,
      400,
      "Referensi relasi data tidak valid atau masih digunakan oleh data lain."
    );
  }

  console.error("Unhandled server error:", err);

  return sendError(
    res,
    500,
    process.env.NODE_ENV === "production"
      ? "Terjadi kesalahan pada server."
      : err.message || "Terjadi kesalahan pada server."
  );
}

module.exports = {
  notFoundHandler,
  errorHandler
};
