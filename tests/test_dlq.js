/**
 * Test: Dead Letter Queue operations
 * Verifies: list, retry, purge functionality
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resetDb, closeDb } from '../src/db.js';
import { enqueueJob, getJob } from '../src/models/job.js';
import { moveToDLQ, listDLQ, retryFromDLQ, purgeDLQ, getDLQCount } from '../src/dlq/dlq.js';

let testDir;

describe('Dead Letter Queue', () => {
  before(() => {
    testDir = mkdtempSync(join(tmpdir(), 'queuectl-dlq-test-'));
    resetDb(join(testDir, 'test.db'));
  });

  after(() => {
    closeDb();
    try { rmSync(testDir, { recursive: true }); } catch {}
  });

  it('should move a failed job to DLQ', () => {
    const job = enqueueJob({ id: 'dlq-move-1', command: 'bad-command', max_retries: 1 });

    const dlqEntry = moveToDLQ({ ...job, attempts: 1 }, 'command not found');

    assert.ok(dlqEntry.id);
    assert.equal(dlqEntry.original_job_id, 'dlq-move-1');
    assert.equal(dlqEntry.error, 'command not found');

    // Original job should be marked dead
    const deadJob = getJob('dlq-move-1');
    assert.equal(deadJob.state, 'dead');
  });

  it('should list DLQ entries', () => {
    const entries = listDLQ();
    assert.ok(entries.length >= 1);

    const entry = entries.find(e => e.original_job_id === 'dlq-move-1');
    assert.ok(entry);
    assert.equal(entry.command, 'bad-command');
  });

  it('should return correct DLQ count', () => {
    const count = getDLQCount();
    assert.ok(count >= 1);
  });

  it('should retry a job from DLQ', () => {
    const retried = retryFromDLQ('dlq-move-1');

    assert.ok(retried);
    assert.equal(retried.id, 'dlq-move-1');
    assert.equal(retried.state, 'pending');
    assert.equal(retried.attempts, 0);

    // Should be removed from DLQ
    const entries = listDLQ();
    const found = entries.find(e => e.original_job_id === 'dlq-move-1');
    assert.ok(!found, 'Job should be removed from DLQ after retry');
  });

  it('should return null when retrying non-existent DLQ entry', () => {
    const result = retryFromDLQ('non-existent-job');
    assert.equal(result, null);
  });

  it('should purge all DLQ entries', () => {
    // Add a few more DLQ entries
    const job2 = enqueueJob({ id: 'dlq-purge-1', command: 'fail1' });
    const job3 = enqueueJob({ id: 'dlq-purge-2', command: 'fail2' });
    moveToDLQ({ ...job2, attempts: 3 }, 'error 1');
    moveToDLQ({ ...job3, attempts: 3 }, 'error 2');

    const countBefore = getDLQCount();
    assert.ok(countBefore >= 2);

    const purged = purgeDLQ();
    assert.ok(purged >= 2);

    const countAfter = getDLQCount();
    assert.equal(countAfter, 0);
  });
});
