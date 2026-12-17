const express = require('express');
const reportQueries = require('../engines/e3/reportQueries');
const masterDataQueries = require('../engines/e3/masterDataQueries');
const timetableQueries = require('../engines/e3/timetableQueries');
const { sendSuccess, sendError, asyncHandler } = require('../engines/e4/responseHelper');
const { parsePositiveInt } = require('../engines/e4/validationHelper');
const { authenticate } = require('../middleware/authMiddleware');
const { ROLES, requireRoles } = require('../middleware/roleMiddleware');

const router = express.Router();

/* -------------------- Lab Utilization (HOD & Coordinator) -------------------- */

router.get(
  '/reports/utilization',
  authenticate,
  requireRoles([ROLES.HOD, ROLES.COORDINATOR]),
  asyncHandler(async (req, res) => {
    const type = String(req.query.type || 'LAB').toUpperCase() === 'EXAM' ? 'EXAM' : 'LAB';
    const requestedVersion = String(req.query.version || '').toLowerCase();

    let versionStatus = 'APPROVED';
    if (requestedVersion === 'draft') {
      versionStatus = 'DRAFT';
    } else if (!requestedVersion) {
      const approved = await timetableQueries.getTimetableVersion(type, 'APPROVED');
      if (!approved) {
        const draft = await timetableQueries.getTimetableVersion(type, 'DRAFT');
        if (draft) versionStatus = 'DRAFT';
      }
    }

    const report = await reportQueries.getLabUtilization(type, versionStatus);
    return sendSuccess(res, 200, report);
  })
);

/* -------------------- My Duties (Faculty & Lab In-charge) -------------------- */

router.get(
  '/my-duties',
  authenticate,
  requireRoles([ROLES.FACULTY, ROLES.LAB_INCHARGE]),
  asyncHandler(async (req, res) => {
    if (!req.user.faculty_id) {
      return sendError(res, 400, 'VALIDATION_ERROR', 'User account is not linked to a faculty profile');
    }
    const duties = await reportQueries.getFacultyDuties(req.user.faculty_id);
    return sendSuccess(res, 200, duties);
  })
);

/* -------------------- My Managed Labs (Lab In-charge only) -------------------- */

router.get(
  '/labs/mine',
  authenticate,
  requireRoles([ROLES.LAB_INCHARGE]),
  asyncHandler(async (req, res) => {
    if (!req.user.faculty_id) {
      return sendError(res, 400, 'VALIDATION_ERROR', 'User account is not linked to a faculty profile');
    }
    const labs = await masterDataQueries.listLabsByIncharge(req.user.faculty_id);
    return sendSuccess(res, 200, { labs });
  })
);

/* -------------------- Lab Usage Plan (Coordinator, HOD, Lab In-charge for own labs only) -------------------- */

router.get(
  '/lab-usage/:labId',
  authenticate,
  requireRoles([ROLES.COORDINATOR, ROLES.HOD, ROLES.LAB_INCHARGE]),
  asyncHandler(async (req, res) => {
    const labId = parsePositiveInt(req.params.labId);
    if (!labId) {
      return sendError(res, 400, 'VALIDATION_ERROR', 'Invalid labId');
    }

    const lab = await masterDataQueries.getLabById(labId);
    if (!lab) {
      return sendError(res, 404, 'NOT_FOUND', `Lab #${labId} not found`);
    }

    if (req.user.role === ROLES.LAB_INCHARGE) {
      if (
        !req.user.faculty_id ||
        Number(lab.incharge_faculty_id) !== Number(req.user.faculty_id)
      ) {
        return sendError(
          res,
          403,
          'FORBIDDEN',
          'You can only view the usage plan for labs you are in charge of'
        );
      }
    }

    const plan = await reportQueries.getLabUsagePlan(labId);
    const hasAnyApproved = Boolean(plan.labVersion || plan.examVersion);

    return sendSuccess(res, 200, {
      ...plan,
      message: hasAnyApproved ? null : 'No approved schedule is available yet'
    });
  })
);

module.exports = router;
