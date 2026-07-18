/**
 * Test: Retry mechanism and exponential backoff
 * Verifies: Failed jobs retry with correct backoff, then move to DLQ
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resetDb, closeDb } from '../src/db.js';
import { enqueueJob, pickJob, updateJobState, incrementAttempts, getJob } from '../src/models/job.js';
import { calculateBackoff, getNextRunAt } from '../src/queue/backoff.js';
import { moveToDLQ, listDLQ } from '../src/dlq/dlq.js';

let testDir;

describe('Retry & Backoff', () => {
  before(() => {
    testDir = mkdtempSync(join(tmpdir(), 'queuectl-retry-test-'));
    resetDb(join(testDir, 'test.db'));
  });

  after(() => {
    closeDb();
    try { rmSync(testDir, { recursive: true }); } catch {}
  });

  it('should calculate exponential backoff correctly', () => {
    assert.equal(calculateBackoff(1, 2), 2);    // 2^1 = 2s
    assert.equal(calculateBackoff(2, 2), 4);    // 2^2 = 4s
    assert.equal(calculateBackoff(3, 2), 8);    // 2^3 = 8s
    assert.equal(calculateBackoff(1, 3), 3);    // 3^1 = 3s
    assert.equal(calculateBackoff(3, 3), 27);   // 3^3 = 27s
  });

  it('should generate a valid future run_at timestamp', () => {
    const before = Date.now();
    const nextRunAt = getNextRunAt(1, 2);
    const nextDate = new Date(nextRunAt).getTime();

    // Should be at least 2 seconds in the future
    assert.ok(nextDate >= before + 1900, 'Next run should be ~2s in the future');
    assert.ok(nextDate <= before + 3000, 'Next run should not be too far in the future');
  });

  it('should increment attempt count correctly', () => {
    const job = enqueueJob({ id: 'retry-test-1', command: 'exit 1', max_retries: 3 });

    const count1 = incrementAttempts('retry-test-1');
    assert.equal(count1, 1);

    const count2 = incrementAttempts('retry-test-1');
    assert.equal(count2, 2);

    const count3 = incrementAttempts('retry-test-1');
    assert.equal(count3, 3);
  });

  it('should retry a failed job with updated run_at', () => {
    const job = enqueueJob({ id: 'retry-test-2', command: 'exit 1', max_retries: 3 });

    // Simulate worker picking and failing
    pickJob('retry-worker');
    const attempts = incrementAttempts('retry-test-2');
    const nextRunAt = getNextRunAt(attempts, 2);

    updateJobState('retry-test-2', 'pending', {
      attempts,
      error: 'Command exited with code 1',
      run_at: nextRunAt,
    });

    const updated = getJob('retry-test-2');
    assert.equal(updated.state, 'pending');
    assert.equal(updated.attempts, 1);
    assert.ok(new Date(updated.run_at) > new Date(), 'run_at should be in the future');
  });

  it('should move job to DLQ after exhausting retries', () => {
    const job = enqueueJob({ id: 'dlq-test-1', command: 'exit 1', max_retries: 2 });

    // Simulate 2 failed attempts
    incrementAttempts('dlq-test-1');
    incrementAttempts('dlq-test-1');

    const finalJob = getJob('dlq-test-1');
    moveToDLQ({ ...finalJob, attempts: 2 }, 'Command exited with code 1');

    const deadJob = getJob('dlq-test-1');
    assert.equal(deadJob.state, 'dead');

    const dlqEntries = listDLQ();
    const dlqEntry = dlqEntries.find(e => e.original_job_id === 'dlq-test-1');
    assert.ok(dlqEntry, 'Job should appear in DLQ');
    assert.equal(dlqEntry.command, 'exit 1');
    assert.equal(dlqEntry.attempts, 2);
  });
});
