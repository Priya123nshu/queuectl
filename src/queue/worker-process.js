/**
 * Worker child process entry point.
 * This file is forked by the manager and runs the worker loop.
 */

import { runWorker } from './worker.js';

const workerId = process.argv[2] || `worker-${process.pid}`;
const controller = new AbortController();

// Handle graceful shutdown
process.on('SIGTERM', () => {
  console.log(`[${workerId}] Received SIGTERM, shutting down gracefully...`);
  controller.abort();
});

process.on('SIGINT', () => {
  console.log(`[${workerId}] Received SIGINT, shutting down gracefully...`);
  controller.abort();
});

// Run the worker
runWorker({ workerId, signal: controller.signal }).catch((err) => {
  console.error(`[${workerId}] Fatal error: ${err.message}`);
  process.exit(1);
});
