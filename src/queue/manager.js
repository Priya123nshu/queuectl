import { fork } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync, unlinkSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DATA_DIR } from '../db.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const PID_FILE = join(DATA_DIR, 'workers.json');
const WORKER_SCRIPT = join(__dirname, 'worker-process.js');

/**
 * Get the list of active worker PIDs.
 * @returns {Array<{pid: number, workerId: string, startedAt: string}>}
 */
export function getActiveWorkers() {
  if (!existsSync(PID_FILE)) return [];

  try {
    const data = JSON.parse(readFileSync(PID_FILE, 'utf-8'));
    // Filter out dead processes
    return data.filter((w) => isProcessAlive(w.pid));
  } catch {
    return [];
  }
}

/**
 * Save worker info to PID file.
 * @param {Array} workers
 */
function saveWorkers(workers) {
  writeFileSync(PID_FILE, JSON.stringify(workers, null, 2), 'utf-8');
}

/**
 * Start N worker processes.
 * @param {number} count - Number of workers to start
 * @returns {Array<{pid: number, workerId: string}>}
 */
export function startWorkers(count = 1) {
  const existing = getActiveWorkers();
  const newWorkers = [];

  for (let i = 0; i < count; i++) {
    const workerId = `worker-${Date.now()}-${i}`;

    const child = fork(WORKER_SCRIPT, [workerId], {
      detached: true,
      stdio: 'ignore',
    });

    child.unref();

    newWorkers.push({
      pid: child.pid,
      workerId,
      startedAt: new Date().toISOString(),
    });
  }

  // Merge with existing active workers
  const allWorkers = [...existing, ...newWorkers];
  saveWorkers(allWorkers);

  return newWorkers;
}

/**
 * Gracefully stop all running workers.
 * Sends SIGTERM and waits for graceful shutdown.
 * @returns {number} Number of workers stopped
 */
export function stopWorkers() {
  const workers = getActiveWorkers();
  let stopped = 0;

  for (const w of workers) {
    try {
      // Send SIGTERM for graceful shutdown
      process.kill(w.pid, 'SIGTERM');
      stopped++;
    } catch (err) {
      // Process already dead, ignore
      if (err.code !== 'ESRCH') {
        console.error(`Failed to stop worker ${w.workerId} (PID ${w.pid}): ${err.message}`);
      }
    }
  }

  // Clear PID file
  if (existsSync(PID_FILE)) {
    try {
      unlinkSync(PID_FILE);
    } catch {
      // Ignore
    }
  }

  return stopped;
}

/**
 * Get the count of active workers.
 * @returns {number}
 */
export function getWorkerCount() {
  return getActiveWorkers().length;
}

/**
 * Check if a process with a given PID is alive.
 * @param {number} pid
 * @returns {boolean}
 */
function isProcessAlive(pid) {
  try {
    process.kill(pid, 0); // Signal 0 = test if process exists
    return true;
  } catch {
    return false;
  }
}
