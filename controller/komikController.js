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
  isNonNegativeInteger,
  parseIdParam
} = require("../utils/validator");
const {
  buildCoverUrl,
  removeCoverFile
} = require("../middleware/uploadMiddleware");

const MIN_PUBLICATION_YEAR = 1900;

function getMaxPublicationYear() {
  return new Date().getFullYear() + 1;
}

function getKomikIncludes(genreId = null) {
  const genreInclude = {
    model: db.Genre,
    as: "genre",
    attributes: ["id", "nama"],
    through: { attributes: [] }
  };

  if (genreId) {
    genreInclude.where = { id: genreId };
    genreInclude.required = true;
  }

  return [
    {
      model: db.Penulis,
      as: "penulis",
      attributes: ["id", "nama", "negara"]
    },
    genreInclude
  ];
}

function validateGenreIds(rawGenreIds) {
  if (!Array.isArray(rawGenreIds)) {
    return { valid: false, message: "genre_ids harus berupa array angka ID genre." };
  }

  const parsedIds = [];
  for (const rawId of rawGenreIds) {
    if (!isPositiveInteger(rawId)) {
      return { valid: false, message: "Setiap elemen genre_ids harus berupa angka positif." };
    }
    parsedIds.push(Number(rawId));
  }

  return { valid: true, ids: [...new Set(parsedIds)] };
}

async function getAll(req, res, next) {
  try {
    const { search, penulis_id, genre_id, tahun_terbit, tersedia } = req.query;
    const { page, limit, offset } = parsePagination(req.query);
    const where = {};

    if (penulis_id !== undefined && penulis_id !== "") {
      const parsedPenulisId = parseIdParam(penulis_id);
      if (!parsedPenulisId) {
        return sendError(res, 400, "Filter penulis_id harus berupa angka positif.");
      }
      where.penulis_id = parsedPenulisId;
    }

    let parsedGenreId = null;
    if (genre_id !== undefined && genre_id !== "") {
      parsedGenreId = parseIdParam(genre_id);
      if (!parsedGenreId) {
        return sendError(res, 400, "Filter genre_id harus berupa angka positif.");
      }
    }

    if (tahun_terbit !== undefined && tahun_terbit !== "") {
      const parsedYear = Number(tahun_terbit);
      if (!Number.isInteger(parsedYear)) {
        return sendError(res, 400, "Filter tahun_terbit harus berupa angka bulat.");
      }
      where.tahun_terbit = parsedYear;
    }

    if (tersedia !== undefined && tersedia !== "") {
      const normalized = String(tersedia).trim().toLowerCase();
      if (normalized === "true") {
        where.stok = { [Op.gt]: 0 };
      } else if (normalized === "false") {
        where.stok = 0;
      } else {
        return sendError(res, 400, "Filter tersedia hanya boleh bernilai 'true' atau 'false'.");
      }
    }

    if (isNonEmptyString(search)) {
      const keyword = `%${search.trim()}%`;
      where[Op.or] = [
        { judul: { [Op.iLike]: keyword } },
        { sinopsis: { [Op.iLike]: keyword } },
        { isbn: { [Op.iLike]: keyword } }
      ];
    }

    const { count, rows } = await db.Komik.findAndCountAll({
      where,
      include: getKomikIncludes(parsedGenreId),
      distinct: true,
      order: [["id", "ASC"]],
      limit,
      offset
    });

    return sendSuccess(
      res,
      200,
      "Daftar komik berhasil diambil.",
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
      return sendError(res, 400, "Parameter ID komik harus berupa angka positif.");
    }

    const komik = await db.Komik.findByPk(id, {
      include: getKomikIncludes()
    });

    if (!komik) {
      return sendError(res, 404, "Komik tidak ditemukan.");
    }

    return sendSuccess(res, 200, "Detail komik berhasil diambil.", komik);
  } catch (error) {
    return next(error);
  }
}

async function create(req, res, next) {
  try {
    const {
      judul,
      sinopsis,
      tahun_terbit,
      isbn,
      stok,
      cover_url,
      penulis_id,
      genre_ids
    } = req.body || {};

    if (!isNonEmptyString(judul) || !isNonEmptyString(sinopsis)) {
      return sendError(res, 400, "Judul dan sinopsis komik wajib diisi.");
    }

    const parsedYear = Number(tahun_terbit);
    if (
      !Number.isInteger(parsedYear) ||
      parsedYear < MIN_PUBLICATION_YEAR ||
      parsedYear > getMaxPublicationYear()
    ) {
      return sendError(
        res,
        400,
        `tahun_terbit harus berupa angka antara ${MIN_PUBLICATION_YEAR} hingga ${getMaxPublicationYear()}.`
      );
    }

    if (!isPositiveInteger(penulis_id)) {
      return sendError(res, 400, "penulis_id wajib diisi dengan angka positif.");
    }

    const parsedStok = stok === undefined ? 1 : Number(stok);
    if (!isNonNegativeInteger(parsedStok)) {
      return sendError(res, 400, "stok harus berupa angka bulat 0 atau lebih.");
    }

    const normalizedIsbn = isNonEmptyString(isbn) ? isbn.trim() : null;
    if (normalizedIsbn) {
      const existingIsbn = await db.Komik.findOne({ where: { isbn: normalizedIsbn } });
      if (existingIsbn) {
        return sendError(res, 409, "ISBN komik sudah terdaftar.");
      }
    }

    const penulis = await db.Penulis.findByPk(Number(penulis_id));
    if (!penulis) {
      return sendError(res, 404, "Penulis tidak ditemukan.");
    }

    let genres = [];
    if (genre_ids !== undefined) {
      const check = validateGenreIds(genre_ids);
      if (!check.valid) {
        return sendError(res, 400, check.message);
      }
      if (check.ids.length > 0) {
        genres = await db.Genre.findAll({ where: { id: check.ids } });
        if (genres.length !== check.ids.length) {
          return sendError(res, 404, "Salah satu genre pada genre_ids tidak ditemukan.");
        }
      }
    }

    const komik = await db.Komik.create({
      judul: judul.trim(),
      sinopsis: sinopsis.trim(),
      tahun_terbit: parsedYear,
      isbn: normalizedIsbn,
      stok: parsedStok,
      cover_url: isNonEmptyString(cover_url) ? cover_url.trim() : null,
      penulis_id: Number(penulis_id)
    });

    if (genres.length > 0) {
      await komik.setGenre(genres);
    }

    const result = await db.Komik.findByPk(komik.id, {
      include: getKomikIncludes()
    });

    return sendSuccess(res, 201, "Komik berhasil ditambahkan.", result);
  } catch (error) {
    return next(error);
  }
}

async function update(req, res, next) {
  try {
    const id = parseIdParam(req.params.id);
    if (!id) {
      return sendError(res, 400, "Parameter ID komik harus berupa angka positif.");
    }

    const komik = await db.Komik.findByPk(id);
    if (!komik) {
      return sendError(res, 404, "Komik tidak ditemukan.");
    }

    const {
      judul,
      sinopsis,
      tahun_terbit,
      isbn,
      stok,
      cover_url,
      penulis_id,
      genre_ids
    } = req.body || {};

    const updates = {};

    if (judul !== undefined) {
      if (!isNonEmptyString(judul)) {
        return sendError(res, 400, "Judul komik tidak boleh kosong.");
      }
      updates.judul = judul.trim();
    }

    if (sinopsis !== undefined) {
      if (!isNonEmptyString(sinopsis)) {
        return sendError(res, 400, "Sinopsis komik tidak boleh kosong.");
      }
      updates.sinopsis = sinopsis.trim();
    }

    if (tahun_terbit !== undefined) {
      const parsedYear = Number(tahun_terbit);
      if (
        !Number.isInteger(parsedYear) ||
        parsedYear < MIN_PUBLICATION_YEAR ||
        parsedYear > getMaxPublicationYear()
      ) {
        return sendError(
          res,
          400,
          `tahun_terbit harus berupa angka antara ${MIN_PUBLICATION_YEAR} hingga ${getMaxPublicationYear()}.`
        );
      }
      updates.tahun_terbit = parsedYear;
    }

    if (isbn !== undefined) {
      const normalizedIsbn = isNonEmptyString(isbn) ? isbn.trim() : null;
      if (normalizedIsbn) {
        const conflict = await db.Komik.findOne({
          where: {
            isbn: normalizedIsbn,
            id: { [Op.ne]: id }
          }
        });
        if (conflict) {
          return sendError(res, 409, "ISBN komik sudah digunakan komik lain.");
        }
      }
      updates.isbn = normalizedIsbn;
    }

    if (stok !== undefined) {
      const parsedStok = Number(stok);
      if (!isNonNegativeInteger(parsedStok)) {
        return sendError(res, 400, "stok harus berupa angka bulat 0 atau lebih.");
      }
      updates.stok = parsedStok;
    }

    if (cover_url !== undefined) {
      updates.cover_url = isNonEmptyString(cover_url) ? cover_url.trim() : null;
    }

    if (penulis_id !== undefined) {
      if (!isPositiveInteger(penulis_id)) {
        return sendError(res, 400, "penulis_id harus berupa angka positif.");
      }
      const penulis = await db.Penulis.findByPk(Number(penulis_id));
      if (!penulis) {
        return sendError(res, 404, "Penulis tidak ditemukan.");
      }
      updates.penulis_id = Number(penulis_id);
    }

    let genresToSet = null;
    if (genre_ids !== undefined) {
      const check = validateGenreIds(genre_ids);
      if (!check.valid) {
        return sendError(res, 400, check.message);
      }
      genresToSet =
        check.ids.length > 0
          ? await db.Genre.findAll({ where: { id: check.ids } })
          : [];
      if (genresToSet.length !== check.ids.length) {
        return sendError(res, 404, "Salah satu genre pada genre_ids tidak ditemukan.");
      }
    }

    if (Object.keys(updates).length === 0 && genresToSet === null) {
      return sendError(res, 400, "Tidak ada data komik yang diperbarui.");
    }

    if (Object.keys(updates).length > 0) {
      await komik.update(updates);
    }

    if (genresToSet !== null) {
      await komik.setGenre(genresToSet);
    }

    const result = await db.Komik.findByPk(id, {
      include: getKomikIncludes()
    });

    return sendSuccess(res, 200, "Komik berhasil diperbarui.", result);
  } catch (error) {
    return next(error);
  }
}

async function uploadCover(req, res, next) {
  try {
    const id = parseIdParam(req.params.id);
    const uploadedUrl = req.file ? buildCoverUrl(req.file) : null;

    if (!id) {
      if (uploadedUrl) removeCoverFile(uploadedUrl);
      return sendError(res, 400, "Parameter ID komik harus berupa angka positif.");
    }

    if (!req.file) {
      return sendError(res, 400, "File gambar cover wajib diunggah pada field 'cover'.");
    }

    const komik = await db.Komik.findByPk(id);
    if (!komik) {
      removeCoverFile(uploadedUrl);
      return sendError(res, 404, "Komik tidak ditemukan.");
    }

    const previousCoverUrl = komik.cover_url;
    await komik.update({ cover_url: uploadedUrl });

    if (previousCoverUrl && previousCoverUrl !== uploadedUrl) {
      removeCoverFile(previousCoverUrl);
    }

    const result = await db.Komik.findByPk(id, {
      include: getKomikIncludes()
    });

    return sendSuccess(res, 200, "Cover komik berhasil diunggah.", result);
  } catch (error) {
    return next(error);
  }
}

async function remove(req, res, next) {
  try {
    const id = parseIdParam(req.params.id);
    if (!id) {
      return sendError(res, 400, "Parameter ID komik harus berupa angka positif.");
    }

    const komik = await db.Komik.findByPk(id);
    if (!komik) {
      return sendError(res, 404, "Komik tidak ditemukan.");
    }

    const previousCoverUrl = komik.cover_url;
    await komik.destroy();
    removeCoverFile(previousCoverUrl);

    return sendSuccess(res, 200, "Komik berhasil dihapus.");
  } catch (error) {
    return next(error);
  }
}

module.exports = {
  getAll,
  getById,
  create,
  update,
  uploadCover,
  remove
};
