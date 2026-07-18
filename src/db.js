import Database from 'better-sqlite3';
import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';

const DATA_DIR = join(homedir(), '.queuectl');
const DB_PATH = join(DATA_DIR, 'queuectl.db');

let _db = null;

/**
 * Get or create the singleton SQLite database connection.
 * Initializes tables on first run.
 * @param {string} [dbPath] - Optional custom DB path (for testing)
 * @returns {Database.Database}
 */
export function getDb(dbPath = DB_PATH) {
  if (_db) return _db;

  // Ensure data directory exists
  const dir = dbPath === DB_PATH ? DATA_DIR : join(dbPath, '..');
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true });
  }

  _db = new Database(dbPath);

  // Enable WAL mode for better concurrent read/write performance
  _db.pragma('journal_mode = WAL');
  _db.pragma('busy_timeout = 5000');
  _db.pragma('foreign_keys = ON');

  // Initialize tables
  _db.exec(`
    CREATE TABLE IF NOT EXISTS jobs (
      id TEXT PRIMARY KEY,
      command TEXT NOT NULL,
      state TEXT NOT NULL DEFAULT 'pending',
      attempts INTEGER NOT NULL DEFAULT 0,
      max_retries INTEGER NOT NULL DEFAULT 3,
      priority INTEGER NOT NULL DEFAULT 0,
      run_at TEXT,
      timeout INTEGER DEFAULT 60,
      output TEXT,
      error TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      locked_by TEXT,
      locked_at TEXT
    );

    CREATE INDEX IF NOT EXISTS idx_jobs_state ON jobs(state);
    CREATE INDEX IF NOT EXISTS idx_jobs_priority ON jobs(priority DESC, created_at ASC);
    CREATE INDEX IF NOT EXISTS idx_jobs_run_at ON jobs(run_at);
    CREATE INDEX IF NOT EXISTS idx_jobs_locked_by ON jobs(locked_by);

    CREATE TABLE IF NOT EXISTS dlq (
      id TEXT PRIMARY KEY,
      original_job_id TEXT NOT NULL,
      command TEXT NOT NULL,
      attempts INTEGER NOT NULL,
      max_retries INTEGER NOT NULL,
      error TEXT,
      failed_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS config (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
  `);

  // Seed default config values if not present
  const insertConfig = _db.prepare(
    'INSERT OR IGNORE INTO config (key, value) VALUES (?, ?)'
  );
  const seedDefaults = _db.transaction(() => {
    insertConfig.run('max-retries', '3');
    insertConfig.run('backoff-base', '2');
    insertConfig.run('job-timeout', '60');
  });
  seedDefaults();

  return _db;
}

/**
 * Close the database connection.
 */
export function closeDb() {
  if (_db) {
    _db.close();
    _db = null;
  }
}

/**
 * Reset the singleton (for testing).
 * @param {string} [dbPath] - New DB path
 * @returns {Database.Database}
 */
export function resetDb(dbPath) {
  closeDb();
  return getDb(dbPath);
}

export { DATA_DIR, DB_PATH };
