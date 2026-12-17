const express = require('express');
const availabilityQueries = require('../engines/e3/availabilityQueries');
const masterDataQueries = require('../engines/e3/masterDataQueries');
const priorityEngine = require('../engines/e2/priorityEngine');
const { sendSuccess, sendError, asyncHandler } = require('../engines/e4/responseHelper');
const {
  parsePositiveInt,
  isWorkingDay,
  isValidIsoDate
} = require('../engines/e4/validationHelper');
const { authenticate } = require('../middleware/authMiddleware');
const { ROLES, requireRoles } = require('../middleware/roleMiddleware');

const router = express.Router();

/* -------------------- Weekly Lab Availability (Coordinator & HOD read; Coordinator write) -------------------- */

router.get(
  '/lab/:facultyId',
  authenticate,
  requireRoles([ROLES.COORDINATOR, ROLES.HOD]),
  asyncHandler(async (req, res) => {
    const facultyId = parsePositiveInt(req.params.facultyId);
    if (!facultyId) {
      return sendError(res, 400, 'VALIDATION_ERROR', 'Invalid facultyId');
    }

    const faculty = await masterDataQueries.getFacultyById(facultyId);
    if (!faculty) {
      return sendError(res, 404, 'NOT_FOUND', `Faculty #${facultyId} not found`);
    }

    const slots = await availabilityQueries.getFacultyLabAvailability(facultyId);
    return sendSuccess(res, 200, { facultyId, slots });
  })
);

router.put(
  '/lab/:facultyId',
  authenticate,
  requireRoles([ROLES.COORDINATOR]),
  asyncHandler(async (req, res) => {
    const facultyId = parsePositiveInt(req.params.facultyId);
    if (!facultyId) {
      return sendError(res, 400, 'VALIDATION_ERROR', 'Invalid facultyId');
    }

    const faculty = await masterDataQueries.getFacultyById(facultyId);
    if (!faculty) {
      return sendError(res, 404, 'NOT_FOUND', `Faculty #${facultyId} not found`);
    }

    const rawSlots = req.body && req.body.slots;
    if (!Array.isArray(rawSlots)) {
      return sendError(res, 400, 'VALIDATION_ERROR', 'slots array is required');
    }

    const timeSlots = await masterDataQueries.listTimeSlots();
    const validSlotIds = new Set(timeSlots.map((s) => Number(s.id)));

    const validated = [];
    for (const entry of rawSlots) {
      const slotId = parsePositiveInt(entry && entry.slot_id);
      if (!entry || !isWorkingDay(entry.day) || !slotId || !validSlotIds.has(slotId)) {
        return sendError(
          res,
          400,
          'VALIDATION_ERROR',
          'Each availability entry must have a valid weekday (Monday-Friday) and slot_id'
        );
      }
      validated.push({ day: entry.day, slot_id: slotId });
    }

    const slots = await availabilityQueries.replaceFacultyLabAvailability(facultyId, validated);
    return sendSuccess(res, 200, { facultyId, slots });
  })
);

/* -------------------- Exam Availability (Faculty & Lab In-charge own; Coordinator overview) -------------------- */

router.get(
  '/exam/me',
  authenticate,
  requireRoles([ROLES.FACULTY, ROLES.LAB_INCHARGE]),
  asyncHandler(async (req, res) => {
    if (!req.user.faculty_id) {
      return sendError(res, 400, 'VALIDATION_ERROR', 'User account is not linked to a faculty profile');
    }

    const [settings, timeSlots, slots] = await Promise.all([
      masterDataQueries.getSettings(),
      masterDataQueries.listTimeSlots(),
      availabilityQueries.getFacultyExamAvailability(req.user.faculty_id)
    ]);

    const dates = priorityEngine.getExamWeekdays(settings.exam_start_date, settings.exam_end_date);

    return sendSuccess(res, 200, {
      exam_start_date: settings.exam_start_date,
      exam_end_date: settings.exam_end_date,
      exam_availability_status: settings.exam_availability_status,
      dates,
      timeSlots,
      slots
    });
  })
);

router.put(
  '/exam/me',
  authenticate,
  requireRoles([ROLES.FACULTY, ROLES.LAB_INCHARGE]),
  asyncHandler(async (req, res) => {
    if (!req.user.faculty_id) {
      return sendError(res, 400, 'VALIDATION_ERROR', 'User account is not linked to a faculty profile');
    }

    const settings = await masterDataQueries.getSettings();
    if (settings.exam_availability_status !== 'OPEN') {
      return sendError(res, 403, 'AVAILABILITY_CLOSED', 'Availability entry is closed');
    }

    const rawSlots = req.body && req.body.slots;
    if (!Array.isArray(rawSlots)) {
      return sendError(res, 400, 'VALIDATION_ERROR', 'slots array is required');
    }

    const [timeSlots] = await Promise.all([masterDataQueries.listTimeSlots()]);
    const validSlotIds = new Set(timeSlots.map((s) => Number(s.id)));
    const allowedDates = new Set(
      priorityEngine.getExamWeekdays(settings.exam_start_date, settings.exam_end_date)
    );

    const validated = [];
    for (const entry of rawSlots) {
      const slotId = parsePositiveInt(entry && entry.slot_id);
      const examDate = entry && entry.exam_date;
      if (
        !isValidIsoDate(examDate) ||
        !allowedDates.has(examDate) ||
        !slotId ||
        !validSlotIds.has(slotId)
      ) {
        return sendError(
          res,
          400,
          'VALIDATION_ERROR',
          'Each entry must have a valid weekday exam_date within the exam period and valid slot_id'
        );
      }
      validated.push({ exam_date: examDate, slot_id: slotId });
    }

    const slots = await availabilityQueries.replaceFacultyExamAvailability(
      req.user.faculty_id,
      validated
    );
    return sendSuccess(res, 200, { slots });
  })
);

router.get(
  '/exam',
  authenticate,
  requireRoles([ROLES.COORDINATOR]),
  asyncHandler(async (_req, res) => {
    const [settings, availability] = await Promise.all([
      masterDataQueries.getSettings(),
      availabilityQueries.getAllExamAvailability()
    ]);

    return sendSuccess(res, 200, {
      exam_start_date: settings.exam_start_date,
      exam_end_date: settings.exam_end_date,
      exam_availability_status: settings.exam_availability_status,
      availability
    });
  })
);

module.exports = router;
