const jwt = require('jsonwebtoken');
const env = require('../config/env');
const authQueries = require('../engines/e3/authQueries');
const { sendError } = require('../engines/e4/responseHelper');

/**
 * Verifies the httpOnly JWT cookie and attaches req.user.
 * Returns 401 if unauthenticated or user no longer exists.
 */
async function authenticate(req, res, next) {
  const token = req.cookies && req.cookies[env.cookieName];
  if (!token) {
    return sendError(res, 401, 'UNAUTHORIZED', 'Authentication required');
  }

  try {
    const decoded = jwt.verify(token, env.jwtSecret);
    const user = await authQueries.findUserById(decoded.userId);
    if (!user) {
      return sendError(res, 401, 'UNAUTHORIZED', 'User session is no longer valid');
    }
    req.user = user;
    return next();
  } catch (_err) {
    return sendError(res, 401, 'UNAUTHORIZED', 'Invalid or expired session');
  }
}

/**
 * Checks a request's JWT cookie silently for HTML page routing.
 * Returns decoded user or null without sending a response.
 */
async function tryGetAuthenticatedUser(req) {
  const token = req.cookies && req.cookies[env.cookieName];
  if (!token) return null;
  try {
    const decoded = jwt.verify(token, env.jwtSecret);
    return await authQueries.findUserById(decoded.userId);
  } catch (_err) {
    return null;
  }
}

module.exports = {
  authenticate,
  tryGetAuthenticatedUser
};
