const { getPool, withTransaction } = require('./db');

/**
 * Gets weekly lab availability slots for one faculty member.
 */
async function getFacultyLabAvailability(facultyId) {
  const [rows] = await getPool().query(
    `SELECT day, slot_id
     FROM faculty_lab_availability
     WHERE faculty_id = ?
     ORDER BY FIELD(day, 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'), slot_id ASC`,
    [facultyId]
  );
  return rows;
}

/**
 * Gets weekly lab availability across all faculty members (for CSP solver).
 */
async function getAllLabAvailability() {
  const [rows] = await getPool().query(
    'SELECT faculty_id, day, slot_id FROM faculty_lab_availability'
  );
  return rows;
}

/**
 * Atomically replaces weekly lab availability for one faculty member.
 */
async function replaceFacultyLabAvailability(facultyId, slots) {
  const deduped = new Map();
  for (const s of slots || []) {
    const key = `${s.day}|${Number(s.slot_id)}`;
    deduped.set(key, [Number(facultyId), s.day, Number(s.slot_id)]);
  }

  await withTransaction(async (conn) => {
    await conn.query('DELETE FROM faculty_lab_availability WHERE faculty_id = ?', [facultyId]);
    if (deduped.size > 0) {
      await conn.query(
        'INSERT INTO faculty_lab_availability (faculty_id, day, slot_id) VALUES ?',
        [[...deduped.values()]]
      );
    }
  });

  return getFacultyLabAvailability(facultyId);
}

/**
 * Gets exam availability slots for one faculty member.
 */
async function getFacultyExamAvailability(facultyId) {
  const [rows] = await getPool().query(
    `SELECT exam_date, slot_id
     FROM faculty_exam_availability
     WHERE faculty_id = ?
     ORDER BY exam_date ASC, slot_id ASC`,
    [facultyId]
  );
  return rows;
}

/**
 * Gets exam availability across all faculty members (for coordinator overview & CSP solver).
 */
async function getAllExamAvailability() {
  const [rows] = await getPool().query(
    `SELECT fea.faculty_id, f.name AS faculty_name, fea.exam_date, fea.slot_id
     FROM faculty_exam_availability fea
     INNER JOIN faculty f ON f.id = fea.faculty_id
     ORDER BY f.name ASC, fea.exam_date ASC, fea.slot_id ASC`
  );
  return rows;
}

/**
 * Atomically replaces exam availability for one faculty member.
 */
async function replaceFacultyExamAvailability(facultyId, slots) {
  const deduped = new Map();
  for (const s of slots || []) {
    const key = `${s.exam_date}|${Number(s.slot_id)}`;
    deduped.set(key, [Number(facultyId), s.exam_date, Number(s.slot_id)]);
  }

  await withTransaction(async (conn) => {
    await conn.query('DELETE FROM faculty_exam_availability WHERE faculty_id = ?', [facultyId]);
    if (deduped.size > 0) {
      await conn.query(
        'INSERT INTO faculty_exam_availability (faculty_id, exam_date, slot_id) VALUES ?',
        [[...deduped.values()]]
      );
    }
  });

  return getFacultyExamAvailability(facultyId);
}

module.exports = {
  getFacultyLabAvailability,
  getAllLabAvailability,
  replaceFacultyLabAvailability,
  getFacultyExamAvailability,
  getAllExamAvailability,
  replaceFacultyExamAvailability
};
