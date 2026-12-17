const express = require('express');
const masterDataQueries = require('../engines/e3/masterDataQueries');
const priorityEngine = require('../engines/e2/priorityEngine');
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
const WORKING_DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];

/* -------------------- Time Slots (Read-only for all authenticated roles) -------------------- */

router.get(
  '/time-slots',
  authenticate,
  requireRoles([
    ROLES.COORDINATOR,
    ROLES.HOD,
    ROLES.FACULTY,
    ROLES.LAB_INCHARGE,
    ROLES.STUDENT
  ]),
  asyncHandler(async (_req, res) => {
    const timeSlots = await masterDataQueries.listTimeSlots();
    return sendSuccess(res, 200, { timeSlots, workingDays: WORKING_DAYS });
  })
);

/* -------------------- Faculty -------------------- */

router.get(
  '/faculty',
  authenticate,
  requireRoles([ROLES.COORDINATOR, ROLES.HOD]),
  asyncHandler(async (_req, res) => {
    const faculty = await masterDataQueries.listFaculty();
    return sendSuccess(res, 200, { faculty });
  })
);

router.post(
  '/faculty',
  authenticate,
  requireRoles([ROLES.COORDINATOR]),
  asyncHandler(async (req, res) => {
    const { name, email, department } = req.body || {};
    if (!isNonEmptyString(name) || !isValidEmail(email) || !isNonEmptyString(department)) {
      return sendError(
        res,
        400,
        'VALIDATION_ERROR',
        'Faculty name, valid email, and department are required'
      );
    }

    try {
      const faculty = await masterDataQueries.createFaculty({
        name: name.trim(),
        email: email.trim().toLowerCase(),
        department: department.trim()
      });
      return sendSuccess(res, 201, { faculty });
    } catch (err) {
      const mapped = mapMysqlError(err, 'Faculty', email.trim().toLowerCase());
      if (mapped) return sendError(res, mapped.statusCode, mapped.code, mapped.message);
      throw err;
    }
  })
);

router.put(
  '/faculty/:id',
  authenticate,
  requireRoles([ROLES.COORDINATOR]),
  asyncHandler(async (req, res) => {
    const id = parsePositiveInt(req.params.id);
    if (!id) return sendError(res, 400, 'VALIDATION_ERROR', 'Invalid faculty ID');

    const { name, email, department } = req.body || {};
    if (!isNonEmptyString(name) || !isValidEmail(email) || !isNonEmptyString(department)) {
      return sendError(
        res,
        400,
        'VALIDATION_ERROR',
        'Faculty name, valid email, and department are required'
      );
    }

    try {
      const faculty = await masterDataQueries.updateFaculty(id, {
        name: name.trim(),
        email: email.trim().toLowerCase(),
        department: department.trim()
      });
      if (!faculty) return sendError(res, 404, 'NOT_FOUND', `Faculty #${id} not found`);
      return sendSuccess(res, 200, { faculty });
    } catch (err) {
      const mapped = mapMysqlError(err, 'Faculty', email.trim().toLowerCase());
      if (mapped) return sendError(res, mapped.statusCode, mapped.code, mapped.message);
      throw err;
    }
  })
);

router.delete(
  '/faculty/:id',
  authenticate,
  requireRoles([ROLES.COORDINATOR]),
  asyncHandler(async (req, res) => {
    const id = parsePositiveInt(req.params.id);
    if (!id) return sendError(res, 400, 'VALIDATION_ERROR', 'Invalid faculty ID');

    const existing = await masterDataQueries.getFacultyById(id);
    if (!existing) return sendError(res, 404, 'NOT_FOUND', `Faculty #${id} not found`);

    try {
      const result = await masterDataQueries.deleteFaculty(id);
      return sendSuccess(res, 200, result);
    } catch (err) {
      const mapped = mapMysqlError(err, 'Faculty', existing.name);
      if (mapped) return sendError(res, mapped.statusCode, mapped.code, mapped.message);
      throw err;
    }
  })
);

/* -------------------- Labs -------------------- */

router.get(
  '/labs',
  authenticate,
  requireRoles([ROLES.COORDINATOR, ROLES.HOD]),
  asyncHandler(async (_req, res) => {
    const labs = await masterDataQueries.listLabs();
    return sendSuccess(res, 200, { labs });
  })
);

router.post(
  '/labs',
  authenticate,
  requireRoles([ROLES.COORDINATOR]),
  asyncHandler(async (req, res) => {
    const { name, capacity, incharge_faculty_id } = req.body || {};
    const parsedCapacity = parsePositiveInt(capacity);
    if (!isNonEmptyString(name) || !parsedCapacity || parsedCapacity > 500) {
      return sendError(
        res,
        400,
        'VALIDATION_ERROR',
        'Lab name and positive integer capacity (1-500) are required'
      );
    }

    let inchargeId = null;
    if (incharge_faculty_id !== null && incharge_faculty_id !== undefined && incharge_faculty_id !== '') {
      inchargeId = parsePositiveInt(incharge_faculty_id);
      if (!inchargeId) {
        return sendError(res, 400, 'VALIDATION_ERROR', 'Invalid incharge_faculty_id');
      }
      const fac = await masterDataQueries.getFacultyById(inchargeId);
      if (!fac) {
        return sendError(res, 400, 'VALIDATION_ERROR', `Faculty #${inchargeId} does not exist`);
      }
    }

    try {
      const lab = await masterDataQueries.createLab({
        name: name.trim(),
        capacity: parsedCapacity,
        incharge_faculty_id: inchargeId
      });
      return sendSuccess(res, 201, { lab });
    } catch (err) {
      const mapped = mapMysqlError(err, 'Lab', name.trim());
      if (mapped) return sendError(res, mapped.statusCode, mapped.code, mapped.message);
      throw err;
    }
  })
);

router.put(
  '/labs/:id',
  authenticate,
  requireRoles([ROLES.COORDINATOR]),
  asyncHandler(async (req, res) => {
    const id = parsePositiveInt(req.params.id);
    if (!id) return sendError(res, 400, 'VALIDATION_ERROR', 'Invalid lab ID');

    const { name, capacity, incharge_faculty_id } = req.body || {};
    const parsedCapacity = parsePositiveInt(capacity);
    if (!isNonEmptyString(name) || !parsedCapacity || parsedCapacity > 500) {
      return sendError(
        res,
        400,
        'VALIDATION_ERROR',
        'Lab name and positive integer capacity (1-500) are required'
      );
    }

    let inchargeId = null;
    if (incharge_faculty_id !== null && incharge_faculty_id !== undefined && incharge_faculty_id !== '') {
      inchargeId = parsePositiveInt(incharge_faculty_id);
      if (!inchargeId) {
        return sendError(res, 400, 'VALIDATION_ERROR', 'Invalid incharge_faculty_id');
      }
      const fac = await masterDataQueries.getFacultyById(inchargeId);
      if (!fac) {
        return sendError(res, 400, 'VALIDATION_ERROR', `Faculty #${inchargeId} does not exist`);
      }
    }

    try {
      const lab = await masterDataQueries.updateLab(id, {
        name: name.trim(),
        capacity: parsedCapacity,
        incharge_faculty_id: inchargeId
      });
      if (!lab) return sendError(res, 404, 'NOT_FOUND', `Lab #${id} not found`);
      return sendSuccess(res, 200, { lab });
    } catch (err) {
      const mapped = mapMysqlError(err, 'Lab', name.trim());
      if (mapped) return sendError(res, mapped.statusCode, mapped.code, mapped.message);
      throw err;
    }
  })
);

router.delete(
  '/labs/:id',
  authenticate,
  requireRoles([ROLES.COORDINATOR]),
  asyncHandler(async (req, res) => {
    const id = parsePositiveInt(req.params.id);
    if (!id) return sendError(res, 400, 'VALIDATION_ERROR', 'Invalid lab ID');

    const existing = await masterDataQueries.getLabById(id);
    if (!existing) return sendError(res, 404, 'NOT_FOUND', `Lab #${id} not found`);

    try {
      const result = await masterDataQueries.deleteLab(id);
      return sendSuccess(res, 200, result);
    } catch (err) {
      const mapped = mapMysqlError(err, 'Lab', existing.name);
      if (mapped) return sendError(res, mapped.statusCode, mapped.code, mapped.message);
      throw err;
    }
  })
);

/* -------------------- Batches -------------------- */

router.get(
  '/batches',
  authenticate,
  requireRoles([ROLES.COORDINATOR, ROLES.HOD]),
  asyncHandler(async (_req, res) => {
    const batches = await masterDataQueries.listBatches();
    return sendSuccess(res, 200, { batches });
  })
);

router.post(
  '/batches',
  authenticate,
  requireRoles([ROLES.COORDINATOR]),
  asyncHandler(async (req, res) => {
    const { name, strength, year } = req.body || {};
    const parsedStrength = parsePositiveInt(strength);
    const parsedYear = parsePositiveInt(year);
    if (!isNonEmptyString(name) || !parsedStrength || parsedStrength > 500 || !parsedYear || parsedYear > 6) {
      return sendError(
        res,
        400,
        'VALIDATION_ERROR',
        'Batch name, strength (1-500), and year (1-6) are required'
      );
    }

    try {
      const batch = await masterDataQueries.createBatch({
        name: name.trim(),
        strength: parsedStrength,
        year: parsedYear
      });
      return sendSuccess(res, 201, { batch });
    } catch (err) {
      const mapped = mapMysqlError(err, 'Batch', name.trim());
      if (mapped) return sendError(res, mapped.statusCode, mapped.code, mapped.message);
      throw err;
    }
  })
);

router.put(
  '/batches/:id',
  authenticate,
  requireRoles([ROLES.COORDINATOR]),
  asyncHandler(async (req, res) => {
    const id = parsePositiveInt(req.params.id);
    if (!id) return sendError(res, 400, 'VALIDATION_ERROR', 'Invalid batch ID');

    const { name, strength, year } = req.body || {};
    const parsedStrength = parsePositiveInt(strength);
    const parsedYear = parsePositiveInt(year);
    if (!isNonEmptyString(name) || !parsedStrength || parsedStrength > 500 || !parsedYear || parsedYear > 6) {
      return sendError(
        res,
        400,
        'VALIDATION_ERROR',
        'Batch name, strength (1-500), and year (1-6) are required'
      );
    }

    try {
      const batch = await masterDataQueries.updateBatch(id, {
        name: name.trim(),
        strength: parsedStrength,
        year: parsedYear
      });
      if (!batch) return sendError(res, 404, 'NOT_FOUND', `Batch #${id} not found`);
      return sendSuccess(res, 200, { batch });
    } catch (err) {
      const mapped = mapMysqlError(err, 'Batch', name.trim());
      if (mapped) return sendError(res, mapped.statusCode, mapped.code, mapped.message);
      throw err;
    }
  })
);

router.delete(
  '/batches/:id',
  authenticate,
  requireRoles([ROLES.COORDINATOR]),
  asyncHandler(async (req, res) => {
    const id = parsePositiveInt(req.params.id);
    if (!id) return sendError(res, 400, 'VALIDATION_ERROR', 'Invalid batch ID');

    const existing = await masterDataQueries.getBatchById(id);
    if (!existing) return sendError(res, 404, 'NOT_FOUND', `Batch #${id} not found`);

    try {
      const result = await masterDataQueries.deleteBatch(id);
      return sendSuccess(res, 200, result);
    } catch (err) {
      const mapped = mapMysqlError(err, 'Batch', existing.name);
      if (mapped) return sendError(res, mapped.statusCode, mapped.code, mapped.message);
      throw err;
    }
  })
);

/* -------------------- Subjects -------------------- */

router.get(
  '/subjects',
  authenticate,
  requireRoles([ROLES.COORDINATOR, ROLES.HOD]),
  asyncHandler(async (_req, res) => {
    const subjects = await masterDataQueries.listSubjects();
    return sendSuccess(res, 200, { subjects });
  })
);

router.post(
  '/subjects',
  authenticate,
  requireRoles([ROLES.COORDINATOR]),
  asyncHandler(async (req, res) => {
    const { code, name } = req.body || {};
    if (!isNonEmptyString(code) || !isNonEmptyString(name)) {
      return sendError(res, 400, 'VALIDATION_ERROR', 'Subject code and name are required');
    }

    try {
      const subject = await masterDataQueries.createSubject({
        code: code.trim().toUpperCase(),
        name: name.trim()
      });
      return sendSuccess(res, 201, { subject });
    } catch (err) {
      const mapped = mapMysqlError(err, 'Subject', code.trim().toUpperCase());
      if (mapped) return sendError(res, mapped.statusCode, mapped.code, mapped.message);
      throw err;
    }
  })
);

router.put(
  '/subjects/:id',
  authenticate,
  requireRoles([ROLES.COORDINATOR]),
  asyncHandler(async (req, res) => {
    const id = parsePositiveInt(req.params.id);
    if (!id) return sendError(res, 400, 'VALIDATION_ERROR', 'Invalid subject ID');

    const { code, name } = req.body || {};
    if (!isNonEmptyString(code) || !isNonEmptyString(name)) {
      return sendError(res, 400, 'VALIDATION_ERROR', 'Subject code and name are required');
    }

    try {
      const subject = await masterDataQueries.updateSubject(id, {
        code: code.trim().toUpperCase(),
        name: name.trim()
      });
      if (!subject) return sendError(res, 404, 'NOT_FOUND', `Subject #${id} not found`);
      return sendSuccess(res, 200, { subject });
    } catch (err) {
      const mapped = mapMysqlError(err, 'Subject', code.trim().toUpperCase());
      if (mapped) return sendError(res, mapped.statusCode, mapped.code, mapped.message);
      throw err;
    }
  })
);

router.delete(
  '/subjects/:id',
  authenticate,
  requireRoles([ROLES.COORDINATOR]),
  asyncHandler(async (req, res) => {
    const id = parsePositiveInt(req.params.id);
    if (!id) return sendError(res, 400, 'VALIDATION_ERROR', 'Invalid subject ID');

    const existing = await masterDataQueries.getSubjectById(id);
    if (!existing) return sendError(res, 404, 'NOT_FOUND', `Subject #${id} not found`);

    try {
      const result = await masterDataQueries.deleteSubject(id);
      return sendSuccess(res, 200, result);
    } catch (err) {
      const mapped = mapMysqlError(err, 'Subject', existing.code);
      if (mapped) return sendError(res, mapped.statusCode, mapped.code, mapped.message);
      throw err;
    }
  })
);

/* -------------------- Faculty-Subject Mappings -------------------- */

router.get(
  '/faculty-subjects',
  authenticate,
  requireRoles([ROLES.COORDINATOR, ROLES.HOD]),
  asyncHandler(async (_req, res) => {
    const mappings = await masterDataQueries.listFacultySubjects();
    return sendSuccess(res, 200, { mappings });
  })
);

router.post(
  '/faculty-subjects',
  authenticate,
  requireRoles([ROLES.COORDINATOR]),
  asyncHandler(async (req, res) => {
    const facultyId = parsePositiveInt(req.body && req.body.faculty_id);
    const subjectId = parsePositiveInt(req.body && req.body.subject_id);
    if (!facultyId || !subjectId) {
      return sendError(
        res,
        400,
        'VALIDATION_ERROR',
        'Valid faculty_id and subject_id are required'
      );
    }

    const [faculty, subject] = await Promise.all([
      masterDataQueries.getFacultyById(facultyId),
      masterDataQueries.getSubjectById(subjectId)
    ]);
    if (!faculty || !subject) {
      return sendError(res, 400, 'VALIDATION_ERROR', 'Faculty or subject does not exist');
    }

    try {
      const mapping = await masterDataQueries.addFacultySubject(facultyId, subjectId);
      return sendSuccess(res, 201, { mapping });
    } catch (err) {
      const mapped = mapMysqlError(
        err,
        'Faculty-Subject mapping',
        `${faculty.name} - ${subject.code}`
      );
      if (mapped) return sendError(res, mapped.statusCode, mapped.code, mapped.message);
      throw err;
    }
  })
);

router.put(
  '/faculty-subjects/:facultyId',
  authenticate,
  requireRoles([ROLES.COORDINATOR]),
  asyncHandler(async (req, res) => {
    const facultyId = parsePositiveInt(req.params.facultyId);
    if (!facultyId) return sendError(res, 400, 'VALIDATION_ERROR', 'Invalid facultyId');

    const faculty = await masterDataQueries.getFacultyById(facultyId);
    if (!faculty) return sendError(res, 404, 'NOT_FOUND', `Faculty #${facultyId} not found`);

    const subjectIds = Array.isArray(req.body && req.body.subject_ids) ? req.body.subject_ids : null;
    if (!subjectIds) {
      return sendError(res, 400, 'VALIDATION_ERROR', 'subject_ids array is required');
    }

    const parsedIds = [];
    for (const rawId of subjectIds) {
      const sid = parsePositiveInt(rawId);
      if (!sid) {
        return sendError(res, 400, 'VALIDATION_ERROR', 'All subject_ids must be positive integers');
      }
      const subj = await masterDataQueries.getSubjectById(sid);
      if (!subj) {
        return sendError(res, 400, 'VALIDATION_ERROR', `Subject #${sid} does not exist`);
      }
      parsedIds.push(sid);
    }

    const mappings = await masterDataQueries.replaceFacultySubjects(facultyId, parsedIds);
    return sendSuccess(res, 200, { mappings });
  })
);

router.delete(
  '/faculty-subjects/:facultyId/:subjectId',
  authenticate,
  requireRoles([ROLES.COORDINATOR]),
  asyncHandler(async (req, res) => {
    const facultyId = parsePositiveInt(req.params.facultyId);
    const subjectId = parsePositiveInt(req.params.subjectId);
    if (!facultyId || !subjectId) {
      return sendError(res, 400, 'VALIDATION_ERROR', 'Invalid facultyId or subjectId');
    }

    const result = await masterDataQueries.removeFacultySubject(facultyId, subjectId);
    if (!result.deleted) {
      return sendError(res, 404, 'NOT_FOUND', 'Faculty-subject mapping not found');
    }
    return sendSuccess(res, 200, result);
  })
);

/* -------------------- Lab Sessions -------------------- */

router.get(
  '/lab-sessions',
  authenticate,
  requireRoles([ROLES.COORDINATOR, ROLES.HOD]),
  asyncHandler(async (_req, res) => {
    const labSessions = await masterDataQueries.listLabSessions();
    return sendSuccess(res, 200, { labSessions });
  })
);

router.post(
  '/lab-sessions',
  authenticate,
  requireRoles([ROLES.COORDINATOR]),
  asyncHandler(async (req, res) => {
    const subjectId = parsePositiveInt(req.body && req.body.subject_id);
    const batchId = parsePositiveInt(req.body && req.body.batch_id);
    const sessionsPerWeek = parsePositiveInt(req.body && req.body.sessions_per_week);
    const rawPriority = req.body ? req.body.priority : undefined;

    if (!subjectId || !batchId || !sessionsPerWeek || sessionsPerWeek > 10) {
      return sendError(
        res,
        400,
        'VALIDATION_ERROR',
        'Valid subject_id, batch_id, and sessions_per_week (1-10) are required'
      );
    }

    if (rawPriority === null || rawPriority === undefined || rawPriority === '') {
      return sendError(
        res,
        400,
        'VALIDATION_ERROR',
        'Priority is required and must be a positive integer'
      );
    }

    const [subject, batch, existingSessions] = await Promise.all([
      masterDataQueries.getSubjectById(subjectId),
      masterDataQueries.getBatchById(batchId),
      masterDataQueries.listLabSessions()
    ]);

    if (!subject) return sendError(res, 400, 'VALIDATION_ERROR', `Subject #${subjectId} does not exist`);
    if (!batch) return sendError(res, 400, 'VALIDATION_ERROR', `Batch #${batchId} does not exist`);

    const priorityCheck = priorityEngine.validateUniquePriority('LAB', rawPriority, existingSessions, null);
    if (!priorityCheck.valid) {
      const status = priorityCheck.error.code === 'DUPLICATE_PRIORITY' ? 409 : 400;
      return sendError(
        res,
        status,
        priorityCheck.error.code,
        priorityCheck.error.message,
        priorityCheck.error.details
      );
    }

    const labSession = await masterDataQueries.createLabSession({
      subject_id: subjectId,
      batch_id: batchId,
      sessions_per_week: sessionsPerWeek,
      priority: Number(rawPriority)
    });
    return sendSuccess(res, 201, { labSession });
  })
);

router.put(
  '/lab-sessions/:id',
  authenticate,
  requireRoles([ROLES.COORDINATOR]),
  asyncHandler(async (req, res) => {
    const id = parsePositiveInt(req.params.id);
    if (!id) return sendError(res, 400, 'VALIDATION_ERROR', 'Invalid lab session ID');

    const existing = await masterDataQueries.getLabSessionById(id);
    if (!existing) return sendError(res, 404, 'NOT_FOUND', `Lab session #${id} not found`);

    const subjectId = parsePositiveInt(req.body && req.body.subject_id);
    const batchId = parsePositiveInt(req.body && req.body.batch_id);
    const sessionsPerWeek = parsePositiveInt(req.body && req.body.sessions_per_week);
    const rawPriority = req.body ? req.body.priority : undefined;

    if (!subjectId || !batchId || !sessionsPerWeek || sessionsPerWeek > 10) {
      return sendError(
        res,
        400,
        'VALIDATION_ERROR',
        'Valid subject_id, batch_id, and sessions_per_week (1-10) are required'
      );
    }

    if (rawPriority === null || rawPriority === undefined || rawPriority === '') {
      return sendError(
        res,
        400,
        'VALIDATION_ERROR',
        'Priority is required and must be a positive integer'
      );
    }

    const [subject, batch, existingSessions] = await Promise.all([
      masterDataQueries.getSubjectById(subjectId),
      masterDataQueries.getBatchById(batchId),
      masterDataQueries.listLabSessions()
    ]);

    if (!subject) return sendError(res, 400, 'VALIDATION_ERROR', `Subject #${subjectId} does not exist`);
    if (!batch) return sendError(res, 400, 'VALIDATION_ERROR', `Batch #${batchId} does not exist`);

    const priorityCheck = priorityEngine.validateUniquePriority('LAB', rawPriority, existingSessions, id);
    if (!priorityCheck.valid) {
      const status = priorityCheck.error.code === 'DUPLICATE_PRIORITY' ? 409 : 400;
      return sendError(
        res,
        status,
        priorityCheck.error.code,
        priorityCheck.error.message,
        priorityCheck.error.details
      );
    }

    const labSession = await masterDataQueries.updateLabSession(id, {
      subject_id: subjectId,
      batch_id: batchId,
      sessions_per_week: sessionsPerWeek,
      priority: Number(rawPriority)
    });
    return sendSuccess(res, 200, { labSession });
  })
);

router.delete(
  '/lab-sessions/:id',
  authenticate,
  requireRoles([ROLES.COORDINATOR]),
  asyncHandler(async (req, res) => {
    const id = parsePositiveInt(req.params.id);
    if (!id) return sendError(res, 400, 'VALIDATION_ERROR', 'Invalid lab session ID');

    const existing = await masterDataQueries.getLabSessionById(id);
    if (!existing) return sendError(res, 404, 'NOT_FOUND', `Lab session #${id} not found`);

    const result = await masterDataQueries.deleteLabSession(id);
    return sendSuccess(res, 200, result);
  })
);

/* -------------------- Exams -------------------- */

router.get(
  '/exams',
  authenticate,
  requireRoles([ROLES.COORDINATOR, ROLES.HOD]),
  asyncHandler(async (_req, res) => {
    const exams = await masterDataQueries.listExams();
    return sendSuccess(res, 200, { exams });
  })
);

router.post(
  '/exams',
  authenticate,
  requireRoles([ROLES.COORDINATOR]),
  asyncHandler(async (req, res) => {
    const subjectId = parsePositiveInt(req.body && req.body.subject_id);
    const batchId = parsePositiveInt(req.body && req.body.batch_id);
    const rawPriority = req.body ? req.body.priority : undefined;

    if (!subjectId || !batchId) {
      return sendError(res, 400, 'VALIDATION_ERROR', 'Valid subject_id and batch_id are required');
    }

    if (rawPriority === null || rawPriority === undefined || rawPriority === '') {
      return sendError(
        res,
        400,
        'VALIDATION_ERROR',
        'Priority is required and must be a positive integer'
      );
    }

    const [subject, batch, existingExams] = await Promise.all([
      masterDataQueries.getSubjectById(subjectId),
      masterDataQueries.getBatchById(batchId),
      masterDataQueries.listExams()
    ]);

    if (!subject) return sendError(res, 400, 'VALIDATION_ERROR', `Subject #${subjectId} does not exist`);
    if (!batch) return sendError(res, 400, 'VALIDATION_ERROR', `Batch #${batchId} does not exist`);

    const priorityCheck = priorityEngine.validateUniquePriority('EXAM', rawPriority, existingExams, null);
    if (!priorityCheck.valid) {
      const status = priorityCheck.error.code === 'DUPLICATE_PRIORITY' ? 409 : 400;
      return sendError(
        res,
        status,
        priorityCheck.error.code,
        priorityCheck.error.message,
        priorityCheck.error.details
      );
    }

    const exam = await masterDataQueries.createExam({
      subject_id: subjectId,
      batch_id: batchId,
      priority: Number(rawPriority)
    });
    return sendSuccess(res, 201, { exam });
  })
);

router.put(
  '/exams/:id',
  authenticate,
  requireRoles([ROLES.COORDINATOR]),
  asyncHandler(async (req, res) => {
    const id = parsePositiveInt(req.params.id);
    if (!id) return sendError(res, 400, 'VALIDATION_ERROR', 'Invalid exam ID');

    const existing = await masterDataQueries.getExamById(id);
    if (!existing) return sendError(res, 404, 'NOT_FOUND', `Exam #${id} not found`);

    const subjectId = parsePositiveInt(req.body && req.body.subject_id);
    const batchId = parsePositiveInt(req.body && req.body.batch_id);
    const rawPriority = req.body ? req.body.priority : undefined;

    if (!subjectId || !batchId) {
      return sendError(res, 400, 'VALIDATION_ERROR', 'Valid subject_id and batch_id are required');
    }

    if (rawPriority === null || rawPriority === undefined || rawPriority === '') {
      return sendError(
        res,
        400,
        'VALIDATION_ERROR',
        'Priority is required and must be a positive integer'
      );
    }

    const [subject, batch, existingExams] = await Promise.all([
      masterDataQueries.getSubjectById(subjectId),
      masterDataQueries.getBatchById(batchId),
      masterDataQueries.listExams()
    ]);

    if (!subject) return sendError(res, 400, 'VALIDATION_ERROR', `Subject #${subjectId} does not exist`);
    if (!batch) return sendError(res, 400, 'VALIDATION_ERROR', `Batch #${batchId} does not exist`);

    const priorityCheck = priorityEngine.validateUniquePriority('EXAM', rawPriority, existingExams, id);
    if (!priorityCheck.valid) {
      const status = priorityCheck.error.code === 'DUPLICATE_PRIORITY' ? 409 : 400;
      return sendError(
        res,
        status,
        priorityCheck.error.code,
        priorityCheck.error.message,
        priorityCheck.error.details
      );
    }

    const exam = await masterDataQueries.updateExam(id, {
      subject_id: subjectId,
      batch_id: batchId,
      priority: Number(rawPriority)
    });
    return sendSuccess(res, 200, { exam });
  })
);

router.delete(
  '/exams/:id',
  authenticate,
  requireRoles([ROLES.COORDINATOR]),
  asyncHandler(async (req, res) => {
    const id = parsePositiveInt(req.params.id);
    if (!id) return sendError(res, 400, 'VALIDATION_ERROR', 'Invalid exam ID');

    const existing = await masterDataQueries.getExamById(id);
    if (!existing) return sendError(res, 404, 'NOT_FOUND', `Exam #${id} not found`);

    const result = await masterDataQueries.deleteExam(id);
    return sendSuccess(res, 200, result);
  })
);

module.exports = router;
