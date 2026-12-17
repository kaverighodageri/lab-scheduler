const express = require('express');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const env = require('../config/env');
const authQueries = require('../engines/e3/authQueries');
const { sendSuccess, sendError, asyncHandler } = require('../engines/e4/responseHelper');
const { isValidEmail, isNonEmptyString } = require('../engines/e4/validationHelper');
const { authenticate } = require('../middleware/authMiddleware');
const { ROLES, requireRoles } = require('../middleware/roleMiddleware');

const router = express.Router();

const ROLE_REDIRECTS = {
  [ROLES.COORDINATOR]: '/coordinator.html',
  [ROLES.HOD]: '/hod.html',
  [ROLES.FACULTY]: '/faculty.html',
  [ROLES.LAB_INCHARGE]: '/lab-incharge.html',
  [ROLES.STUDENT]: '/student.html'
};

router.post(
  '/login',
  asyncHandler(async (req, res) => {
    const { email, password } = req.body || {};
    if (!isValidEmail(email) || !isNonEmptyString(password)) {
      return sendError(res, 400, 'VALIDATION_ERROR', 'Valid email and password are required');
    }

    const userRecord = await authQueries.findUserByEmail(email.trim().toLowerCase());
    if (!userRecord) {
      return sendError(res, 401, 'INVALID_CREDENTIALS', 'Invalid email or password');
    }

    const passwordMatches = await bcrypt.compare(password, userRecord.password_hash);
    if (!passwordMatches) {
      return sendError(res, 401, 'INVALID_CREDENTIALS', 'Invalid email or password');
    }

    const token = jwt.sign(
      { userId: userRecord.id, role: userRecord.role },
      env.jwtSecret,
      { expiresIn: env.jwtExpiresIn }
    );

    res.cookie(env.cookieName, token, {
      httpOnly: true,
      sameSite: 'lax',
      path: '/'
    });

    const user = await authQueries.findUserById(userRecord.id);
    return sendSuccess(res, 200, {
      user,
      redirectTo: ROLE_REDIRECTS[user.role] || '/'
    });
  })
);

router.post('/logout', (_req, res) => {
  res.clearCookie(env.cookieName, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/'
  });
  return sendSuccess(res, 200, { loggedOut: true });
});

router.get(
  '/me',
  authenticate,
  requireRoles([
    ROLES.COORDINATOR,
    ROLES.HOD,
    ROLES.FACULTY,
    ROLES.LAB_INCHARGE,
    ROLES.STUDENT
  ]),
  (req, res) => {
    return sendSuccess(res, 200, { user: req.user });
  }
);

module.exports = {
  router,
  ROLE_REDIRECTS
};
