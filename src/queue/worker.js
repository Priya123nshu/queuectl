import { exec } from 'node:child_process';
import { v4 as uuidv4 } from 'uuid';
import { getDb } from '../db.js';
import { pickJob, updateJobState, incrementAttempts, releaseStaleLocks } from '../models/job.js';
import { getConfigNum } from '../config/config.js';
import { getNextRunAt } from './backoff.js';
import { moveToDLQ } from '../dlq/dlq.js';

const POLL_INTERVAL_MS = 1000; // How often workers poll for new jobs
const STALE_LOCK_CHECK_INTERVAL = 30; // Check for stale locks every N polls

/**
 * Run a single worker process.
 * Polls for jobs, executes them, handles retries and DLQ.
 * @param {Object} [options]
 * @param {string} [options.workerId] - Unique worker identifier
 * @param {AbortSignal} [options.signal] - Signal to gracefully stop the worker
 */
export async function runWorker(options = {}) {
  const workerId = options.workerId || `worker-${uuidv4().slice(0, 8)}`;
  const signal = options.signal;
  let pollCount = 0;
  let isProcessing = false;

  const log = (msg) => {
    const ts = new Date().toISOString();
    console.log(`[${ts}] [${workerId}] ${msg}`);
  };

  log('Worker started');

  // Ensure DB is initialized
  getDb();

  while (!signal?.aborted) {
    try {
      pollCount++;

      // Periodically release stale locks
      if (pollCount % STALE_LOCK_CHECK_INTERVAL === 0) {
        const released = releaseStaleLocks(300);
        if (released > 0) {
          log(`Released ${released} stale lock(s)`);
        }
      }

      // Try to pick a job
      const job = pickJob(workerId);

      if (!job) {
        // No jobs available, wait and poll again
        await sleep(POLL_INTERVAL_MS, signal);
        continue;
      }

      isProcessing = true;
      log(`Processing job ${job.id}: ${job.command}`);

      // Execute the job command
      const result = await executeCommand(job.command, job.timeout);

      if (result.success) {
        // Job completed successfully
        updateJobState(job.id, 'completed', {
          output: truncate(result.stdout, 10000),
        });
        log(`Job ${job.id} completed successfully`);
      } else {
        // Job failed
        const newAttempts = incrementAttempts(job.id);
        const maxRetries = job.max_retries;

        if (newAttempts >= maxRetries) {
          // Exhausted retries — move to DLQ
          const errorMsg = truncate(result.error || result.stderr || 'Unknown error', 5000);
          moveToDLQ({ ...job, attempts: newAttempts }, errorMsg);
          log(`Job ${job.id} moved to DLQ after ${newAttempts} attempt(s)`);
        } else {
          // Schedule retry with exponential backoff
          const backoffBase = getConfigNum('backoff-base', 2);
          const nextRunAt = getNextRunAt(newAttempts, backoffBase);
          updateJobState(job.id, 'pending', {
            attempts: newAttempts,
            error: truncate(result.error || result.stderr || 'Unknown error', 5000),
            run_at: nextRunAt,
          });
          log(`Job ${job.id} failed (attempt ${newAttempts}/${maxRetries}), retry at ${nextRunAt}`);
        }
      }

      isProcessing = false;
    } catch (err) {
      isProcessing = false;
      log(`Error: ${err.message}`);
      await sleep(POLL_INTERVAL_MS, signal);
    }
  }

  // Wait for current job to finish if shutting down
  if (isProcessing) {
    log('Waiting for current job to finish before shutdown...');
  }

  log('Worker stopped');
}

/**
 * Execute a shell command with a timeout.
 * @param {string} command - Shell command to execute
 * @param {number} timeoutSec - Timeout in seconds
 * @returns {Promise<{success: boolean, stdout: string, stderr: string, error: string}>}
 */
function executeCommand(command, timeoutSec = 60) {
  return new Promise((resolve) => {
    const timeoutMs = timeoutSec * 1000;

    const child = exec(command, { timeout: timeoutMs, maxBuffer: 10 * 1024 * 1024 }, (error, stdout, stderr) => {
      if (error) {
        if (error.killed) {
          resolve({
            success: false,
            stdout: stdout || '',
            stderr: stderr || '',
            error: `Job timed out after ${timeoutSec}s`,
          });
        } else {
          resolve({
            success: false,
            stdout: stdout || '',
            stderr: stderr || '',
            error: error.message,
          });
        }
      } else {
        resolve({
          success: true,
          stdout: stdout || '',
          stderr: stderr || '',
          error: null,
        });
      }
    });
  });
}

/**
 * Sleep for a duration, interruptible by an AbortSignal.
 * @param {number} ms
 * @param {AbortSignal} [signal]
 */
function sleep(ms, signal) {
  return new Promise((resolve) => {
    if (signal?.aborted) return resolve();

    const timer = setTimeout(resolve, ms);

    signal?.addEventListener('abort', () => {
      clearTimeout(timer);
      resolve();
    }, { once: true });
  });
}

/**
 * Truncate a string to a maximum length.
 * @param {string} str
 * @param {number} maxLen
 * @returns {string}
 */
function truncate(str, maxLen) {
  if (!str) return str;
  return str.length > maxLen ? str.slice(0, maxLen) + '...(truncated)' : str;
}
