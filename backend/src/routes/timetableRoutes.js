const express = require('express');
const timetableQueries = require('../engines/e3/timetableQueries');
const priorityEngine = require('../engines/e2/priorityEngine');
const cspEngine = require('../engines/e1/cspEngine');
const { sendSuccess, sendError, asyncHandler } = require('../engines/e4/responseHelper');
const { parsePositiveInt } = require('../engines/e4/validationHelper');
const { authenticate } = require('../middleware/authMiddleware');
const { ROLES, requireRoles } = require('../middleware/roleMiddleware');

const router = express.Router();

function buildFilterMetadata(entries, type) {
  const batchMap = new Map();
  const labMap = new Map();
  const facultyMap = new Map();

  for (const e of entries) {
    if (!batchMap.has(e.batch_id)) {
      batchMap.set(e.batch_id, { id: e.batch_id, name: e.batch_name });
    }
    if (!labMap.has(e.lab_id)) {
      labMap.set(e.lab_id, { id: e.lab_id, name: e.lab_name });
    }
    const facId = type === 'LAB' ? e.faculty_id : e.examiner_id;
    const facName = type === 'LAB' ? e.faculty_name : e.examiner_name;
    if (!facultyMap.has(facId)) {
      facultyMap.set(facId, { id: facId, name: facName });
    }
  }

  return {
    batches: [...batchMap.values()].sort((a, b) => a.name.localeCompare(b.name)),
    labs: [...labMap.values()].sort((a, b) => a.name.localeCompare(b.name)),
    faculty: [...facultyMap.values()].sort((a, b) => a.name.localeCompare(b.name))
  };
}

/* -------------------- Generate Lab Timetable (Coordinator only) -------------------- */

router.post(
  '/lab/generate',
  authenticate,
  requireRoles([ROLES.COORDINATOR]),
  asyncHandler(async (req, res) => {
    const context = await timetableQueries.getSchedulingContext('LAB');
    const validation = priorityEngine.validateAndOrderScheduleItems('LAB', context);

    if (!validation.valid) {
      return sendError(
        res,
        422,
        'VALIDATION_FAILED',
        'Validation failed before lab timetable generation',
        { errors: validation.errors }
      );
    }

    const result = cspEngine.solveSchedule('LAB', validation.queue, context);
    if (!result.solved) {
      const status = result.timedOut ? 500 : 409;
      const code = result.timedOut ? 'SOLVER_TIMEOUT' : 'SCHEDULING_CONFLICT';
      return sendError(res, status, code, result.conflictReport.message, result.conflictReport);
    }

    const saved = await timetableQueries.saveGeneratedSchedule({
      type: 'LAB',
      generatedBy: req.user.id,
      labVersionId: null,
      entries: result.entries,
      closeExamAvailability: false
    });

    return sendSuccess(res, 201, {
      version: saved.version,
      entriesCount: saved.entriesCount,
      durationMs: result.durationMs
    });
  })
);

/* -------------------- Generate Exam Timetable (Coordinator only) -------------------- */

router.post(
  '/exam/generate',
  authenticate,
  requireRoles([ROLES.COORDINATOR]),
  asyncHandler(async (req, res) => {
    const context = await timetableQueries.getSchedulingContext('EXAM');
    const validation = priorityEngine.validateAndOrderScheduleItems('EXAM', context);

    if (!validation.valid) {
      return sendError(
        res,
        422,
        'VALIDATION_FAILED',
        'Validation failed before exam timetable generation',
        { errors: validation.errors }
      );
    }

    const result = cspEngine.solveSchedule('EXAM', validation.queue, context, {
      examDates: validation.examDates
    });

    if (!result.solved) {
      const status = result.timedOut ? 500 : 409;
      const code = result.timedOut ? 'SOLVER_TIMEOUT' : 'SCHEDULING_CONFLICT';
      return sendError(res, status, code, result.conflictReport.message, result.conflictReport);
    }

    const saved = await timetableQueries.saveGeneratedSchedule({
      type: 'EXAM',
      generatedBy: req.user.id,
      labVersionId: context.referenceLabVersion.id,
      entries: result.entries,
      closeExamAvailability: true
    });

    return sendSuccess(res, 201, {
      version: saved.version,
      entriesCount: saved.entriesCount,
      durationMs: result.durationMs,
      exam_availability_status: 'CLOSED'
    });
  })
);

/* -------------------- View Lab Timetable -------------------- */

router.get(
  '/lab',
  authenticate,
  requireRoles([
    ROLES.COORDINATOR,
    ROLES.HOD,
    ROLES.FACULTY,
    ROLES.LAB_INCHARGE,
    ROLES.STUDENT
  ]),
  asyncHandler(async (req, res) => {
    const isPrivileged = req.user.role === ROLES.COORDINATOR || req.user.role === ROLES.HOD;
    const requestedVersion = String(req.query.version || '').toLowerCase();

    if (!isPrivileged && requestedVersion === 'draft') {
      return sendError(
        res,
        403,
        'FORBIDDEN',
        'Only Coordinator and HOD can view draft timetables'
      );
    }

    let version = null;
    if (isPrivileged) {
      if (requestedVersion === 'draft') {
        version = await timetableQueries.getTimetableVersion('LAB', 'DRAFT');
      } else if (requestedVersion === 'approved') {
        version = await timetableQueries.getTimetableVersion('LAB', 'APPROVED');
      } else {
        version =
          (await timetableQueries.getTimetableVersion('LAB', 'APPROVED')) ||
          (await timetableQueries.getTimetableVersion('LAB', 'DRAFT'));
      }
    } else {
      version = await timetableQueries.getTimetableVersion('LAB', 'APPROVED');
    }

    if (!version) {
      return sendSuccess(res, 200, {
        version: null,
        entries: [],
        filters: { batches: [], labs: [], faculty: [] },
        message: isPrivileged
          ? 'No lab timetable has been generated yet'
          : 'No approved schedule is available yet'
      });
    }

    const filters = {
      batchId: parsePositiveInt(req.query.batch),
      facultyId: parsePositiveInt(req.query.faculty),
      labId: parsePositiveInt(req.query.lab)
    };

    if (req.user.role === ROLES.STUDENT) {
      if (!req.user.batch_id) {
        return sendSuccess(res, 200, {
          version,
          entries: [],
          filters: { batches: [], labs: [], faculty: [] },
          message: 'Student account is not linked to a batch'
        });
      }
      filters.batchId = req.user.batch_id;
    }

    const [allVersionEntries, filteredEntries] = await Promise.all([
      req.user.role === ROLES.STUDENT
        ? timetableQueries.getLabTimetableEntries(version.id, { batchId: req.user.batch_id })
        : timetableQueries.getLabTimetableEntries(version.id, {}),
      timetableQueries.getLabTimetableEntries(version.id, filters)
    ]);

    return sendSuccess(res, 200, {
      version,
      entries: filteredEntries,
      filters: buildFilterMetadata(allVersionEntries, 'LAB'),
      message: null
    });
  })
);

/* -------------------- View Exam Timetable -------------------- */

router.get(
  '/exam',
  authenticate,
  requireRoles([
    ROLES.COORDINATOR,
    ROLES.HOD,
    ROLES.FACULTY,
    ROLES.LAB_INCHARGE,
    ROLES.STUDENT
  ]),
  asyncHandler(async (req, res) => {
    const isPrivileged = req.user.role === ROLES.COORDINATOR || req.user.role === ROLES.HOD;
    const requestedVersion = String(req.query.version || '').toLowerCase();

    if (!isPrivileged && requestedVersion === 'draft') {
      return sendError(
        res,
        403,
        'FORBIDDEN',
        'Only Coordinator and HOD can view draft timetables'
      );
    }

    let version = null;
    if (isPrivileged) {
      if (requestedVersion === 'draft') {
        version = await timetableQueries.getTimetableVersion('EXAM', 'DRAFT');
      } else if (requestedVersion === 'approved') {
        version = await timetableQueries.getTimetableVersion('EXAM', 'APPROVED');
      } else {
        version =
          (await timetableQueries.getTimetableVersion('EXAM', 'APPROVED')) ||
          (await timetableQueries.getTimetableVersion('EXAM', 'DRAFT'));
      }
    } else {
      version = await timetableQueries.getTimetableVersion('EXAM', 'APPROVED');
    }

    if (!version) {
      return sendSuccess(res, 200, {
        version: null,
        entries: [],
        filters: { batches: [], labs: [], faculty: [] },
        message: isPrivileged
          ? 'No exam timetable has been generated yet'
          : 'No approved schedule is available yet'
      });
    }

    const filters = {
      batchId: parsePositiveInt(req.query.batch),
      facultyId: parsePositiveInt(req.query.faculty),
      labId: parsePositiveInt(req.query.lab)
    };

    if (req.user.role === ROLES.STUDENT) {
      if (!req.user.batch_id) {
        return sendSuccess(res, 200, {
          version,
          entries: [],
          filters: { batches: [], labs: [], faculty: [] },
          message: 'Student account is not linked to a batch'
        });
      }
      filters.batchId = req.user.batch_id;
    }

    const [allVersionEntries, filteredEntries] = await Promise.all([
      req.user.role === ROLES.STUDENT
        ? timetableQueries.getExamTimetableEntries(version.id, { batchId: req.user.batch_id })
        : timetableQueries.getExamTimetableEntries(version.id, {}),
      timetableQueries.getExamTimetableEntries(version.id, filters)
    ]);

    return sendSuccess(res, 200, {
      version,
      entries: filteredEntries,
      filters: buildFilterMetadata(allVersionEntries, 'EXAM'),
      message: null
    });
  })
);

/* -------------------- Approve Timetable Version (HOD only) -------------------- */

router.post(
  '/:versionId/approve',
  authenticate,
  requireRoles([ROLES.HOD]),
  asyncHandler(async (req, res) => {
    const versionId = parsePositiveInt(req.params.versionId);
    if (!versionId) {
      return sendError(res, 400, 'VALIDATION_ERROR', 'Invalid versionId');
    }

    const version = await timetableQueries.approveVersion(versionId, req.user.id);
    return sendSuccess(res, 200, { version });
  })
);

module.exports = router;
