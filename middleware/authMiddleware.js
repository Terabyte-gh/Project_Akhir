const { verifyAccessToken } = require("../utils/token");
const { sendError } = require("../utils/response");

function authMiddleware(req, res, next) {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader) {
      return sendError(res, 401, "Authorization token tidak ditemukan.");
    }

    const parts = authHeader.trim().split(/\s+/);
    if (parts.length !== 2 || parts[0].toLowerCase() !== "bearer" || !parts[1]) {
      return sendError(res, 401, "Format token tidak valid.");
    }

    const decoded = verifyAccessToken(parts[1]);

    req.user = {
      id: decoded.id,
      nama: decoded.nama,
      email: decoded.email,
      role: decoded.role
    };

    return next();
  } catch (error) {
    return sendError(res, 401, "Token tidak valid atau telah kedaluwarsa.");
  }
}

module.exports = authMiddleware;
