const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../../../.env') });
const mysql = require('mysql2/promise');

let pool = null;

/**
 * Returns the singleton mysql2 promise connection pool.
 */
function getPool() {
  if (!pool) {
    pool = mysql.createPool({
      host: process.env.DB_HOST || '127.0.0.1',
      port: Number(process.env.DB_PORT || 3306),
      user: process.env.DB_USER || 'root',
      password: process.env.DB_PASSWORD !== undefined ? process.env.DB_PASSWORD : '',
      database: process.env.DB_NAME || 'lab_scheduler',
      waitForConnections: true,
      connectionLimit: 10,
      queueLimit: 0,
      dateStrings: true
    });
  }
  return pool;
}

/**
 * Executes a callback inside a single MySQL transaction.
 * Commits on resolve; rolls back on throw.
 */
async function withTransaction(callback) {
  const connection = await getPool().getConnection();
  try {
    await connection.beginTransaction();
    const result = await callback(connection);
    await connection.commit();
    return result;
  } catch (err) {
    try {
      await connection.rollback();
    } catch (_rollbackErr) {
      // Ignore rollback failure when original error is already thrown
    }
    throw err;
  } finally {
    connection.release();
  }
}

/**
 * Closes the connection pool cleanly (used by CLI scripts and tests).
 */
async function closePool() {
  if (pool) {
    await pool.end();
    pool = null;
  }
}

module.exports = {
  getPool,
  withTransaction,
  closePool
};
