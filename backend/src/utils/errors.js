/**
 * Application error carrying an HTTP status and a stable machine-readable code.
 * The error handler turns these into { success: false, error: { code, message } }.
 */
class AppError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
    if (details !== undefined) this.details = details;
  }
}

const badRequest = (code, message, details) => new AppError(400, code, message, details);
const notFound = (code, message) => new AppError(404, code, message);
const conflict = (code, message, details) => new AppError(409, code, message, details);
const internal = (code, message) => new AppError(500, code, message);

module.exports = { AppError, badRequest, notFound, conflict, internal };
