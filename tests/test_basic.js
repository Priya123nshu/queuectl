/**
 * Test: Basic job lifecycle
 * Verifies: enqueue → pick → complete flow
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resetDb, closeDb } from '../src/db.js';
import { enqueueJob, pickJob, updateJobState, getJob, listJobs, getJobStats } from '../src/models/job.js';

let testDir;

describe('Basic Job Lifecycle', () => {
  before(() => {
    testDir = mkdtempSync(join(tmpdir(), 'queuectl-test-'));
    resetDb(join(testDir, 'test.db'));
  });

  after(() => {
    closeDb();
    try { rmSync(testDir, { recursive: true }); } catch {}
  });

  it('should enqueue a job with correct defaults', () => {
    const job = enqueueJob({ command: 'echo hello' });

    assert.ok(job.id, 'Job should have an ID');
    assert.equal(job.command, 'echo hello');
    assert.equal(job.state, 'pending');
    assert.equal(job.attempts, 0);
    assert.equal(job.max_retries, 3);
    assert.equal(job.priority, 0);
    assert.ok(job.created_at);
    assert.ok(job.updated_at);
  });

  it('should enqueue a job with custom fields', () => {
    const job = enqueueJob({
      id: 'custom-job-1',
      command: 'echo custom',
      max_retries: 5,
      priority: 10,
      timeout: 30,
    });

    assert.equal(job.id, 'custom-job-1');
    assert.equal(job.max_retries, 5);
    assert.equal(job.priority, 10);
    assert.equal(job.timeout, 30);
  });

  it('should reject duplicate job IDs', () => {
    assert.throws(
      () => enqueueJob({ id: 'custom-job-1', command: 'echo duplicate' }),
      /UNIQUE constraint/
    );
  });

  it('should pick a job and lock it', () => {
    // Create a fresh job with highest priority so it's picked first
    const enqueued = enqueueJob({ id: 'pick-test', command: 'echo pick', priority: 999 });

    const picked = pickJob('test-worker-1');
    assert.ok(picked);
    assert.equal(picked.id, 'pick-test');
    assert.equal(picked.state, 'processing');
    assert.equal(picked.locked_by, 'test-worker-1');
  });

  it('should not pick an already locked job', () => {
    // The 'pick-test' job should still be locked
    // Enqueue a new job to verify we don't pick the locked one
    const job = pickJob('test-worker-2');
    // Should pick a different job (one of the earlier ones) or null
    if (job) {
      assert.notEqual(job.id, 'pick-test');
    }
  });

  it('should update job state to completed', () => {
    updateJobState('pick-test', 'completed', { output: 'pick\n' });
    const job = getJob('pick-test');

    assert.equal(job.state, 'completed');
    assert.equal(job.output, 'pick\n');
    assert.equal(job.locked_by, null);
  });

  it('should list jobs by state', () => {
    const pending = listJobs('pending');
    const completed = listJobs('completed');

    assert.ok(Array.isArray(pending));
    assert.ok(Array.isArray(completed));
    assert.ok(completed.length > 0);
  });

  it('should return correct job stats', () => {
    const stats = getJobStats();

    assert.equal(typeof stats.pending, 'number');
    assert.equal(typeof stats.completed, 'number');
    assert.ok(stats.total > 0);
  });

  it('should pick jobs in priority order', () => {
    enqueueJob({ id: 'low-priority', command: 'echo low', priority: 1 });
    enqueueJob({ id: 'high-priority', command: 'echo high', priority: 100 });

    const picked = pickJob('priority-worker');
    assert.equal(picked.id, 'high-priority');

    // Clean up
    updateJobState('high-priority', 'completed');
  });
});
