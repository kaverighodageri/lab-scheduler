const { getPool } = require('./db');

/**
 * Finds a user by email including password_hash (for login verification).
 */
async function findUserByEmail(email) {
  const [rows] = await getPool().query(
    `SELECT id, name, email, password_hash, role, faculty_id, batch_id
     FROM users
     WHERE email = ?
     LIMIT 1`,
    [email]
  );
  return rows[0] || null;
}

/**
 * Finds a user by ID without password_hash, joined with linked faculty/batch names.
 */
async function findUserById(id) {
  const [rows] = await getPool().query(
    `SELECT u.id, u.name, u.email, u.role, u.faculty_id, f.name AS faculty_name,
            u.batch_id, b.name AS batch_name
     FROM users u
     LEFT JOIN faculty f ON f.id = u.faculty_id
     LEFT JOIN batches b ON b.id = u.batch_id
     WHERE u.id = ?
     LIMIT 1`,
    [id]
  );
  return rows[0] || null;
}

/**
 * Lists users managed by the Coordinator (FACULTY, LAB_INCHARGE, STUDENT only).
 */
async function listManagedUsers() {
  const [rows] = await getPool().query(
    `SELECT u.id, u.name, u.email, u.role, u.faculty_id, f.name AS faculty_name,
            u.batch_id, b.name AS batch_name
     FROM users u
     LEFT JOIN faculty f ON f.id = u.faculty_id
     LEFT JOIN batches b ON b.id = u.batch_id
     WHERE u.role IN ('FACULTY', 'LAB_INCHARGE', 'STUDENT')
     ORDER BY u.role, u.name`
  );
  return rows;
}

/**
 * Creates a new user account.
 */
async function createUser(userData) {
  const { name, email, password_hash, role, faculty_id = null, batch_id = null } = userData;
  const [result] = await getPool().query(
    `INSERT INTO users (name, email, password_hash, role, faculty_id, batch_id)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [name, email, password_hash, role, faculty_id, batch_id]
  );
  return findUserById(result.insertId);
}

/**
 * Updates an existing user account (optionally updating password_hash).
 */
async function updateUser(id, updates) {
  const { name, email, password_hash, role, faculty_id = null, batch_id = null } = updates;
  if (password_hash) {
    const [result] = await getPool().query(
      `UPDATE users
       SET name = ?, email = ?, password_hash = ?, role = ?, faculty_id = ?, batch_id = ?
       WHERE id = ?`,
      [name, email, password_hash, role, faculty_id, batch_id, id]
    );
    if (result.affectedRows === 0) return null;
  } else {
    const [result] = await getPool().query(
      `UPDATE users
       SET name = ?, email = ?, role = ?, faculty_id = ?, batch_id = ?
       WHERE id = ?`,
      [name, email, role, faculty_id, batch_id, id]
    );
    if (result.affectedRows === 0) return null;
  }
  return findUserById(id);
}

/**
 * Deletes a user by ID.
 */
async function deleteUser(id) {
  const [result] = await getPool().query('DELETE FROM users WHERE id = ?', [id]);
  return { deleted: result.affectedRows > 0 };
}

module.exports = {
  findUserByEmail,
  findUserById,
  listManagedUsers,
  createUser,
  updateUser,
  deleteUser
};
