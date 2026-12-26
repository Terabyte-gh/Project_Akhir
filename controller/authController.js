const bcrypt = require("bcrypt");
const { Op } = require("sequelize");
const db = require("../models");
const { sendSuccess, sendError } = require("../utils/response");
const { isNonEmptyString, isValidEmail } = require("../utils/validator");
const {
  generateAccessToken,
  generateRefreshToken,
  verifyRefreshToken,
  hashToken,
  compareHashedToken
} = require("../utils/token");

const ALLOWED_ROLES = ["admin", "member"];

function sanitizeUser(user) {
  return {
    id: user.id,
    nama: user.nama,
    email: user.email,
    role: user.role,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt
  };
}

async function register(req, res, next) {
  try {
    const { nama, email, password, role, admin_code } = req.body || {};

    if (!isNonEmptyString(nama) || !isNonEmptyString(email) || !isNonEmptyString(password)) {
      return sendError(res, 400, "Nama, email, dan password wajib diisi.");
    }

    if (!isValidEmail(email)) {
      return sendError(res, 400, "Format email tidak valid.");
    }

    if (password.length < 6) {
      return sendError(res, 400, "Password minimal terdiri dari 6 karakter.");
    }

    const requestedRole = role ? String(role).trim().toLowerCase() : "member";
    if (!ALLOWED_ROLES.includes(requestedRole)) {
      return sendError(res, 400, "Role hanya boleh bernilai 'admin' atau 'member'.");
    }

    if (requestedRole === "admin") {
      const configuredCode = process.env.ADMIN_REGISTER_CODE;
      const existingAdminCount = await db.User.count({ where: { role: "admin" } });
      const hasValidCode = Boolean(configuredCode && admin_code === configuredCode);

      // Admin pertama dapat didaftarkan pada database kosong; selanjutnya wajib menyertakan admin_code.
      if (existingAdminCount > 0 && !hasValidCode) {
        return sendError(res, 403, "Tidak memiliki izin untuk mendaftar sebagai admin.");
      }
    }

    const normalizedEmail = email.trim().toLowerCase();
    const existingUser = await db.User.findOne({ where: { email: normalizedEmail } });
    if (existingUser) {
      return sendError(res, 409, "Email sudah terdaftar.");
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const user = await db.User.create({
      nama: nama.trim(),
      email: normalizedEmail,
      password: hashedPassword,
      role: requestedRole
    });

    return sendSuccess(res, 201, "Registrasi berhasil.", sanitizeUser(user));
  } catch (error) {
    return next(error);
  }
}

async function login(req, res, next) {
  try {
    res.set("Cache-Control", "no-store");
    const { email, password } = req.body || {};

    if (!isNonEmptyString(email) || !isNonEmptyString(password)) {
      return sendError(res, 400, "Email dan password wajib diisi.");
    }

    const normalizedEmail = email.trim().toLowerCase();
    const user = await db.User.findOne({ where: { email: normalizedEmail } });

    if (!user) {
      return sendError(res, 401, "Email atau password salah.");
    }

    const validPassword = await bcrypt.compare(password, user.password);
    if (!validPassword) {
      return sendError(res, 401, "Email atau password salah.");
    }

    const accessToken = generateAccessToken(user);
    const refreshToken = generateRefreshToken(user);

    await user.update({ refresh_token: hashToken(refreshToken) });

    return res.status(200).json({
      message: "Login berhasil.",
      access_token: accessToken,
      refresh_token: refreshToken,
      token_type: "Bearer",
      data: sanitizeUser(user)
    });
  } catch (error) {
    return next(error);
  }
}

async function refreshToken(req, res, next) {
  try {
    res.set("Cache-Control", "no-store");
    const { refresh_token: incomingToken } = req.body || {};

    if (!isNonEmptyString(incomingToken)) {
      return sendError(res, 400, "Refresh token wajib diisi.");
    }

    let decoded;
    try {
      decoded = verifyRefreshToken(incomingToken);
    } catch (error) {
      return sendError(res, 401, "Refresh token tidak valid atau telah kedaluwarsa.");
    }

    const user = await db.User.findByPk(decoded.id);
    if (!user || !compareHashedToken(incomingToken, user.refresh_token)) {
      return sendError(res, 401, "Refresh token tidak valid atau sudah dicabut.");
    }

    const newAccessToken = generateAccessToken(user);
    const newRefreshToken = generateRefreshToken(user);

    await user.update({ refresh_token: hashToken(newRefreshToken) });

    return res.status(200).json({
      message: "Token berhasil diperbarui.",
      access_token: newAccessToken,
      refresh_token: newRefreshToken,
      token_type: "Bearer"
    });
  } catch (error) {
    return next(error);
  }
}

async function logout(req, res, next) {
  try {
    const user = await db.User.findByPk(req.user.id);
    if (!user) {
      return sendError(res, 404, "Pengguna tidak ditemukan.");
    }

    await user.update({ refresh_token: null });
    return sendSuccess(res, 200, "Logout berhasil. Refresh token telah dicabut.");
  } catch (error) {
    return next(error);
  }
}

async function getProfile(req, res, next) {
  try {
    const user = await db.User.findByPk(req.user.id, {
      attributes: ["id", "nama", "email", "role", "createdAt", "updatedAt"]
    });

    if (!user) {
      return sendError(res, 404, "Pengguna tidak ditemukan.");
    }

    return sendSuccess(res, 200, "Profil pengguna berhasil diambil.", user);
  } catch (error) {
    return next(error);
  }
}

async function updateProfile(req, res, next) {
  try {
    const { nama, email, password } = req.body || {};
    const user = await db.User.findByPk(req.user.id);

    if (!user) {
      return sendError(res, 404, "Pengguna tidak ditemukan.");
    }

    const updates = {};

    if (nama !== undefined) {
      if (!isNonEmptyString(nama)) {
        return sendError(res, 400, "Nama tidak boleh kosong.");
      }
      updates.nama = nama.trim();
    }

    if (email !== undefined) {
      if (!isValidEmail(email)) {
        return sendError(res, 400, "Format email tidak valid.");
      }
      const normalizedEmail = email.trim().toLowerCase();
      const conflict = await db.User.findOne({
        where: {
          email: normalizedEmail,
          id: { [Op.ne]: user.id }
        }
      });
      if (conflict) {
        return sendError(res, 409, "Email sudah digunakan pengguna lain.");
      }
      updates.email = normalizedEmail;
    }

    if (password !== undefined) {
      if (!isNonEmptyString(password) || password.length < 6) {
        return sendError(res, 400, "Password minimal terdiri dari 6 karakter.");
      }
      updates.password = await bcrypt.hash(password, 10);
    }

    if (Object.keys(updates).length === 0) {
      return sendError(res, 400, "Tidak ada data profil yang diperbarui.");
    }

    await user.update(updates);
    return sendSuccess(res, 200, "Profil berhasil diperbarui.", sanitizeUser(user));
  } catch (error) {
    return next(error);
  }
}

module.exports = {
  register,
  login,
  refreshToken,
  logout,
  getProfile,
  updateProfile
};
