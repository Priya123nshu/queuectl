import { getDb } from '../db.js';
import { getConfigNum } from '../config/config.js';
import { v4 as uuidv4 } from 'uuid';

/**
 * Enqueue a new job.
 * @param {Object} jobData
 * @param {string} [jobData.id] - Job ID (auto-generated if not provided)
 * @param {string} jobData.command - Shell command to execute
 * @param {number} [jobData.max_retries] - Max retry attempts
 * @param {number} [jobData.priority] - Priority (higher = picked first)
 * @param {string} [jobData.run_at] - ISO 8601 scheduled execution time
 * @param {number} [jobData.timeout] - Execution timeout in seconds
 * @returns {Object} The created job
 */
export function enqueueJob(jobData) {
  const db = getDb();
  const now = new Date().toISOString();
  const maxRetries = jobData.max_retries ?? getConfigNum('max-retries', 3);
  const timeout = jobData.timeout ?? getConfigNum('job-timeout', 60);

  const job = {
    id: jobData.id || uuidv4(),
    command: jobData.command,
    state: 'pending',
    attempts: 0,
    max_retries: maxRetries,
    priority: jobData.priority ?? 0,
    run_at: jobData.run_at || now,
    timeout,
    output: null,
    error: null,
    created_at: now,
    updated_at: now,
    locked_by: null,
    locked_at: null,
  };

  db.prepare(`
    INSERT INTO jobs (id, command, state, attempts, max_retries, priority, run_at, timeout, output, error, created_at, updated_at, locked_by, locked_at)
    VALUES (@id, @command, @state, @attempts, @max_retries, @priority, @run_at, @timeout, @output, @error, @created_at, @updated_at, @locked_by, @locked_at)
  `).run(job);

  return job;
}

/**
 * Atomically pick and lock the next available job for a worker.
 * Uses a transaction to prevent duplicate processing.
 * @param {string} workerId - Unique identifier for the worker
 * @returns {Object|null} The locked job, or null if no jobs available
 */
export function pickJob(workerId) {
  const db = getDb();
  const now = new Date().toISOString();

  const pick = db.transaction(() => {
    // Find the highest-priority pending job whose run_at is in the past
    const job = db.prepare(`
      SELECT * FROM jobs
      WHERE state = 'pending'
        AND (run_at IS NULL OR run_at <= ?)
        AND locked_by IS NULL
      ORDER BY priority DESC, created_at ASC
      LIMIT 1
    `).get(now);

    if (!job) return null;

    // Lock it atomically
    db.prepare(`
      UPDATE jobs
      SET state = 'processing', locked_by = ?, locked_at = ?, updated_at = ?
      WHERE id = ? AND state = 'pending' AND locked_by IS NULL
    `).run(workerId, now, now, job.id);

    return db.prepare('SELECT * FROM jobs WHERE id = ?').get(job.id);
  });

  return pick();
}

/**
 * Update job state and optional extra fields.
 * @param {string} id
 * @param {string} state
 * @param {Object} [extras] - Additional fields to update (output, error, etc.)
 */
export function updateJobState(id, state, extras = {}) {
  const db = getDb();
  const now = new Date().toISOString();

  const sets = ['state = ?', 'updated_at = ?'];
  const values = [state, now];

  if (extras.output !== undefined) {
    sets.push('output = ?');
    values.push(extras.output);
  }
  if (extras.error !== undefined) {
    sets.push('error = ?');
    values.push(extras.error);
  }
  if (extras.attempts !== undefined) {
    sets.push('attempts = ?');
    values.push(extras.attempts);
  }
  if (extras.run_at !== undefined) {
    sets.push('run_at = ?');
    values.push(extras.run_at);
  }

  // Release lock on state changes except processing
  if (state !== 'processing') {
    sets.push('locked_by = NULL', 'locked_at = NULL');
  }

  values.push(id);

  db.prepare(`UPDATE jobs SET ${sets.join(', ')} WHERE id = ?`).run(...values);
}

/**
 * Increment the attempt count for a job.
 * @param {string} id
 * @returns {number} New attempt count
 */
export function incrementAttempts(id) {
  const db = getDb();
  const now = new Date().toISOString();
  db.prepare(
    'UPDATE jobs SET attempts = attempts + 1, updated_at = ? WHERE id = ?'
  ).run(now, id);
  const job = db.prepare('SELECT attempts FROM jobs WHERE id = ?').get(id);
  return job ? job.attempts : 0;
}

/**
 * List jobs filtered by state.
 * @param {string} [state] - Filter by state, or null for all
 * @returns {Array<Object>}
 */
export function listJobs(state) {
  const db = getDb();
  if (state) {
    return db.prepare(
      'SELECT * FROM jobs WHERE state = ? ORDER BY priority DESC, created_at ASC'
    ).all(state);
  }
  return db.prepare(
    'SELECT * FROM jobs ORDER BY priority DESC, created_at ASC'
  ).all();
}

/**
 * Get a single job by ID.
 * @param {string} id
 * @returns {Object|null}
 */
export function getJob(id) {
  const db = getDb();
  return db.prepare('SELECT * FROM jobs WHERE id = ?').get(id) || null;
}

/**
 * Get counts of jobs grouped by state.
 * @returns {Object} { pending, processing, completed, failed, dead }
 */
export function getJobStats() {
  const db = getDb();
  const rows = db.prepare(
    'SELECT state, COUNT(*) as count FROM jobs GROUP BY state'
  ).all();

  const stats = { pending: 0, processing: 0, completed: 0, failed: 0, dead: 0 };
  for (const row of rows) {
    stats[row.state] = row.count;
  }
  stats.total = Object.values(stats).reduce((a, b) => a + b, 0);
  return stats;
}

/**
 * Release stale locks from dead workers.
 * Jobs locked for longer than the timeout are reset to pending.
 * @param {number} timeoutSeconds - Seconds after which a lock is considered stale
 * @returns {number} Number of released jobs
 */
export function releaseStaleLocks(timeoutSeconds = 300) {
  const db = getDb();
  const cutoff = new Date(Date.now() - timeoutSeconds * 1000).toISOString();
  const now = new Date().toISOString();

  const result = db.prepare(`
    UPDATE jobs
    SET state = 'pending', locked_by = NULL, locked_at = NULL, updated_at = ?
    WHERE state = 'processing' AND locked_at IS NOT NULL AND locked_at < ?
  `).run(now, cutoff);

  return result.changes;
}
