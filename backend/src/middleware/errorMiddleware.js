const { sendError } = require('../engines/e4/responseHelper');
const { mapMysqlError } = require('../engines/e4/validationHelper');

/**
 * Global Express error-handling middleware returning uniform JSON error envelopes.
 */
function errorMiddleware(err, _req, res, _next) {
  if (err && err.statusCode) {
    return sendError(
      res,
      err.statusCode,
      err.code || 'REQUEST_ERROR',
      err.message || 'Request failed',
      err.details || null
    );
  }

  const mysqlMapped = mapMysqlError(err);
  if (mysqlMapped) {
    return sendError(res, mysqlMapped.statusCode, mysqlMapped.code, mysqlMapped.message);
  }

  console.error('Unhandled error:', err);
  return sendError(res, 500, 'INTERNAL_ERROR', 'An unexpected server error occurred');
}

module.exports = errorMiddleware;
