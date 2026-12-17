const express = require('express');
const bcrypt = require('bcrypt');
const authQueries = require('../engines/e3/authQueries');
const masterDataQueries = require('../engines/e3/masterDataQueries');
const { sendSuccess, sendError, asyncHandler } = require('../engines/e4/responseHelper');
const {
  parsePositiveInt,
  isNonEmptyString,
  isValidEmail,
  mapMysqlError
} = require('../engines/e4/validationHelper');
const { authenticate } = require('../middleware/authMiddleware');
const { ROLES, requireRoles } = require('../middleware/roleMiddleware');

const router = express.Router();
const BCRYPT_ROUNDS = 10;
const MANAGED_ROLES = [ROLES.FACULTY, ROLES.LAB_INCHARGE, ROLES.STUDENT];
const PROTECTED_ROLES = [ROLES.COORDINATOR, ROLES.HOD];

router.use(authenticate, requireRoles([ROLES.COORDINATOR]));

router.get(
  '/',
  asyncHandler(async (_req, res) => {
    const users = await authQueries.listManagedUsers();
    return sendSuccess(res, 200, { users });
  })
);

router.post(
  '/',
  asyncHandler(async (req, res) => {
    const { name, email, password, role, faculty_id, batch_id } = req.body || {};

    if (PROTECTED_ROLES.includes(role)) {
      return sendError(
        res,
        403,
        'FORBIDDEN',
        'Coordinator cannot create COORDINATOR or HOD accounts'
      );
    }

    if (!MANAGED_ROLES.includes(role)) {
      return sendError(
        res,
        400,
        'VALIDATION_ERROR',
        'Role must be FACULTY, LAB_INCHARGE, or STUDENT'
      );
    }

    if (!isNonEmptyString(name) || !isValidEmail(email) || !isNonEmptyString(password)) {
      return sendError(
        res,
        400,
        'VALIDATION_ERROR',
        'Name, valid email, and password are required'
      );
    }

    if (password.length < 6) {
      return sendError(
        res,
        400,
        'VALIDATION_ERROR',
        'Password must be at least 6 characters long'
      );
    }

    let linkedFacultyId = null;
    let linkedBatchId = null;

    if (role === ROLES.FACULTY || role === ROLES.LAB_INCHARGE) {
      linkedFacultyId = parsePositiveInt(faculty_id);
      if (!linkedFacultyId) {
        return sendError(
          res,
          400,
          'VALIDATION_ERROR',
          'faculty_id is required for FACULTY and LAB_INCHARGE accounts'
        );
      }
      const faculty = await masterDataQueries.getFacultyById(linkedFacultyId);
      if (!faculty) {
        return sendError(res, 400, 'VALIDATION_ERROR', `Faculty #${linkedFacultyId} does not exist`);
      }
    } else if (role === ROLES.STUDENT) {
      linkedBatchId = parsePositiveInt(batch_id);
      if (!linkedBatchId) {
        return sendError(
          res,
          400,
          'VALIDATION_ERROR',
          'batch_id is required for STUDENT accounts'
        );
      }
      const batch = await masterDataQueries.getBatchById(linkedBatchId);
      if (!batch) {
        return sendError(res, 400, 'VALIDATION_ERROR', `Batch #${linkedBatchId} does not exist`);
      }
    }

    const password_hash = await bcrypt.hash(password, BCRYPT_ROUNDS);
    try {
      const user = await authQueries.createUser({
        name: name.trim(),
        email: email.trim().toLowerCase(),
        password_hash,
        role,
        faculty_id: linkedFacultyId,
        batch_id: linkedBatchId
      });
      return sendSuccess(res, 201, { user });
    } catch (err) {
      const mapped = mapMysqlError(err, 'User email', email.trim().toLowerCase());
      if (mapped) return sendError(res, mapped.statusCode, mapped.code, mapped.message);
      throw err;
    }
  })
);

router.put(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      return sendError(res, 400, 'VALIDATION_ERROR', 'Invalid user ID');
    }

    const existing = await authQueries.findUserById(id);
    if (!existing) {
      return sendError(res, 404, 'NOT_FOUND', `User #${id} not found`);
    }

    const { name, email, password, role, faculty_id, batch_id } = req.body || {};

    if (PROTECTED_ROLES.includes(existing.role) || PROTECTED_ROLES.includes(role)) {
      return sendError(
        res,
        403,
        'FORBIDDEN',
        'Coordinator cannot modify or assign COORDINATOR or HOD accounts'
      );
    }

    const targetRole = role || existing.role;
    if (!MANAGED_ROLES.includes(targetRole)) {
      return sendError(
        res,
        400,
        'VALIDATION_ERROR',
        'Role must be FACULTY, LAB_INCHARGE, or STUDENT'
      );
    }

    if (!isNonEmptyString(name) || !isValidEmail(email)) {
      return sendError(res, 400, 'VALIDATION_ERROR', 'Name and valid email are required');
    }

    let password_hash = null;
    if (password !== undefined && password !== null && String(password).length > 0) {
      if (String(password).length < 6) {
        return sendError(
          res,
          400,
          'VALIDATION_ERROR',
          'Password must be at least 6 characters long'
        );
      }
      password_hash = await bcrypt.hash(String(password), BCRYPT_ROUNDS);
    }

    let linkedFacultyId = null;
    let linkedBatchId = null;

    if (targetRole === ROLES.FACULTY || targetRole === ROLES.LAB_INCHARGE) {
      linkedFacultyId = parsePositiveInt(faculty_id);
      if (!linkedFacultyId) {
        return sendError(
          res,
          400,
          'VALIDATION_ERROR',
          'faculty_id is required for FACULTY and LAB_INCHARGE accounts'
        );
      }
      const faculty = await masterDataQueries.getFacultyById(linkedFacultyId);
      if (!faculty) {
        return sendError(res, 400, 'VALIDATION_ERROR', `Faculty #${linkedFacultyId} does not exist`);
      }
    } else if (targetRole === ROLES.STUDENT) {
      linkedBatchId = parsePositiveInt(batch_id);
      if (!linkedBatchId) {
        return sendError(
          res,
          400,
          'VALIDATION_ERROR',
          'batch_id is required for STUDENT accounts'
        );
      }
      const batch = await masterDataQueries.getBatchById(linkedBatchId);
      if (!batch) {
        return sendError(res, 400, 'VALIDATION_ERROR', `Batch #${linkedBatchId} does not exist`);
      }
    }

    try {
      const user = await authQueries.updateUser(id, {
        name: name.trim(),
        email: email.trim().toLowerCase(),
        password_hash,
        role: targetRole,
        faculty_id: linkedFacultyId,
        batch_id: linkedBatchId
      });
      return sendSuccess(res, 200, { user });
    } catch (err) {
      const mapped = mapMysqlError(err, 'User email', email.trim().toLowerCase());
      if (mapped) return sendError(res, mapped.statusCode, mapped.code, mapped.message);
      throw err;
    }
  })
);

router.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      return sendError(res, 400, 'VALIDATION_ERROR', 'Invalid user ID');
    }

    const existing = await authQueries.findUserById(id);
    if (!existing) {
      return sendError(res, 404, 'NOT_FOUND', `User #${id} not found`);
    }

    if (PROTECTED_ROLES.includes(existing.role)) {
      return sendError(
        res,
        403,
        'FORBIDDEN',
        'Coordinator cannot delete COORDINATOR or HOD accounts'
      );
    }

    try {
      const result = await authQueries.deleteUser(id);
      return sendSuccess(res, 200, result);
    } catch (err) {
      const mapped = mapMysqlError(err, 'User', existing.email);
      if (mapped) return sendError(res, mapped.statusCode, mapped.code, mapped.message);
      throw err;
    }
  })
);

module.exports = router;
