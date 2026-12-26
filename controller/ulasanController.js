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
  isPositiveInteger,
  parseIdParam
} = require("../utils/validator");

function isValidRating(value) {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= 1 && parsed <= 5;
}

function getUlasanIncludes() {
  return [
    {
      model: db.User,
      as: "user",
      attributes: ["id", "nama", "role"]
    },
    {
      model: db.Komik,
      as: "komik",
      attributes: ["id", "judul", "tahun_terbit"]
    }
  ];
}

async function getAll(req, res, next) {
  try {
    const { search, komik_id, user_id, rating, min_rating } = req.query;
    const { page, limit, offset } = parsePagination(req.query);
    const where = {};

    if (komik_id !== undefined && komik_id !== "") {
      const parsedKomikId = parseIdParam(komik_id);
      if (!parsedKomikId) {
        return sendError(res, 400, "Filter komik_id harus berupa angka positif.");
      }
      where.komik_id = parsedKomikId;
    }

    if (user_id !== undefined && user_id !== "") {
      const parsedUserId = parseIdParam(user_id);
      if (!parsedUserId) {
        return sendError(res, 400, "Filter user_id harus berupa angka positif.");
      }
      where.user_id = parsedUserId;
    }

    if (rating !== undefined && rating !== "") {
      if (!isValidRating(rating)) {
        return sendError(res, 400, "Filter rating harus berupa angka bulat antara 1 hingga 5.");
      }
      where.rating = Number(rating);
    } else if (min_rating !== undefined && min_rating !== "") {
      if (!isValidRating(min_rating)) {
        return sendError(
          res,
          400,
          "Filter min_rating harus berupa angka bulat antara 1 hingga 5."
        );
      }
      where.rating = { [Op.gte]: Number(min_rating) };
    }

    const hasSearch = isNonEmptyString(search);
    if (hasSearch) {
      const keyword = `%${search.trim()}%`;
      where[Op.or] = [
        { komentar: { [Op.iLike]: keyword } },
        { "$komik.judul$": { [Op.iLike]: keyword } },
        { "$user.nama$": { [Op.iLike]: keyword } }
      ];
    }

    const { count, rows } = await db.Ulasan.findAndCountAll({
      where,
      include: getUlasanIncludes(),
      distinct: true,
      subQuery: !hasSearch,
      order: [["id", "DESC"]],
      limit,
      offset
    });

    return sendSuccess(
      res,
      200,
      "Daftar ulasan berhasil diambil.",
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
      return sendError(res, 400, "Parameter ID ulasan harus berupa angka positif.");
    }

    const ulasan = await db.Ulasan.findByPk(id, {
      include: getUlasanIncludes()
    });

    if (!ulasan) {
      return sendError(res, 404, "Ulasan tidak ditemukan.");
    }

    return sendSuccess(res, 200, "Detail ulasan berhasil diambil.", ulasan);
  } catch (error) {
    return next(error);
  }
}

async function create(req, res, next) {
  try {
    const { komik_id, rating, komentar } = req.body || {};

    if (!isPositiveInteger(komik_id)) {
      return sendError(res, 400, "komik_id wajib diisi dengan angka positif.");
    }

    if (!isValidRating(rating)) {
      return sendError(res, 400, "rating wajib diisi dengan angka bulat antara 1 hingga 5.");
    }

    if (!isNonEmptyString(komentar) || komentar.trim().length < 3) {
      return sendError(res, 400, "komentar wajib diisi minimal 3 karakter.");
    }

    const komik = await db.Komik.findByPk(Number(komik_id));
    if (!komik) {
      return sendError(res, 404, "Komik tidak ditemukan.");
    }

    const existingReview = await db.Ulasan.findOne({
      where: {
        user_id: req.user.id,
        komik_id: Number(komik_id)
      }
    });

    if (existingReview) {
      return sendError(res, 409, "Anda sudah memberikan ulasan untuk komik ini.");
    }

    const ulasan = await db.Ulasan.create({
      user_id: req.user.id,
      komik_id: Number(komik_id),
      rating: Number(rating),
      komentar: komentar.trim()
    });

    const result = await db.Ulasan.findByPk(ulasan.id, {
      include: getUlasanIncludes()
    });

    return sendSuccess(res, 201, "Ulasan berhasil ditambahkan.", result);
  } catch (error) {
    return next(error);
  }
}

async function update(req, res, next) {
  try {
    const id = parseIdParam(req.params.id);
    if (!id) {
      return sendError(res, 400, "Parameter ID ulasan harus berupa angka positif.");
    }

    const ulasan = await db.Ulasan.findByPk(id);
    if (!ulasan) {
      return sendError(res, 404, "Ulasan tidak ditemukan.");
    }

    if (req.user.role !== "admin" && ulasan.user_id !== req.user.id) {
      return sendError(res, 403, "Anda hanya dapat mengubah ulasan milik sendiri.");
    }

    const { rating, komentar } = req.body || {};
    const updates = {};

    if (rating !== undefined) {
      if (!isValidRating(rating)) {
        return sendError(res, 400, "rating harus berupa angka bulat antara 1 hingga 5.");
      }
      updates.rating = Number(rating);
    }

    if (komentar !== undefined) {
      if (!isNonEmptyString(komentar) || komentar.trim().length < 3) {
        return sendError(res, 400, "komentar minimal terdiri dari 3 karakter.");
      }
      updates.komentar = komentar.trim();
    }

    if (Object.keys(updates).length === 0) {
      return sendError(res, 400, "Tidak ada data ulasan yang diperbarui.");
    }

    await ulasan.update(updates);

    const result = await db.Ulasan.findByPk(id, {
      include: getUlasanIncludes()
    });

    return sendSuccess(res, 200, "Ulasan berhasil diperbarui.", result);
  } catch (error) {
    return next(error);
  }
}

async function remove(req, res, next) {
  try {
    const id = parseIdParam(req.params.id);
    if (!id) {
      return sendError(res, 400, "Parameter ID ulasan harus berupa angka positif.");
    }

    const ulasan = await db.Ulasan.findByPk(id);
    if (!ulasan) {
      return sendError(res, 404, "Ulasan tidak ditemukan.");
    }

    if (req.user.role !== "admin" && ulasan.user_id !== req.user.id) {
      return sendError(res, 403, "Anda tidak memiliki izin untuk menghapus ulasan ini.");
    }

    await ulasan.destroy();
    return sendSuccess(res, 200, "Ulasan berhasil dihapus.");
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
