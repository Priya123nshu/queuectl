/**
 * Test: Persistence across restarts
 * Verifies: Job data survives database close and reopen
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';

let testDir;
let dbPath;

describe('Persistence', () => {
  before(() => {
    testDir = mkdtempSync(join(tmpdir(), 'queuectl-persist-test-'));
    dbPath = join(testDir, 'persist.db');
  });

  after(() => {
    try { rmSync(testDir, { recursive: true }); } catch {}
  });

  it('should persist jobs across database close and reopen', async () => {
    // --- Phase 1: Create and populate ---
    const { resetDb: resetDb1, closeDb: closeDb1 } = await import('../src/db.js');
    resetDb1(dbPath);

    const { enqueueJob: enqueue1 } = await import('../src/models/job.js');
    enqueue1({ id: 'persist-1', command: 'echo persist1' });
    enqueue1({ id: 'persist-2', command: 'echo persist2' });

    // Close the database
    closeDb1();

    // --- Phase 2: Reopen and verify ---
    // We need to reset the singleton to force a reopen
    const { resetDb: resetDb2 } = await import('../src/db.js');
    resetDb2(dbPath);

    const { getJob, listJobs } = await import('../src/models/job.js');

    const job1 = getJob('persist-1');
    assert.ok(job1, 'Job persist-1 should exist after restart');
    assert.equal(job1.command, 'echo persist1');
    assert.equal(job1.state, 'pending');

    const job2 = getJob('persist-2');
    assert.ok(job2, 'Job persist-2 should exist after restart');
    assert.equal(job2.command, 'echo persist2');

    const allJobs = listJobs();
    assert.ok(allJobs.length >= 2, 'Should have at least 2 persisted jobs');

    // Close for cleanup
    const { closeDb: closeDb2 } = await import('../src/db.js');
    closeDb2();
  });

  it('should persist config across restarts', async () => {
    // --- Phase 1: Set config ---
    const { resetDb: r1, closeDb: c1 } = await import('../src/db.js');
    r1(dbPath);

    const { setConfig: set1 } = await import('../src/config/config.js');
    set1('max-retries', '7');
    set1('backoff-base', '3');

    c1();

    // --- Phase 2: Read config after reopen ---
    const { resetDb: r2, closeDb: c2 } = await import('../src/db.js');
    r2(dbPath);

    const { getConfig } = await import('../src/config/config.js');
    assert.equal(getConfig('max-retries'), '7');
    assert.equal(getConfig('backoff-base'), '3');

    c2();
  });

  it('should persist DLQ entries across restarts', async () => {
    // --- Phase 1: Create DLQ entry ---
    const { resetDb: r1, closeDb: c1 } = await import('../src/db.js');
    r1(dbPath);

    const { enqueueJob } = await import('../src/models/job.js');
    const job = enqueueJob({ id: 'dlq-persist', command: 'fail-cmd' });

    const { moveToDLQ: move1 } = await import('../src/dlq/dlq.js');
    move1({ ...job, attempts: 3 }, 'persisted error');

    c1();

    // --- Phase 2: Verify DLQ entry ---
    const { resetDb: r2, closeDb: c2 } = await import('../src/db.js');
    r2(dbPath);

    const { listDLQ } = await import('../src/dlq/dlq.js');
    const dlq = listDLQ();
    const entry = dlq.find(e => e.original_job_id === 'dlq-persist');
    assert.ok(entry, 'DLQ entry should persist across restart');
    assert.equal(entry.error, 'persisted error');

    c2();
  });
});
