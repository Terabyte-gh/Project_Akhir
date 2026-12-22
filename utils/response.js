class AppError extends Error {
  constructor(statusCode, message, errors = null) {
    super(message);
    this.name = "AppError";
    this.statusCode = statusCode;
    this.errors = errors;
  }
}

function sendSuccess(res, statusCode, message, data = null, meta = null) {
  const payload = { message };
  if (data !== null) {
    payload.data = data;
  }
  if (meta !== null) {
    payload.meta = meta;
  }
  return res.status(statusCode).json(payload);
}

function sendError(res, statusCode, message, errors = null) {
  const payload = { message };
  if (errors !== null) {
    payload.errors = errors;
  }
  return res.status(statusCode).json(payload);
}

function parsePagination(query = {}) {
  const rawPage = Number.parseInt(query.page, 10);
  const rawLimit = Number.parseInt(query.limit, 10);

  const page = Number.isInteger(rawPage) && rawPage > 0 ? rawPage : 1;
  const limit =
    Number.isInteger(rawLimit) && rawLimit > 0 ? Math.min(rawLimit, 100) : 10;
  const offset = (page - 1) * limit;

  return { page, limit, offset };
}

function buildPaginationMeta(totalItems, page, limit) {
  const totalPages = Math.max(1, Math.ceil(totalItems / limit));
  return {
    page,
    limit,
    totalItems,
    totalPages
  };
}

module.exports = {
  AppError,
  sendSuccess,
  sendError,
  parsePagination,
  buildPaginationMeta
};
