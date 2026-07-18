/**
 * Test: Multiple workers and concurrency
 * Verifies: No duplicate job processing with concurrent workers
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resetDb, closeDb } from '../src/db.js';
import { enqueueJob, pickJob, updateJobState, listJobs } from '../src/models/job.js';

let testDir;

describe('Worker Concurrency', () => {
  before(() => {
    testDir = mkdtempSync(join(tmpdir(), 'queuectl-worker-test-'));
    resetDb(join(testDir, 'test.db'));
  });

  after(() => {
    closeDb();
    try { rmSync(testDir, { recursive: true }); } catch {}
  });

  it('should not allow two workers to pick the same job', () => {
    // Enqueue a single job
    enqueueJob({ id: 'concurrent-1', command: 'echo concurrent' });

    // Two workers try to pick simultaneously
    const picked1 = pickJob('worker-A');
    const picked2 = pickJob('worker-B');

    // One should get the job, the other should get null
    assert.ok(picked1 !== null, 'First worker should get the job');
    assert.equal(picked2, null, 'Second worker should get null (no jobs available)');
    assert.equal(picked1.id, 'concurrent-1');
    assert.equal(picked1.locked_by, 'worker-A');

    // Clean up
    updateJobState('concurrent-1', 'completed');
  });

  it('should distribute jobs across multiple workers without overlap', () => {
    // Enqueue 10 jobs
    const jobIds = [];
    for (let i = 0; i < 10; i++) {
      const job = enqueueJob({ id: `multi-${i}`, command: `echo job-${i}` });
      jobIds.push(job.id);
    }

    // Simulate 3 workers picking jobs
    const assignments = {};
    const workers = ['worker-1', 'worker-2', 'worker-3'];

    // Each worker picks jobs until none are left
    let totalPicked = 0;
    for (let round = 0; round < 10; round++) {
      for (const workerId of workers) {
        const job = pickJob(workerId);
        if (job) {
          // Track which worker got which job
          assert.ok(!assignments[job.id], `Job ${job.id} should not be picked twice`);
          assignments[job.id] = workerId;
          totalPicked++;

          // Complete the job so the worker is free
          updateJobState(job.id, 'completed');
        }
      }
    }

    assert.equal(totalPicked, 10, 'All 10 jobs should be picked');
    assert.equal(Object.keys(assignments).length, 10, 'All 10 jobs should have unique assignments');
  });

  it('should handle stale locks (dead worker scenario)', async () => {
    const { releaseStaleLocks } = await import('../src/models/job.js');

    enqueueJob({ id: 'stale-lock', command: 'echo stale' });
    const picked = pickJob('dead-worker');
    assert.ok(picked);
    assert.equal(picked.state, 'processing');

    // Manually set locked_at to the past to simulate a dead worker
    const { getDb } = await import('../src/db.js');
    const db = getDb();
    const pastTime = new Date(Date.now() - 600 * 1000).toISOString(); // 10 minutes ago
    db.prepare('UPDATE jobs SET locked_at = ? WHERE id = ?').run(pastTime, 'stale-lock');

    // Release stale locks (threshold: 300s = 5 min)
    const released = releaseStaleLocks(300);
    assert.ok(released >= 1, 'Should release at least 1 stale lock');

    const job = (await import('../src/models/job.js')).getJob('stale-lock');
    assert.equal(job.state, 'pending');
    assert.equal(job.locked_by, null);
  });
});
