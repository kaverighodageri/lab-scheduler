const { getPool, withTransaction } = require('./db');

/* -------------------- Time Slots -------------------- */

async function listTimeSlots() {
  const [rows] = await getPool().query(
    'SELECT id, label, start_time, end_time FROM time_slots ORDER BY id ASC'
  );
  return rows;
}

/* -------------------- Faculty -------------------- */

async function listFaculty() {
  const [rows] = await getPool().query(
    'SELECT id, name, email, department FROM faculty ORDER BY name ASC'
  );
  return rows;
}

async function getFacultyById(id) {
  const [rows] = await getPool().query(
    'SELECT id, name, email, department FROM faculty WHERE id = ? LIMIT 1',
    [id]
  );
  return rows[0] || null;
}

async function createFaculty(data) {
  const { name, email, department } = data;
  const [result] = await getPool().query(
    'INSERT INTO faculty (name, email, department) VALUES (?, ?, ?)',
    [name, email, department]
  );
  return getFacultyById(result.insertId);
}

async function updateFaculty(id, data) {
  const { name, email, department } = data;
  const [result] = await getPool().query(
    'UPDATE faculty SET name = ?, email = ?, department = ? WHERE id = ?',
    [name, email, department, id]
  );
  if (result.affectedRows === 0) return null;
  return getFacultyById(id);
}

async function deleteFaculty(id) {
  const [result] = await getPool().query('DELETE FROM faculty WHERE id = ?', [id]);
  return { deleted: result.affectedRows > 0 };
}

/* -------------------- Labs -------------------- */

async function listLabs() {
  const [rows] = await getPool().query(
    `SELECT l.id, l.name, l.capacity, l.incharge_faculty_id,
            f.name AS incharge_faculty_name
     FROM labs l
     LEFT JOIN faculty f ON f.id = l.incharge_faculty_id
     ORDER BY l.name ASC`
  );
  return rows;
}

async function getLabById(id) {
  const [rows] = await getPool().query(
    `SELECT l.id, l.name, l.capacity, l.incharge_faculty_id,
            f.name AS incharge_faculty_name
     FROM labs l
     LEFT JOIN faculty f ON f.id = l.incharge_faculty_id
     WHERE l.id = ?
     LIMIT 1`,
    [id]
  );
  return rows[0] || null;
}

async function listLabsByIncharge(facultyId) {
  const [rows] = await getPool().query(
    `SELECT id, name, capacity, incharge_faculty_id
     FROM labs
     WHERE incharge_faculty_id = ?
     ORDER BY name ASC`,
    [facultyId]
  );
  return rows;
}

async function createLab(data) {
  const { name, capacity, incharge_faculty_id = null } = data;
  const [result] = await getPool().query(
    'INSERT INTO labs (name, capacity, incharge_faculty_id) VALUES (?, ?, ?)',
    [name, capacity, incharge_faculty_id]
  );
  return getLabById(result.insertId);
}

async function updateLab(id, data) {
  const { name, capacity, incharge_faculty_id = null } = data;
  const [result] = await getPool().query(
    'UPDATE labs SET name = ?, capacity = ?, incharge_faculty_id = ? WHERE id = ?',
    [name, capacity, incharge_faculty_id, id]
  );
  if (result.affectedRows === 0) return null;
  return getLabById(id);
}

async function deleteLab(id) {
  const [result] = await getPool().query('DELETE FROM labs WHERE id = ?', [id]);
  return { deleted: result.affectedRows > 0 };
}

/* -------------------- Batches -------------------- */

async function listBatches() {
  const [rows] = await getPool().query(
    'SELECT id, name, strength, year FROM batches ORDER BY year ASC, name ASC'
  );
  return rows;
}

async function getBatchById(id) {
  const [rows] = await getPool().query(
    'SELECT id, name, strength, year FROM batches WHERE id = ? LIMIT 1',
    [id]
  );
  return rows[0] || null;
}

async function createBatch(data) {
  const { name, strength, year } = data;
  const [result] = await getPool().query(
    'INSERT INTO batches (name, strength, year) VALUES (?, ?, ?)',
    [name, strength, year]
  );
  return getBatchById(result.insertId);
}

async function updateBatch(id, data) {
  const { name, strength, year } = data;
  const [result] = await getPool().query(
    'UPDATE batches SET name = ?, strength = ?, year = ? WHERE id = ?',
    [name, strength, year, id]
  );
  if (result.affectedRows === 0) return null;
  return getBatchById(id);
}

async function deleteBatch(id) {
  const [result] = await getPool().query('DELETE FROM batches WHERE id = ?', [id]);
  return { deleted: result.affectedRows > 0 };
}

/* -------------------- Subjects -------------------- */

async function listSubjects() {
  const [rows] = await getPool().query(
    'SELECT id, code, name FROM subjects ORDER BY code ASC'
  );
  return rows;
}

async function getSubjectById(id) {
  const [rows] = await getPool().query(
    'SELECT id, code, name FROM subjects WHERE id = ? LIMIT 1',
    [id]
  );
  return rows[0] || null;
}

async function createSubject(data) {
  const { code, name } = data;
  const [result] = await getPool().query(
    'INSERT INTO subjects (code, name) VALUES (?, ?)',
    [code, name]
  );
  return getSubjectById(result.insertId);
}

async function updateSubject(id, data) {
  const { code, name } = data;
  const [result] = await getPool().query(
    'UPDATE subjects SET code = ?, name = ? WHERE id = ?',
    [code, name, id]
  );
  if (result.affectedRows === 0) return null;
  return getSubjectById(id);
}

async function deleteSubject(id) {
  const [result] = await getPool().query('DELETE FROM subjects WHERE id = ?', [id]);
  return { deleted: result.affectedRows > 0 };
}

/* -------------------- Faculty-Subject Mappings -------------------- */

async function listFacultySubjects() {
  const [rows] = await getPool().query(
    `SELECT fs.faculty_id, f.name AS faculty_name,
            fs.subject_id, s.code AS subject_code, s.name AS subject_name
     FROM faculty_subjects fs
     INNER JOIN faculty f ON f.id = fs.faculty_id
     INNER JOIN subjects s ON s.id = fs.subject_id
     ORDER BY f.name ASC, s.code ASC`
  );
  return rows;
}

async function addFacultySubject(facultyId, subjectId) {
  await getPool().query(
    'INSERT INTO faculty_subjects (faculty_id, subject_id) VALUES (?, ?)',
    [facultyId, subjectId]
  );
  return { faculty_id: Number(facultyId), subject_id: Number(subjectId) };
}

async function replaceFacultySubjects(facultyId, subjectIds) {
  const uniqueIds = [...new Set((subjectIds || []).map(Number).filter((n) => Number.isInteger(n) && n > 0))];
  return withTransaction(async (conn) => {
    await conn.query('DELETE FROM faculty_subjects WHERE faculty_id = ?', [facultyId]);
    if (uniqueIds.length > 0) {
      const values = uniqueIds.map((subjectId) => [facultyId, subjectId]);
      await conn.query(
        'INSERT INTO faculty_subjects (faculty_id, subject_id) VALUES ?',
        [values]
      );
    }
    return uniqueIds.map((subjectId) => ({
      faculty_id: Number(facultyId),
      subject_id: subjectId
    }));
  });
}

async function removeFacultySubject(facultyId, subjectId) {
  const [result] = await getPool().query(
    'DELETE FROM faculty_subjects WHERE faculty_id = ? AND subject_id = ?',
    [facultyId, subjectId]
  );
  return { deleted: result.affectedRows > 0 };
}

/* -------------------- Lab Sessions -------------------- */

async function listLabSessions() {
  const [rows] = await getPool().query(
    `SELECT ls.id, ls.subject_id, s.code AS subject_code, s.name AS subject_name,
            ls.batch_id, b.name AS batch_name, b.strength AS batch_strength,
            ls.sessions_per_week, ls.priority
     FROM lab_sessions ls
     INNER JOIN subjects s ON s.id = ls.subject_id
     INNER JOIN batches b ON b.id = ls.batch_id
     ORDER BY COALESCE(ls.priority, 2147483647) ASC, ls.id ASC`
  );
  return rows;
}

async function getLabSessionById(id) {
  const [rows] = await getPool().query(
    `SELECT ls.id, ls.subject_id, s.code AS subject_code, s.name AS subject_name,
            ls.batch_id, b.name AS batch_name, b.strength AS batch_strength,
            ls.sessions_per_week, ls.priority
     FROM lab_sessions ls
     INNER JOIN subjects s ON s.id = ls.subject_id
     INNER JOIN batches b ON b.id = ls.batch_id
     WHERE ls.id = ?
     LIMIT 1`,
    [id]
  );
  return rows[0] || null;
}

async function findLabSessionByPriority(priority, excludeId = null) {
  const params = [priority];
  let sql = `
    SELECT ls.id, ls.subject_id, s.code AS subject_code, s.name AS subject_name,
           ls.batch_id, b.name AS batch_name, ls.priority
    FROM lab_sessions ls
    INNER JOIN subjects s ON s.id = ls.subject_id
    INNER JOIN batches b ON b.id = ls.batch_id
    WHERE ls.priority = ?
  `;
  if (excludeId !== null && excludeId !== undefined) {
    sql += ' AND ls.id != ?';
    params.push(excludeId);
  }
  sql += ' LIMIT 1';
  const [rows] = await getPool().query(sql, params);
  return rows[0] || null;
}

async function createLabSession(data) {
  const { subject_id, batch_id, sessions_per_week = 1, priority = null } = data;
  const [result] = await getPool().query(
    'INSERT INTO lab_sessions (subject_id, batch_id, sessions_per_week, priority) VALUES (?, ?, ?, ?)',
    [subject_id, batch_id, sessions_per_week, priority]
  );
  return getLabSessionById(result.insertId);
}

async function updateLabSession(id, data) {
  const { subject_id, batch_id, sessions_per_week = 1, priority = null } = data;
  const [result] = await getPool().query(
    'UPDATE lab_sessions SET subject_id = ?, batch_id = ?, sessions_per_week = ?, priority = ? WHERE id = ?',
    [subject_id, batch_id, sessions_per_week, priority, id]
  );
  if (result.affectedRows === 0) return null;
  return getLabSessionById(id);
}

async function deleteLabSession(id) {
  const [result] = await getPool().query('DELETE FROM lab_sessions WHERE id = ?', [id]);
  return { deleted: result.affectedRows > 0 };
}

/* -------------------- Exams -------------------- */

async function listExams() {
  const [rows] = await getPool().query(
    `SELECT e.id, e.subject_id, s.code AS subject_code, s.name AS subject_name,
            e.batch_id, b.name AS batch_name, b.strength AS batch_strength,
            e.priority
     FROM exams e
     INNER JOIN subjects s ON s.id = e.subject_id
     INNER JOIN batches b ON b.id = e.batch_id
     ORDER BY COALESCE(e.priority, 2147483647) ASC, e.id ASC`
  );
  return rows;
}

async function getExamById(id) {
  const [rows] = await getPool().query(
    `SELECT e.id, e.subject_id, s.code AS subject_code, s.name AS subject_name,
            e.batch_id, b.name AS batch_name, b.strength AS batch_strength,
            e.priority
     FROM exams e
     INNER JOIN subjects s ON s.id = e.subject_id
     INNER JOIN batches b ON b.id = e.batch_id
     WHERE e.id = ?
     LIMIT 1`,
    [id]
  );
  return rows[0] || null;
}

async function findExamByPriority(priority, excludeId = null) {
  const params = [priority];
  let sql = `
    SELECT e.id, e.subject_id, s.code AS subject_code, s.name AS subject_name,
           e.batch_id, b.name AS batch_name, e.priority
    FROM exams e
    INNER JOIN subjects s ON s.id = e.subject_id
    INNER JOIN batches b ON b.id = e.batch_id
    WHERE e.priority = ?
  `;
  if (excludeId !== null && excludeId !== undefined) {
    sql += ' AND e.id != ?';
    params.push(excludeId);
  }
  sql += ' LIMIT 1';
  const [rows] = await getPool().query(sql, params);
  return rows[0] || null;
}

async function createExam(data) {
  const { subject_id, batch_id, priority = null } = data;
  const [result] = await getPool().query(
    'INSERT INTO exams (subject_id, batch_id, priority) VALUES (?, ?, ?)',
    [subject_id, batch_id, priority]
  );
  return getExamById(result.insertId);
}

async function updateExam(id, data) {
  const { subject_id, batch_id, priority = null } = data;
  const [result] = await getPool().query(
    'UPDATE exams SET subject_id = ?, batch_id = ?, priority = ? WHERE id = ?',
    [subject_id, batch_id, priority, id]
  );
  if (result.affectedRows === 0) return null;
  return getExamById(id);
}

async function deleteExam(id) {
  const [result] = await getPool().query('DELETE FROM exams WHERE id = ?', [id]);
  return { deleted: result.affectedRows > 0 };
}

/* -------------------- Settings -------------------- */

async function getSettings() {
  const [rows] = await getPool().query('SELECT `key`, `value` FROM settings');
  const settings = {
    exam_start_date: '',
    exam_end_date: '',
    exam_availability_status: 'OPEN'
  };
  for (const row of rows) {
    settings[row.key] = row.value;
  }
  return settings;
}

async function updateSettings(data, connection = null) {
  const apply = async (conn) => {
    const allowedKeys = ['exam_start_date', 'exam_end_date', 'exam_availability_status'];
    for (const key of allowedKeys) {
      if (data[key] !== undefined && data[key] !== null) {
        await conn.query(
          'INSERT INTO settings (`key`, `value`) VALUES (?, ?) ON DUPLICATE KEY UPDATE `value` = VALUES(`value`)',
          [key, String(data[key])]
        );
      }
    }
  };

  if (connection) {
    await apply(connection);
  } else {
    await withTransaction(apply);
  }

  return getSettings();
}

module.exports = {
  listTimeSlots,
  listFaculty,
  getFacultyById,
  createFaculty,
  updateFaculty,
  deleteFaculty,
  listLabs,
  getLabById,
  listLabsByIncharge,
  createLab,
  updateLab,
  deleteLab,
  listBatches,
  getBatchById,
  createBatch,
  updateBatch,
  deleteBatch,
  listSubjects,
  getSubjectById,
  createSubject,
  updateSubject,
  deleteSubject,
  listFacultySubjects,
  addFacultySubject,
  replaceFacultySubjects,
  removeFacultySubject,
  listLabSessions,
  getLabSessionById,
  findLabSessionByPriority,
  createLabSession,
  updateLabSession,
  deleteLabSession,
  listExams,
  getExamById,
  findExamByPriority,
  createExam,
  updateExam,
  deleteExam,
  getSettings,
  updateSettings
};
