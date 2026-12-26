const bcrypt = require("bcrypt");
const { Op } = require("sequelize");
const db = require("../models");
const {
  sendSuccess,
  sendError,
  parsePagination,
  buildPaginationMeta
} = require("../utils/response");
const {
  isNonEmptyString,
  isValidEmail,
  parseIdParam
} = require("../utils/validator");

const ALLOWED_ROLES = ["admin", "member"];
const USER_SAFE_ATTRIBUTES = [
  "id",
  "nama",
  "email",
  "role",
  "createdAt",
  "updatedAt"
];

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

async function getAll(req, res, next) {
  try {
    const { search, role } = req.query;
    const { page, limit, offset } = parsePagination(req.query);
    const where = {};

    if (isNonEmptyString(role)) {
      const normalizedRole = role.trim().toLowerCase();
      if (!ALLOWED_ROLES.includes(normalizedRole)) {
        return sendError(res, 400, "Filter role hanya boleh 'admin' atau 'member'.");
      }
      where.role = normalizedRole;
    }

    if (isNonEmptyString(search)) {
      const keyword = `%${search.trim()}%`;
      where[Op.or] = [
        { nama: { [Op.iLike]: keyword } },
        { email: { [Op.iLike]: keyword } }
      ];
    }

    const { count, rows } = await db.User.findAndCountAll({
      where,
      attributes: USER_SAFE_ATTRIBUTES,
      order: [["id", "ASC"]],
      limit,
      offset
    });

    return sendSuccess(
      res,
      200,
      "Daftar pengguna berhasil diambil.",
      rows,
      buildPaginationMeta(count, page, limit)
    );
  } catch (error) {
    return next(error);
  }
}

async function getById(req, res, next) {
  try {
    const id = parseIdParam(req.params.id);
    if (!id) {
      return sendError(res, 400, "Parameter ID pengguna harus berupa angka positif.");
    }

    const user = await db.User.findByPk(id, {
      attributes: USER_SAFE_ATTRIBUTES
    });

    if (!user) {
      return sendError(res, 404, "Pengguna tidak ditemukan.");
    }

    return sendSuccess(res, 200, "Detail pengguna berhasil diambil.", user);
  } catch (error) {
    return next(error);
  }
}

async function create(req, res, next) {
  try {
    const { nama, email, password, role } = req.body || {};

    if (!isNonEmptyString(nama) || !isNonEmptyString(email) || !isNonEmptyString(password)) {
      return sendError(res, 400, "Nama, email, dan password wajib diisi.");
    }

    if (!isValidEmail(email)) {
      return sendError(res, 400, "Format email tidak valid.");
    }

    if (password.length < 6) {
      return sendError(res, 400, "Password minimal terdiri dari 6 karakter.");
    }

    const normalizedRole = role ? String(role).trim().toLowerCase() : "member";
    if (!ALLOWED_ROLES.includes(normalizedRole)) {
      return sendError(res, 400, "Role hanya boleh bernilai 'admin' atau 'member'.");
    }

    const normalizedEmail = email.trim().toLowerCase();
    const existing = await db.User.findOne({ where: { email: normalizedEmail } });
    if (existing) {
      return sendError(res, 409, "Email sudah terdaftar.");
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const user = await db.User.create({
      nama: nama.trim(),
      email: normalizedEmail,
      password: hashedPassword,
      role: normalizedRole
    });

    return sendSuccess(res, 201, "Pengguna berhasil ditambahkan.", sanitizeUser(user));
  } catch (error) {
    return next(error);
  }
}

async function update(req, res, next) {
  try {
    const id = parseIdParam(req.params.id);
    if (!id) {
      return sendError(res, 400, "Parameter ID pengguna harus berupa angka positif.");
    }

    const user = await db.User.findByPk(id);
    if (!user) {
      return sendError(res, 404, "Pengguna tidak ditemukan.");
    }

    const { nama, email, password, role } = req.body || {};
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
          id: { [Op.ne]: id }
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

    if (role !== undefined) {
      const normalizedRole = String(role).trim().toLowerCase();
      if (!ALLOWED_ROLES.includes(normalizedRole)) {
        return sendError(res, 400, "Role hanya boleh bernilai 'admin' atau 'member'.");
      }
      updates.role = normalizedRole;
    }

    if (Object.keys(updates).length === 0) {
      return sendError(res, 400, "Tidak ada data pengguna yang diperbarui.");
    }

    await user.update(updates);
    return sendSuccess(res, 200, "Pengguna berhasil diperbarui.", sanitizeUser(user));
  } catch (error) {
    return next(error);
  }
}

async function remove(req, res, next) {
  try {
    const id = parseIdParam(req.params.id);
    if (!id) {
      return sendError(res, 400, "Parameter ID pengguna harus berupa angka positif.");
    }

    if (req.user && req.user.id === id) {
      return sendError(res, 400, "Anda tidak dapat menghapus akun sendiri.");
    }

    const user = await db.User.findByPk(id);
    if (!user) {
      return sendError(res, 404, "Pengguna tidak ditemukan.");
    }

    await user.destroy();
    return sendSuccess(res, 200, "Pengguna berhasil dihapus.");
  } catch (error) {
    return next(error);
  }
}

module.exports = {
  getAll,
  getById,
  create,
  update,
  remove
};
