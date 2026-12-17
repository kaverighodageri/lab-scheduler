const express = require('express');
const masterDataQueries = require('../engines/e3/masterDataQueries');
const priorityEngine = require('../engines/e2/priorityEngine');
const { sendSuccess, sendError, asyncHandler } = require('../engines/e4/responseHelper');
const { isValidIsoDate } = require('../engines/e4/validationHelper');
const { authenticate } = require('../middleware/authMiddleware');
const { ROLES, requireRoles } = require('../middleware/roleMiddleware');

const router = express.Router();

router.use(authenticate, requireRoles([ROLES.COORDINATOR]));

router.get(
  '/',
  asyncHandler(async (_req, res) => {
    const settings = await masterDataQueries.getSettings();
    return sendSuccess(res, 200, { settings });
  })
);

router.put(
  '/',
  asyncHandler(async (req, res) => {
    const current = await masterDataQueries.getSettings();
    const body = req.body || {};

    const exam_start_date =
      body.exam_start_date !== undefined ? body.exam_start_date : current.exam_start_date;
    const exam_end_date =
      body.exam_end_date !== undefined ? body.exam_end_date : current.exam_end_date;
    const exam_availability_status =
      body.exam_availability_status !== undefined
        ? body.exam_availability_status
        : current.exam_availability_status;

    if (!isValidIsoDate(exam_start_date) || !isValidIsoDate(exam_end_date)) {
      return sendError(
        res,
        400,
        'VALIDATION_ERROR',
        'exam_start_date and exam_end_date must be valid YYYY-MM-DD dates'
      );
    }

    if (exam_end_date < exam_start_date) {
      return sendError(
        res,
        400,
        'VALIDATION_ERROR',
        'exam_end_date must be on or after exam_start_date'
      );
    }

    const weekdays = priorityEngine.getExamWeekdays(exam_start_date, exam_end_date);
    if (weekdays.length === 0) {
      return sendError(
        res,
        400,
        'VALIDATION_ERROR',
        'Exam period must contain at least one weekday (Monday-Friday)'
      );
    }

    if (!['OPEN', 'CLOSED'].includes(exam_availability_status)) {
      return sendError(
        res,
        400,
        'VALIDATION_ERROR',
        'exam_availability_status must be OPEN or CLOSED'
      );
    }

    const settings = await masterDataQueries.updateSettings({
      exam_start_date,
      exam_end_date,
      exam_availability_status
    });
    return sendSuccess(res, 200, { settings });
  })
);

module.exports = router;
