const { getPool, withTransaction } = require('./db');
const masterDataQueries = require('./masterDataQueries');
const availabilityQueries = require('./availabilityQueries');

const WORKING_DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];

/**
 * Gets a single timetable version by type and status, including creator/approver names.
 */
async function getTimetableVersion(type, status) {
  const [rows] = await getPool().query(
    `SELECT tv.id, tv.type, tv.status, tv.generated_by, gen.name AS generated_by_name,
            tv.generated_at, tv.approved_by, app.name AS approved_by_name,
            tv.approved_at, tv.lab_version_id
     FROM timetable_versions tv
     INNER JOIN users gen ON gen.id = tv.generated_by
     LEFT JOIN users app ON app.id = tv.approved_by
     WHERE tv.type = ? AND tv.status = ?
     ORDER BY tv.id DESC
     LIMIT 1`,
    [type, status]
  );
  return rows[0] || null;
}

/**
 * Gets a single timetable version by ID.
 */
async function getTimetableVersionById(versionId) {
  const [rows] = await getPool().query(
    `SELECT tv.id, tv.type, tv.status, tv.generated_by, gen.name AS generated_by_name,
            tv.generated_at, tv.approved_by, app.name AS approved_by_name,
            tv.approved_at, tv.lab_version_id
     FROM timetable_versions tv
     INNER JOIN users gen ON gen.id = tv.generated_by
     LEFT JOIN users app ON app.id = tv.approved_by
     WHERE tv.id = ?
     LIMIT 1`,
    [versionId]
  );
  return rows[0] || null;
}

/**
 * Gets lab timetable entries for a version with optional filters.
 */
async function getLabTimetableEntries(versionId, filters = {}) {
  const params = [versionId];
  let whereExtra = '';

  if (filters.batchId) {
    whereExtra += ' AND lte.batch_id = ?';
    params.push(Number(filters.batchId));
  }
  if (filters.facultyId) {
    whereExtra += ' AND lte.faculty_id = ?';
    params.push(Number(filters.facultyId));
  }
  if (filters.labId) {
    whereExtra += ' AND lte.lab_id = ?';
    params.push(Number(filters.labId));
  }

  const [rows] = await getPool().query(
    `SELECT lte.id, lte.version_id, lte.day, lte.slot_id,
            ts.label AS slot_label, ts.start_time, ts.end_time,
            lte.lab_id, l.name AS lab_name,
            lte.faculty_id, f.name AS faculty_name,
            lte.batch_id, b.name AS batch_name,
            lte.subject_id, s.code AS subject_code, s.name AS subject_name
     FROM lab_timetable_entries lte
     INNER JOIN time_slots ts ON ts.id = lte.slot_id
     INNER JOIN labs l ON l.id = lte.lab_id
     INNER JOIN faculty f ON f.id = lte.faculty_id
     INNER JOIN batches b ON b.id = lte.batch_id
     INNER JOIN subjects s ON s.id = lte.subject_id
     WHERE lte.version_id = ?${whereExtra}
     ORDER BY FIELD(lte.day, 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'),
              ts.start_time ASC, l.name ASC`,
    params
  );
  return rows;
}

/**
 * Gets exam timetable entries for a version with optional filters.
 */
async function getExamTimetableEntries(versionId, filters = {}) {
  const params = [versionId];
  let whereExtra = '';

  if (filters.batchId) {
    whereExtra += ' AND ete.batch_id = ?';
    params.push(Number(filters.batchId));
  }
  if (filters.facultyId) {
    whereExtra += ' AND ete.examiner_id = ?';
    params.push(Number(filters.facultyId));
  }
  if (filters.labId) {
    whereExtra += ' AND ete.lab_id = ?';
    params.push(Number(filters.labId));
  }

  const [rows] = await getPool().query(
    `SELECT ete.id, ete.version_id, ete.exam_date, ete.slot_id,
            ts.label AS slot_label, ts.start_time, ts.end_time,
            ete.lab_id, l.name AS lab_name,
            ete.examiner_id, f.name AS examiner_name,
            ete.batch_id, b.name AS batch_name,
            ete.subject_id, s.code AS subject_code, s.name AS subject_name
     FROM exam_timetable_entries ete
     INNER JOIN time_slots ts ON ts.id = ete.slot_id
     INNER JOIN labs l ON l.id = ete.lab_id
     INNER JOIN faculty f ON f.id = ete.examiner_id
     INNER JOIN batches b ON b.id = ete.batch_id
     INNER JOIN subjects s ON s.id = ete.subject_id
     WHERE ete.version_id = ?${whereExtra}
     ORDER BY ete.exam_date ASC, ts.start_time ASC, l.name ASC`,
    params
  );
  return rows;
}

/**
 * Gathers all master data, availability, settings, and reference lab schedule for E2 & E1.
 */
async function getSchedulingContext(type) {
  const [
    items,
    labs,
    batches,
    subjects,
    faculty,
    facultySubjects,
    timeSlots,
    availability,
    settings
  ] = await Promise.all([
    type === 'LAB' ? masterDataQueries.listLabSessions() : masterDataQueries.listExams(),
    masterDataQueries.listLabs(),
    masterDataQueries.listBatches(),
    masterDataQueries.listSubjects(),
    masterDataQueries.listFaculty(),
    masterDataQueries.listFacultySubjects(),
    masterDataQueries.listTimeSlots(),
    type === 'LAB'
      ? availabilityQueries.getAllLabAvailability()
      : availabilityQueries.getAllExamAvailability(),
    masterDataQueries.getSettings()
  ]);

  let referenceLabVersion = null;
  let referenceLabEntries = [];

  if (type === 'EXAM') {
    referenceLabVersion =
      (await getTimetableVersion('LAB', 'APPROVED')) ||
      (await getTimetableVersion('LAB', 'DRAFT'));

    if (referenceLabVersion) {
      referenceLabEntries = await getLabTimetableEntries(referenceLabVersion.id);
    }
  }

  return {
    items,
    labs,
    batches,
    subjects,
    faculty,
    facultySubjects,
    timeSlots,
    workingDays: WORKING_DAYS,
    availability,
    settings,
    referenceLabVersion,
    referenceLabEntries
  };
}

/**
 * Atomically saves a generated timetable as DRAFT in one MySQL transaction.
 * Replaces any existing DRAFT of the same type; leaves APPROVED untouched.
 */
async function saveGeneratedSchedule(payload) {
  const {
    type,
    generatedBy,
    labVersionId = null,
    entries = [],
    closeExamAvailability = false,
    testFailAfterInsert = false
  } = payload;

  const newVersionId = await withTransaction(async (conn) => {
    // Replace existing DRAFT of the same type (entries cascade delete)
    await conn.query(
      "DELETE FROM timetable_versions WHERE type = ? AND status = 'DRAFT'",
      [type]
    );

    const [versionResult] = await conn.query(
      `INSERT INTO timetable_versions (type, status, generated_by, generated_at, lab_version_id)
       VALUES (?, 'DRAFT', ?, NOW(), ?)`,
      [type, generatedBy, labVersionId]
    );

    const versionId = versionResult.insertId;

    if (entries.length > 0) {
      if (type === 'LAB') {
        const values = entries.map((e) => [
          versionId,
          e.day,
          e.slot_id,
          e.lab_id,
          e.faculty_id,
          e.batch_id,
          e.subject_id
        ]);
        await conn.query(
          `INSERT INTO lab_timetable_entries
           (version_id, day, slot_id, lab_id, faculty_id, batch_id, subject_id)
           VALUES ?`,
          [values]
        );
      } else {
        const values = entries.map((e) => [
          versionId,
          e.exam_date,
          e.slot_id,
          e.lab_id,
          e.examiner_id,
          e.batch_id,
          e.subject_id
        ]);
        await conn.query(
          `INSERT INTO exam_timetable_entries
           (version_id, exam_date, slot_id, lab_id, examiner_id, batch_id, subject_id)
           VALUES ?`,
          [values]
        );
      }
    }

    if (testFailAfterInsert) {
      throw new Error('Forced DB failure after schedule insert for rollback test');
    }

    if (closeExamAvailability) {
      await masterDataQueries.updateSettings(
        { exam_availability_status: 'CLOSED' },
        conn
      );
    }

    return versionId;
  });

  const version = await getTimetableVersionById(newVersionId);
  return {
    version,
    entriesCount: entries.length
  };
}

/**
 * Approves a DRAFT timetable version in one transaction, archiving any prior APPROVED version of same type.
 */
async function approveVersion(versionId, approvedBy) {
  await withTransaction(async (conn) => {
    const [rows] = await conn.query(
      'SELECT id, type, status FROM timetable_versions WHERE id = ? FOR UPDATE',
      [versionId]
    );

    const target = rows[0];
    if (!target) {
      const err = new Error('Timetable version not found');
      err.statusCode = 404;
      err.code = 'NOT_FOUND';
      throw err;
    }

    if (target.status !== 'DRAFT') {
      const err = new Error(`Only a DRAFT timetable can be approved (current status: ${target.status})`);
      err.statusCode = 409;
      err.code = 'INVALID_VERSION_STATUS';
      throw err;
    }

    await conn.query(
      "UPDATE timetable_versions SET status = 'ARCHIVED' WHERE type = ? AND status = 'APPROVED'",
      [target.type]
    );

    await conn.query(
      "UPDATE timetable_versions SET status = 'APPROVED', approved_by = ?, approved_at = NOW() WHERE id = ?",
      [approvedBy, versionId]
    );
  });

  return getTimetableVersionById(versionId);
}

module.exports = {
  getSchedulingContext,
  saveGeneratedSchedule,
  approveVersion,
  getTimetableVersion,
  getTimetableVersionById,
  getLabTimetableEntries,
  getExamTimetableEntries
};
