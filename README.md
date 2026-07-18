# QueueCTL

> A CLI-based background job queue system with multi-worker support, automatic retries with exponential backoff, and a Dead Letter Queue (DLQ).

Built with **Node.js** + **SQLite** for the Flam Backend Developer Internship Assignment.

---

## 📹 Demo Video

You can watch the working CLI demo here:  
**[QueueCTL working CLI demo (Google Drive)](https://drive.google.com/file/d/1X0LE80TOqlHO7PnZJcmlxxtYEurbSVfa/view?usp=drive_link)**

---

---

## Table of Contents

- [Features](#features)
- [Setup Instructions](#setup-instructions)
- [Usage Examples](#usage-examples)
- [Architecture Overview](#architecture-overview)
- [Assumptions & Trade-offs](#assumptions--trade-offs)
- [Testing Instructions](#testing-instructions)
- [Bonus Features](#bonus-features)

---

## Features

✅ **Job Enqueue & Management** — Add jobs via CLI with JSON or flags  
✅ **Multiple Worker Processes** — Fork N workers that process jobs in parallel  
✅ **Retry with Exponential Backoff** — `delay = base^attempts` seconds  
✅ **Dead Letter Queue** — Failed jobs move to DLQ after exhausting retries  
✅ **Persistent Storage** — SQLite with WAL mode; survives restarts  
✅ **Configuration Management** — Configurable retry count, backoff base, timeout  
✅ **Clean CLI Interface** — Rich help text, colorized output, formatted tables  
⭐ **Job Timeout Handling** — Kill long-running jobs automatically  
⭐ **Priority Queues** — Higher priority jobs processed first  
⭐ **Scheduled/Delayed Jobs** — `--run-at` for future execution  
⭐ **Job Output Logging** — stdout/stderr captured and stored  
⭐ **Web Dashboard** — Real-time monitoring UI at `localhost:3737`  

---

## Setup Instructions

### Prerequisites

- **Node.js** v18+ (tested on v22.17.0)
- **npm** v8+

### Install

```bash
# Clone the repository
git clone https://github.com/yourusername/queuectl.git
cd queuectl

# Install dependencies
npm install

# (Optional) Link globally for system-wide `queuectl` command
npm link
```

### Quick Start

```bash
# Enqueue a job
node bin/queuectl.js enqueue --command "echo Hello World"

# Start 3 workers
node bin/queuectl.js worker start --count 3

# Check status
node bin/queuectl.js status

# Stop workers
node bin/queuectl.js worker stop
```

> **Note:** If you ran `npm link`, you can use `queuectl` instead of `node bin/queuectl.js`.

---

## Usage Examples

### Enqueue Jobs

```bash
# Simple command
node bin/queuectl.js enqueue --command "echo Hello World"

# With custom ID and priority
node bin/queuectl.js enqueue --command "sleep 5" --id my-job --priority 10

# With JSON specification
node bin/queuectl.js enqueue '{"id":"job1","command":"echo test","max_retries":5}'

# Scheduled for later
node bin/queuectl.js enqueue --command "echo scheduled" --run-at "2025-12-01T10:00:00Z"

# With custom timeout
node bin/queuectl.js enqueue --command "long-task" --timeout 120
```

**Output:**
```
✔ Job enqueued successfully

  ID:         my-job
  Command:    sleep 5
  Priority:   10
  Max Retries: 3
  Timeout:    60s
  Created:    2025-11-04T10:30:00.000Z
```

### Worker Management

```bash
# Start workers
node bin/queuectl.js worker start --count 3

# List active workers
node bin/queuectl.js worker list

# Gracefully stop all workers
node bin/queuectl.js worker stop
```

**Output (start):**
```
Starting 3 worker(s)...
✔ 3 worker(s) started successfully

  Worker: worker-1234567890-0  PID: 12345
  Worker: worker-1234567890-1  PID: 12346
  Worker: worker-1234567890-2  PID: 12347

Total active workers: 3
```

### Status & Listing

```bash
# Overall status
node bin/queuectl.js status

# List all jobs
node bin/queuectl.js list

# List by state
node bin/queuectl.js list --state pending
node bin/queuectl.js list --state completed
```

**Output (status):**
```
  ╔══════════════════════════════════╗
  ║        QueueCTL Status           ║
  ╚══════════════════════════════════╝

┌────────────────────┬────────────┐
│ State              │ Count      │
├────────────────────┼────────────┤
│ ⏳ Pending         │ 5          │
│ ⚙  Processing      │ 2          │
│ ✔  Completed       │ 10         │
│ ✖  Failed          │ 0          │
│ 💀 Dead            │ 1          │
├────────────────────┼────────────┤
│ Total              │ 18         │
└────────────────────┴────────────┘

  Active Workers:  3
  DLQ Entries:     1
```

### Dead Letter Queue

```bash
# List DLQ entries
node bin/queuectl.js dlq list

# Retry a failed job
node bin/queuectl.js dlq retry <job-id>

# Purge all DLQ entries
node bin/queuectl.js dlq purge
```

### Configuration

```bash
# View all config
node bin/queuectl.js config list

# Set max retries
node bin/queuectl.js config set max-retries 5

# Set backoff base
node bin/queuectl.js config set backoff-base 3

# Set job timeout
node bin/queuectl.js config set job-timeout 120

# Get a specific value
node bin/queuectl.js config get max-retries
```

### Web Dashboard (Bonus)

```bash
node bin/queuectl.js dashboard --port 3737
```

Opens a real-time monitoring dashboard at `http://localhost:3737` with:
- Job state counters (pending, processing, completed, failed, dead)
- Active worker list
- Job table with state filtering
- DLQ viewer
- Auto-refresh every 3 seconds

---

## Architecture Overview

### Project Structure

```
queuectl/
├── bin/
│   └── queuectl.js           # CLI entry point
├── src/
│   ├── db.js                  # SQLite database singleton
│   ├── models/
│   │   └── job.js             # Job CRUD with atomic locking
│   ├── queue/
│   │   ├── worker.js          # Worker loop (poll → execute → handle result)
│   │   ├── worker-process.js  # Forked worker subprocess entry point
│   │   ├── manager.js         # Worker lifecycle management
│   │   └── backoff.js         # Exponential backoff calculator
│   ├── dlq/
│   │   └── dlq.js             # Dead Letter Queue operations
│   ├── config/
│   │   └── config.js          # Key-value configuration store
│   ├── commands/               # CLI command handlers
│   │   ├── enqueue.js
│   │   ├── worker.js
│   │   ├── status.js
│   │   ├── list.js
│   │   ├── dlq.js
│   │   ├── config.js
│   │   └── dashboard.js
│   └── dashboard/
│       └── server.js          # Built-in web monitoring dashboard
├── tests/                      # Test suite (node:test)
├── package.json
└── README.md
```

### Job Lifecycle

```
                    ┌──────────┐
                    │ enqueue  │
                    └────┬─────┘
                         │
                         ▼
                    ┌──────────┐
            ┌───── │ pending   │ ◄──── retry (with backoff delay)
            │      └────┬─────┘              │
            │           │                    │
            │      worker picks              │
            │           │                    │
            │           ▼                    │
            │      ┌──────────┐              │
            │      │processing│              │
            │      └────┬─────┘              │
            │           │                    │
            │     ┌─────┴──────┐             │
            │     │            │             │
            │  success      failure          │
            │     │            │             │
            │     ▼            ▼             │
            │ ┌─────────┐  attempts          │
            │ │completed │  < max?  ──YES──► │
            │ └─────────┘     │
            │               NO
            │                 │
            │                 ▼
            │            ┌─────────┐
            │            │  dead   │ → DLQ
            │            └─────────┘
            │
        scheduled?
      (run_at > now)
            │
            └── waits until run_at
```

### Data Persistence

- **Storage**: SQLite database at `~/.queuectl/queuectl.db`
- **WAL Mode**: Write-Ahead Logging for concurrent read/write performance
- **Tables**: `jobs` (main queue), `dlq` (dead letter queue), `config` (settings)
- **Indexes**: On `state`, `priority`, `run_at`, `locked_by` for fast queries

### Worker Architecture

- Workers are forked as **detached child processes** using `child_process.fork()`
- Each worker has a unique ID and polls for pending jobs every 1 second
- **Atomic locking**: `pickJob()` uses a SQLite transaction to SELECT + UPDATE atomically, preventing duplicate processing
- **Graceful shutdown**: Workers handle SIGTERM — finish current job before exiting
- **Stale lock recovery**: Periodically releases locks from dead workers (> 5 min old)
- PIDs tracked in `~/.queuectl/workers.json`

### Retry Mechanism

- On failure: `attempts` incremented, job set back to `pending` with a future `run_at`
- Backoff formula: `delay = base^attempts` seconds (default base = 2)
  - Attempt 1: 2s delay
  - Attempt 2: 4s delay
  - Attempt 3: 8s delay
- After `max_retries` exhausted: job marked `dead`, moved to DLQ

---

## Assumptions & Trade-offs

### Design Decisions

1. **SQLite over JSON files**: Chose SQLite for ACID transactions (critical for preventing duplicate job processing), WAL mode for concurrent access, and indexed queries for performance. Trade-off: requires `better-sqlite3` native module compilation.

2. **Forked processes over threads**: Workers are forked as detached OS processes rather than worker threads. This provides true process isolation, OS-level resource management, and the ability to survive the parent CLI process exiting. Trade-off: slightly higher memory overhead per worker.

3. **Polling over pub/sub**: Workers poll the database every 1 second rather than using a notification mechanism. This simplifies the architecture and avoids external dependencies (no Redis/AMQP needed). Trade-off: up to 1 second latency before a new job is picked up.

4. **Synchronous SQLite**: Used `better-sqlite3` (synchronous) instead of `sqlite3` (async). For a job queue, synchronous atomic operations are simpler and actually faster for single-statement transactions. Trade-off: blocks the event loop briefly per query, but queries are fast (< 1ms).

### Simplifications

- Worker output logs are stored in the database (capped at 10KB per job) rather than separate log files
- No inter-process communication between workers — they coordinate purely through database locks
- Dashboard serves a single-page HTML inline (no separate static files) for zero-config deployment

---

## Testing Instructions

### Run All Tests

```bash
npm test
```

### Test Suites

| Suite | File | What it Tests |
|---|---|---|
| Basic Lifecycle | `tests/test_basic.js` | Enqueue, pick, complete, priority ordering, duplicate ID rejection |
| Retry & Backoff | `tests/test_retry.js` | Exponential backoff calculation, attempt tracking, DLQ escalation |
| Dead Letter Queue | `tests/test_dlq.js` | Move to DLQ, list, retry, purge |
| Worker Concurrency | `tests/test_workers.js` | No duplicate processing, even distribution, stale lock recovery |
| Persistence | `tests/test_persistence.js` | Jobs, config, and DLQ survive database close/reopen |

### Manual Validation Script

```bash
# 1. Clean state
node bin/queuectl.js status

# 2. Enqueue a mix of jobs
node bin/queuectl.js enqueue --command "echo success-1" --id s1
node bin/queuectl.js enqueue --command "echo success-2" --id s2 --priority 10
node bin/queuectl.js enqueue --command "exit 1" --id fail-1 --max-retries 2
node bin/queuectl.js enqueue --command "nonexistent-command-xyz" --id fail-2 --max-retries 1

# 3. Start workers
node bin/queuectl.js worker start --count 2

# 4. Wait for processing (10-15 seconds for retries)
sleep 15

# 5. Verify results
node bin/queuectl.js status
node bin/queuectl.js list --state completed
node bin/queuectl.js dlq list

# 6. Retry from DLQ
node bin/queuectl.js dlq retry fail-1

# 7. Stop workers
node bin/queuectl.js worker stop
```

---

## Bonus Features

| Feature | Implementation |
|---|---|
| **Job Timeout** | `--timeout <seconds>` flag; `child_process.exec` kills the process after timeout |
| **Priority Queues** | `--priority <N>` flag; `ORDER BY priority DESC` in `pickJob()` |
| **Scheduled Jobs** | `--run-at <ISO8601>` flag; workers skip jobs where `run_at > NOW` |
| **Output Logging** | stdout/stderr captured and stored in `output`/`error` columns |
| **Web Dashboard** | `queuectl dashboard` serves a real-time monitoring UI at `localhost:3737` |

---

## Tech Stack

| Component | Technology | Why |
|---|---|---|
| Runtime | Node.js v22 | Native `child_process`, strong CLI ecosystem |
| Database | SQLite (better-sqlite3) | ACID transactions, zero-config, embedded |
| CLI Framework | Commander.js | Auto-generated help, subcommand parsing |
| Output | chalk + cli-table3 | Colorized, formatted terminal output |
| IDs | uuid v4 | Universally unique job identifiers |
| Testing | node:test + node:assert | Zero dependency, built into Node.js |

---

## License

MIT
