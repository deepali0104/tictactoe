/**
 * SQLite connection using Node's built-in driver (node:sqlite, no native addon to compile).
 * All queries elsewhere use prepared statements with bound parameters.
 */
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { BACKEND_ROOT } = require('./env');

const SCHEMA_PATH = path.join(BACKEND_ROOT, 'database', 'schema.sql');

function openDatabase(databasePath) {
  if (databasePath !== ':memory:') fs.mkdirSync(path.dirname(databasePath), { recursive: true });
  const db = new DatabaseSync(databasePath);
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA busy_timeout = 5000;');
  if (databasePath !== ':memory:') db.exec('PRAGMA journal_mode = WAL;');
  db.exec(fs.readFileSync(SCHEMA_PATH, 'utf8'));
  return db;
}

/**
 * Runs `fn` inside a write transaction. Commits on success, rolls back on any error.
 * BEGIN IMMEDIATE takes the write lock up front so read-check-write sequences are atomic.
 * Nested calls reuse the outer transaction.
 */
function withTransaction(db, fn) {
  if (db.isTransaction) return fn();
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    if (db.isTransaction) db.exec('ROLLBACK');
    throw err;
  }
}

module.exports = { openDatabase, withTransaction };
