import { getDb } from '../db.js';
import { v4 as uuidv4 } from 'uuid';

/**
 * Move a failed job to the Dead Letter Queue.
 * @param {Object} job - The failed job object
 * @param {string} error - Error message/details
 */
export function moveToDLQ(job, error) {
  const db = getDb();
  const now = new Date().toISOString();

  const dlqEntry = {
    id: uuidv4(),
    original_job_id: job.id,
    command: job.command,
    attempts: job.attempts,
    max_retries: job.max_retries,
    error: error || 'Unknown error',
    failed_at: now,
  };

  const moveTransaction = db.transaction(() => {
    // Insert into DLQ
    db.prepare(`
      INSERT INTO dlq (id, original_job_id, command, attempts, max_retries, error, failed_at)
      VALUES (@id, @original_job_id, @command, @attempts, @max_retries, @error, @failed_at)
    `).run(dlqEntry);

    // Update job state to dead
    db.prepare(`
      UPDATE jobs SET state = 'dead', error = ?, updated_at = ?, locked_by = NULL, locked_at = NULL
      WHERE id = ?
    `).run(error, now, job.id);
  });

  moveTransaction();
  return dlqEntry;
}

/**
 * List all entries in the Dead Letter Queue.
 * @returns {Array<Object>}
 */
export function listDLQ() {
  const db = getDb();
  return db.prepare('SELECT * FROM dlq ORDER BY failed_at DESC').all();
}

/**
 * Retry a specific job from the DLQ.
 * Creates a new pending job with the same command and resets attempts.
 * @param {string} jobId - The original_job_id or dlq entry id to retry
 * @returns {Object|null} The new job, or null if not found
 */
export function retryFromDLQ(jobId) {
  const db = getDb();

  const retryTransaction = db.transaction(() => {
    // Find DLQ entry by original_job_id or DLQ id
    const dlqEntry = db.prepare(
      'SELECT * FROM dlq WHERE original_job_id = ? OR id = ?'
    ).get(jobId, jobId);

    if (!dlqEntry) return null;

    const now = new Date().toISOString();

    // Reset the original job to pending with 0 attempts
    const existingJob = db.prepare('SELECT * FROM jobs WHERE id = ?').get(dlqEntry.original_job_id);

    if (existingJob) {
      db.prepare(`
        UPDATE jobs
        SET state = 'pending', attempts = 0, error = NULL, output = NULL,
            locked_by = NULL, locked_at = NULL, updated_at = ?, run_at = ?
        WHERE id = ?
      `).run(now, now, existingJob.id);
    } else {
      // Re-create the job if it was deleted
      db.prepare(`
        INSERT INTO jobs (id, command, state, attempts, max_retries, priority, run_at, timeout, created_at, updated_at)
        VALUES (?, ?, 'pending', 0, ?, 0, ?, 60, ?, ?)
      `).run(dlqEntry.original_job_id, dlqEntry.command, dlqEntry.max_retries, now, now, now);
    }

    // Remove from DLQ
    db.prepare('DELETE FROM dlq WHERE id = ?').run(dlqEntry.id);

    return db.prepare('SELECT * FROM jobs WHERE id = ?').get(dlqEntry.original_job_id);
  });

  return retryTransaction();
}

/**
 * Purge all entries from the Dead Letter Queue.
 * @returns {number} Number of entries purged
 */
export function purgeDLQ() {
  const db = getDb();
  const result = db.prepare('DELETE FROM dlq').run();
  return result.changes;
}

/**
 * Get DLQ stats.
 * @returns {number} Number of entries in DLQ
 */
export function getDLQCount() {
  const db = getDb();
  const row = db.prepare('SELECT COUNT(*) as count FROM dlq').get();
  return row.count;
}
