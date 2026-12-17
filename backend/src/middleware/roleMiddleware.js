const { sendError } = require('../engines/e4/responseHelper');

const ROLES = {
  COORDINATOR: 'COORDINATOR',
  HOD: 'HOD',
  FACULTY: 'FACULTY',
  LAB_INCHARGE: 'LAB_INCHARGE',
  STUDENT: 'STUDENT'
};

/**
 * Helper ensuring LAB_INCHARGE automatically receives all FACULTY permissions.
 */
function isFacultyLike(role) {
  return role === ROLES.FACULTY || role === ROLES.LAB_INCHARGE;
}

/**
 * Middleware enforcing an explicit list of allowed roles on a route.
 * Returns 401 if unauthenticated, 403 if the role is forbidden.
 */
function requireRoles(allowedRoles) {
  return function roleGuard(req, res, next) {
    if (!req.user) {
      return sendError(res, 401, 'UNAUTHORIZED', 'Authentication required');
    }

    const userRole = req.user.role;
    const isAllowed =
      allowedRoles.includes(userRole) ||
      (allowedRoles.includes(ROLES.FACULTY) && isFacultyLike(userRole));

    if (!isAllowed) {
      return sendError(
        res,
        403,
        'FORBIDDEN',
        `Access denied for role ${userRole}`
      );
    }

    return next();
  };
}

module.exports = {
  ROLES,
  isFacultyLike,
  requireRoles
};
