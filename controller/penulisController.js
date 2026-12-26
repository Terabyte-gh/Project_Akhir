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
    const { search, negara } = req.query;
    const { page, limit, offset } = parsePagination(req.query);
    const where = {};

    if (isNonEmptyString(negara)) {
      where.negara = { [Op.iLike]: `%${negara.trim()}%` };
    }

    if (isNonEmptyString(search)) {
      const keyword = `%${search.trim()}%`;
      where[Op.or] = [
        { nama: { [Op.iLike]: keyword } },
        { negara: { [Op.iLike]: keyword } },
        { biografi: { [Op.iLike]: keyword } }
      ];
    }

    const { count, rows } = await db.Penulis.findAndCountAll({
      where,
      include: [
        {
          model: db.Komik,
          as: "komik",
          attributes: ["id", "judul", "tahun_terbit"]
        }
      ],
      distinct: true,
      order: [["id", "ASC"]],
      limit,
      offset
    });

    return sendSuccess(
      res,
      200,
      "Daftar penulis berhasil diambil.",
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
      return sendError(res, 400, "Parameter ID penulis harus berupa angka positif.");
    }

    const penulis = await db.Penulis.findByPk(id, {
      include: [
        {
          model: db.Komik,
          as: "komik",
          attributes: ["id", "judul", "tahun_terbit", "stok", "cover_url"]
        }
      ]
    });

    if (!penulis) {
      return sendError(res, 404, "Penulis tidak ditemukan.");
    }

    return sendSuccess(res, 200, "Detail penulis berhasil diambil.", penulis);
  } catch (error) {
    return next(error);
  }
}

async function create(req, res, next) {
  try {
    const { nama, negara, biografi } = req.body || {};

    if (!isNonEmptyString(nama)) {
      return sendError(res, 400, "Nama penulis wajib diisi.");
    }

    const penulis = await db.Penulis.create({
      nama: nama.trim(),
      negara: isNonEmptyString(negara) ? negara.trim() : null,
      biografi: isNonEmptyString(biografi) ? biografi.trim() : null
    });

    return sendSuccess(res, 201, "Penulis berhasil ditambahkan.", penulis);
  } catch (error) {
    return next(error);
  }
}

async function update(req, res, next) {
  try {
    const id = parseIdParam(req.params.id);
    if (!id) {
      return sendError(res, 400, "Parameter ID penulis harus berupa angka positif.");
    }

    const penulis = await db.Penulis.findByPk(id);
    if (!penulis) {
      return sendError(res, 404, "Penulis tidak ditemukan.");
    }

    const { nama, negara, biografi } = req.body || {};
    const updates = {};

    if (nama !== undefined) {
      if (!isNonEmptyString(nama)) {
        return sendError(res, 400, "Nama penulis tidak boleh kosong.");
      }
      updates.nama = nama.trim();
    }

    if (negara !== undefined) {
      updates.negara = isNonEmptyString(negara) ? negara.trim() : null;
    }

    if (biografi !== undefined) {
      updates.biografi = isNonEmptyString(biografi) ? biografi.trim() : null;
    }

    if (Object.keys(updates).length === 0) {
      return sendError(res, 400, "Tidak ada data penulis yang diperbarui.");
    }

    await penulis.update(updates);
    return sendSuccess(res, 200, "Penulis berhasil diperbarui.", penulis);
  } catch (error) {
    return next(error);
  }
}

async function remove(req, res, next) {
  try {
    const id = parseIdParam(req.params.id);
    if (!id) {
      return sendError(res, 400, "Parameter ID penulis harus berupa angka positif.");
    }

    const penulis = await db.Penulis.findByPk(id);
    if (!penulis) {
      return sendError(res, 404, "Penulis tidak ditemukan.");
    }

    const komikList = await penulis.getKomik();
    if (komikList.length > 0) {
      return sendError(
        res,
        400,
        "Penulis masih memiliki komik terdaftar dan tidak dapat dihapus."
      );
    }

    await penulis.destroy();
    return sendSuccess(res, 200, "Penulis berhasil dihapus.");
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
