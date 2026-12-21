/**
 * Centralised error handling. Every error leaves as:
 *   { success: false, error: { code, message, details? } }
 * Unexpected errors are logged server-side and returned as a generic 500
 * so stack traces and SQL never reach the client.
 */
const { AppError } = require('../utils/errors');

function notFoundHandler(req, res) {
  res.status(404).json({ success: false, error: { code: 'ROUTE_NOT_FOUND', message: `No route for ${req.method} ${req.path}.` } });
}

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  let status = 500;
  let payload = { code: 'INTERNAL_ERROR', message: 'Something went wrong on the server.' };

  if (err instanceof AppError) {
    status = err.status;
    payload = { code: err.code, message: err.message };
    if (err.details !== undefined) payload.details = err.details;
  } else if (err && err.type === 'entity.parse.failed') {
    status = 400;
    payload = { code: 'INVALID_JSON', message: 'Request body is not valid JSON.' };
  } else if (err && err.type === 'entity.too.large') {
    status = 413;
    payload = { code: 'PAYLOAD_TOO_LARGE', message: 'Request body is too large.' };
  } else if (err && err.code === 'CORS_ORIGIN_DENIED') {
    status = 403;
    payload = { code: 'CORS_ORIGIN_DENIED', message: 'Origin not allowed.' };
  }

  if (status >= 500 && !(req.app && req.app.get('silentErrors'))) {
    console.error(`[${new Date().toISOString()}] ${req.method} ${req.originalUrl}`, err);
  }
  if (res.headersSent) return;
  res.status(status).json({ success: false, error: payload });
}

module.exports = { errorHandler, notFoundHandler };
