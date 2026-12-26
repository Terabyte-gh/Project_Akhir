const { sendError } = require("../utils/response");

function authorizeRoles(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return sendError(res, 401, "Pengguna belum terautentikasi.");
    }

    if (!allowedRoles.includes(req.user.role)) {
      return sendError(
        res,
        403,
        "Akses ditolak. Anda tidak memiliki izin untuk mengakses fitur ini."
      );
    }

    return next();
  };
}

module.exports = authorizeRoles;
