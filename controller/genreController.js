const { Op } = require("sequelize");
const db = require("../models");
const {
  sendSuccess,
  sendError,
  parsePagination,
  buildPaginationMeta
} = require("../utils/response");
const { isNonEmptyString, parseIdParam } = require("../utils/validator");

async function getAll(req, res, next) {
  try {
    const { search } = req.query;
    const { page, limit, offset } = parsePagination(req.query);
    const where = {};

    if (isNonEmptyString(search)) {
      const keyword = `%${search.trim()}%`;
      where[Op.or] = [
        { nama: { [Op.iLike]: keyword } },
        { deskripsi: { [Op.iLike]: keyword } }
      ];
    }

    const { count, rows } = await db.Genre.findAndCountAll({
      where,
      order: [["id", "ASC"]],
      limit,
      offset
    });

    return sendSuccess(
      res,
      200,
      "Daftar genre berhasil diambil.",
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
      return sendError(res, 400, "Parameter ID genre harus berupa angka positif.");
    }

    const genre = await db.Genre.findByPk(id, {
      include: [
        {
          model: db.Komik,
          as: "komik",
          attributes: ["id", "judul", "tahun_terbit"],
          through: { attributes: [] }
        }
      ]
    });

    if (!genre) {
      return sendError(res, 404, "Genre tidak ditemukan.");
    }

    return sendSuccess(res, 200, "Detail genre berhasil diambil.", genre);
  } catch (error) {
    return next(error);
  }
}

async function create(req, res, next) {
  try {
    const { nama, deskripsi } = req.body || {};

    if (!isNonEmptyString(nama)) {
      return sendError(res, 400, "Nama genre wajib diisi.");
    }

    const trimmedNama = nama.trim();
    const existingGenre = await db.Genre.findOne({
      where: { nama: { [Op.iLike]: trimmedNama } }
    });

    if (existingGenre) {
      return sendError(res, 409, "Genre sudah ada.");
    }

    const genre = await db.Genre.create({
      nama: trimmedNama,
      deskripsi: isNonEmptyString(deskripsi) ? deskripsi.trim() : null
    });

    return sendSuccess(res, 201, "Genre berhasil ditambahkan.", genre);
  } catch (error) {
    return next(error);
  }
}

async function update(req, res, next) {
  try {
    const id = parseIdParam(req.params.id);
    if (!id) {
      return sendError(res, 400, "Parameter ID genre harus berupa angka positif.");
    }

    const genre = await db.Genre.findByPk(id);
    if (!genre) {
      return sendError(res, 404, "Genre tidak ditemukan.");
    }

    const { nama, deskripsi } = req.body || {};
    const updates = {};

    if (nama !== undefined) {
      if (!isNonEmptyString(nama)) {
        return sendError(res, 400, "Nama genre tidak boleh kosong.");
      }
      const trimmedNama = nama.trim();
      const conflict = await db.Genre.findOne({
        where: {
          nama: { [Op.iLike]: trimmedNama },
          id: { [Op.ne]: id }
        }
      });
      if (conflict) {
        return sendError(res, 409, "Nama genre sudah digunakan.");
      }
      updates.nama = trimmedNama;
    }

    if (deskripsi !== undefined) {
      updates.deskripsi = isNonEmptyString(deskripsi) ? deskripsi.trim() : null;
    }

    if (Object.keys(updates).length === 0) {
      return sendError(res, 400, "Tidak ada data genre yang diperbarui.");
    }

    await genre.update(updates);
    return sendSuccess(res, 200, "Genre berhasil diperbarui.", genre);
  } catch (error) {
    return next(error);
  }
}

async function remove(req, res, next) {
  try {
    const id = parseIdParam(req.params.id);
    if (!id) {
      return sendError(res, 400, "Parameter ID genre harus berupa angka positif.");
    }

    const genre = await db.Genre.findByPk(id);
    if (!genre) {
      return sendError(res, 404, "Genre tidak ditemukan.");
    }

    const komikList = await genre.getKomik();
    if (komikList.length > 0) {
      return sendError(
        res,
        400,
        "Genre masih digunakan oleh komik dan tidak dapat dihapus."
      );
    }

    await genre.destroy();
    return sendSuccess(res, 200, "Genre berhasil dihapus.");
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
