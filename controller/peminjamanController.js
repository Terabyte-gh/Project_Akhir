const { Op } = require("sequelize");
const db = require("../models");
const {
  AppError,
  sendSuccess,
  sendError,
  parsePagination,
  buildPaginationMeta
} = require("../utils/response");
const {
  isNonEmptyString,
  isPositiveInteger,
  parseIdParam,
  isValidDateString
} = require("../utils/validator");

const ALLOWED_STATUSES = ["dipinjam", "dikembalikan", "terlambat"];
const ACTIVE_STATUSES = ["dipinjam", "terlambat"];
const DEFAULT_LOAN_DAYS = 7;

function getTodayDateString() {
  return new Date().toISOString().slice(0, 10);
}

function addDays(dateString, days) {
  const date = new Date(`${dateString}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function getPeminjamanIncludes() {
  return [
    {
      model: db.User,
      as: "user",
      attributes: ["id", "nama", "email", "role"]
    },
    {
      model: db.Komik,
      as: "komik",
      attributes: ["id", "judul", "tahun_terbit", "stok", "cover_url"]
    }
  ];
}

async function getAll(req, res, next) {
  try {
    const { search, status, komik_id, user_id } = req.query;
    const { page, limit, offset } = parsePagination(req.query);
    const where = {};

    // Member hanya dapat melihat riwayat peminjaman miliknya sendiri.
    if (req.user.role !== "admin") {
      where.user_id = req.user.id;
    } else if (user_id !== undefined && user_id !== "") {
      const parsedUserId = parseIdParam(user_id);
      if (!parsedUserId) {
        return sendError(res, 400, "Filter user_id harus berupa angka positif.");
      }
      where.user_id = parsedUserId;
    }

    if (komik_id !== undefined && komik_id !== "") {
      const parsedKomikId = parseIdParam(komik_id);
      if (!parsedKomikId) {
        return sendError(res, 400, "Filter komik_id harus berupa angka positif.");
      }
      where.komik_id = parsedKomikId;
    }

    if (isNonEmptyString(status)) {
      const normalizedStatus = status.trim().toLowerCase();
      if (!ALLOWED_STATUSES.includes(normalizedStatus)) {
        return sendError(
          res,
          400,
          "Filter status hanya boleh 'dipinjam', 'dikembalikan', atau 'terlambat'."
        );
      }
      where.status = normalizedStatus;
    }

    const hasSearch = isNonEmptyString(search);
    if (hasSearch) {
      const keyword = `%${search.trim()}%`;
      where[Op.or] = [
        { catatan: { [Op.iLike]: keyword } },
        { "$komik.judul$": { [Op.iLike]: keyword } },
        { "$user.nama$": { [Op.iLike]: keyword } }
      ];
    }

    const { count, rows } = await db.Peminjaman.findAndCountAll({
      where,
      include: getPeminjamanIncludes(),
      distinct: true,
      subQuery: !hasSearch,
      order: [["id", "DESC"]],
      limit,
      offset
    });

    return sendSuccess(
      res,
      200,
      "Daftar peminjaman berhasil diambil.",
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
      return sendError(res, 400, "Parameter ID peminjaman harus berupa angka positif.");
    }

    const peminjaman = await db.Peminjaman.findByPk(id, {
      include: getPeminjamanIncludes()
    });

    if (!peminjaman) {
      return sendError(res, 404, "Data peminjaman tidak ditemukan.");
    }

    if (req.user.role !== "admin" && peminjaman.user_id !== req.user.id) {
      return sendError(res, 403, "Anda tidak memiliki izin untuk melihat peminjaman ini.");
    }

    return sendSuccess(res, 200, "Detail peminjaman berhasil diambil.", peminjaman);
  } catch (error) {
    return next(error);
  }
}

async function create(req, res, next) {
  try {
    const {
      komik_id,
      user_id,
      tanggal_pinjam,
      tanggal_jatuh_tempo,
      catatan
    } = req.body || {};

    if (!isPositiveInteger(komik_id)) {
      return sendError(res, 400, "komik_id wajib diisi dengan angka positif.");
    }

    let targetUserId = req.user.id;
    if (user_id !== undefined) {
      if (!isPositiveInteger(user_id)) {
        return sendError(res, 400, "user_id harus berupa angka positif.");
      }
      const parsedTargetUserId = Number(user_id);
      if (req.user.role !== "admin" && parsedTargetUserId !== req.user.id) {
        return sendError(
          res,
          403,
          "Member hanya dapat membuat peminjaman untuk akun sendiri."
        );
      }
      targetUserId = parsedTargetUserId;
    }

    const pinjamDate =
      tanggal_pinjam !== undefined ? String(tanggal_pinjam).trim() : getTodayDateString();
    if (!isValidDateString(pinjamDate)) {
      return sendError(res, 400, "Format tanggal_pinjam harus YYYY-MM-DD yang valid.");
    }

    const jatuhTempoDate =
      tanggal_jatuh_tempo !== undefined
        ? String(tanggal_jatuh_tempo).trim()
        : addDays(pinjamDate, DEFAULT_LOAN_DAYS);
    if (!isValidDateString(jatuhTempoDate)) {
      return sendError(
        res,
        400,
        "Format tanggal_jatuh_tempo harus YYYY-MM-DD yang valid."
      );
    }

    if (jatuhTempoDate < pinjamDate) {
      return sendError(
        res,
        400,
        "tanggal_jatuh_tempo tidak boleh lebih awal dari tanggal_pinjam."
      );
    }

    const createdId = await db.sequelize.transaction(async (transaction) => {
      if (targetUserId !== req.user.id) {
        const targetUser = await db.User.findByPk(targetUserId, { transaction });
        if (!targetUser) {
          throw new AppError(404, "Pengguna peminjam tidak ditemukan.");
        }
      }

      const komik = await db.Komik.findByPk(Number(komik_id), { transaction });
      if (!komik) {
        throw new AppError(404, "Komik tidak ditemukan.");
      }

      if (komik.stok <= 0) {
        throw new AppError(400, "Stok komik sedang habis dan tidak dapat dipinjam.");
      }

      const activeLoan = await db.Peminjaman.findOne({
        where: {
          user_id: targetUserId,
          komik_id: Number(komik_id),
          status: { [Op.in]: ACTIVE_STATUSES }
        },
        transaction
      });

      if (activeLoan) {
        throw new AppError(
          409,
          "Pengguna masih meminjam komik ini dan belum mengembalikannya."
        );
      }

      await komik.update({ stok: komik.stok - 1 }, { transaction });

      const peminjaman = await db.Peminjaman.create(
        {
          user_id: targetUserId,
          komik_id: Number(komik_id),
          tanggal_pinjam: pinjamDate,
          tanggal_jatuh_tempo: jatuhTempoDate,
          tanggal_kembali: null,
          status: "dipinjam",
          catatan: isNonEmptyString(catatan) ? catatan.trim() : null
        },
        { transaction }
      );

      return peminjaman.id;
    });

    const result = await db.Peminjaman.findByPk(createdId, {
      include: getPeminjamanIncludes()
    });

    return sendSuccess(res, 201, "Peminjaman komik berhasil dibuat.", result);
  } catch (error) {
    return next(error);
  }
}

async function update(req, res, next) {
  try {
    const id = parseIdParam(req.params.id);
    if (!id) {
      return sendError(res, 400, "Parameter ID peminjaman harus berupa angka positif.");
    }

    const { status, tanggal_jatuh_tempo, tanggal_kembali, catatan } = req.body || {};

    await db.sequelize.transaction(async (transaction) => {
      const peminjaman = await db.Peminjaman.findByPk(id, { transaction });
      if (!peminjaman) {
        throw new AppError(404, "Data peminjaman tidak ditemukan.");
      }

      const isAdmin = req.user.role === "admin";
      if (!isAdmin && peminjaman.user_id !== req.user.id) {
        throw new AppError(403, "Anda tidak memiliki izin untuk mengubah peminjaman ini.");
      }

      const updates = {};
      const previousStatus = peminjaman.status;

      if (catatan !== undefined) {
        updates.catatan = isNonEmptyString(catatan) ? catatan.trim() : null;
      }

      if (tanggal_jatuh_tempo !== undefined) {
        if (!isAdmin) {
          throw new AppError(403, "Hanya admin yang dapat mengubah tanggal jatuh tempo.");
        }
        const dueDate = String(tanggal_jatuh_tempo).trim();
        if (!isValidDateString(dueDate)) {
          throw new AppError(
            400,
            "Format tanggal_jatuh_tempo harus YYYY-MM-DD yang valid."
          );
        }
        if (dueDate < peminjaman.tanggal_pinjam) {
          throw new AppError(
            400,
            "tanggal_jatuh_tempo tidak boleh lebih awal dari tanggal_pinjam."
          );
        }
        updates.tanggal_jatuh_tempo = dueDate;
      }

      if (tanggal_kembali !== undefined) {
        if (tanggal_kembali === null || tanggal_kembali === "") {
          if (!isAdmin) {
            throw new AppError(403, "Hanya admin yang dapat menghapus tanggal kembali.");
          }
          updates.tanggal_kembali = null;
        } else {
          const returnDate = String(tanggal_kembali).trim();
          if (!isValidDateString(returnDate)) {
            throw new AppError(
              400,
              "Format tanggal_kembali harus YYYY-MM-DD yang valid."
            );
          }
          if (returnDate < peminjaman.tanggal_pinjam) {
            throw new AppError(
              400,
              "tanggal_kembali tidak boleh lebih awal dari tanggal_pinjam."
            );
          }
          updates.tanggal_kembali = returnDate;
        }
      }

      if (status !== undefined) {
        const nextStatus = String(status).trim().toLowerCase();
        if (!ALLOWED_STATUSES.includes(nextStatus)) {
          throw new AppError(
            400,
            "Status hanya boleh bernilai 'dipinjam', 'dikembalikan', atau 'terlambat'."
          );
        }

        if (!isAdmin) {
          if (nextStatus !== "dikembalikan" || !ACTIVE_STATUSES.includes(previousStatus)) {
            throw new AppError(
              403,
              "Member hanya dapat mengubah status peminjaman aktif menjadi 'dikembalikan'."
            );
          }
        }

        updates.status = nextStatus;

        const wasActive = ACTIVE_STATUSES.includes(previousStatus);
        const willBeActive = ACTIVE_STATUSES.includes(nextStatus);

        if (wasActive && nextStatus === "dikembalikan") {
          const komik = await db.Komik.findByPk(peminjaman.komik_id, { transaction });
          if (komik) {
            await komik.update({ stok: komik.stok + 1 }, { transaction });
          }
          if (updates.tanggal_kembali === undefined) {
            updates.tanggal_kembali = getTodayDateString();
          }
        } else if (!wasActive && willBeActive) {
          const komik = await db.Komik.findByPk(peminjaman.komik_id, { transaction });
          if (!komik || komik.stok <= 0) {
            throw new AppError(
              400,
              "Stok komik habis sehingga peminjaman tidak dapat diaktifkan kembali."
            );
          }
          await komik.update({ stok: komik.stok - 1 }, { transaction });
          if (updates.tanggal_kembali === undefined) {
            updates.tanggal_kembali = null;
          }
        }
      }

      if (Object.keys(updates).length === 0) {
        throw new AppError(400, "Tidak ada data peminjaman yang diperbarui.");
      }

      await peminjaman.update(updates, { transaction });
    });

    const result = await db.Peminjaman.findByPk(id, {
      include: getPeminjamanIncludes()
    });

    return sendSuccess(res, 200, "Data peminjaman berhasil diperbarui.", result);
  } catch (error) {
    return next(error);
  }
}

async function remove(req, res, next) {
  try {
    const id = parseIdParam(req.params.id);
    if (!id) {
      return sendError(res, 400, "Parameter ID peminjaman harus berupa angka positif.");
    }

    await db.sequelize.transaction(async (transaction) => {
      const peminjaman = await db.Peminjaman.findByPk(id, { transaction });
      if (!peminjaman) {
        throw new AppError(404, "Data peminjaman tidak ditemukan.");
      }

      // Kembalikan stok jika data peminjaman aktif dihapus oleh admin.
      if (ACTIVE_STATUSES.includes(peminjaman.status)) {
        const komik = await db.Komik.findByPk(peminjaman.komik_id, { transaction });
        if (komik) {
          await komik.update({ stok: komik.stok + 1 }, { transaction });
        }
      }

      await peminjaman.destroy({ transaction });
    });

    return sendSuccess(res, 200, "Data peminjaman berhasil dihapus.");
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
