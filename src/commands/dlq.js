import chalk from 'chalk';
import Table from 'cli-table3';
import { listDLQ, retryFromDLQ, purgeDLQ } from '../dlq/dlq.js';
import { getDb } from '../db.js';

/**
 * Register the DLQ command with Commander.
 * @param {import('commander').Command} program
 */
export function registerDLQCommand(program) {
  const dlq = program
    .command('dlq')
    .description('Manage the Dead Letter Queue');

  dlq
    .command('list')
    .description('List all jobs in the Dead Letter Queue')
    .action(() => {
      getDb();

      const entries = listDLQ();

      if (entries.length === 0) {
        console.log(chalk.green('DLQ is empty. No permanently failed jobs.'));
        return;
      }

      console.log(chalk.bold.red(`\nDead Letter Queue: ${entries.length} job(s)\n`));

      const table = new Table({
        head: [
          chalk.bold('Original Job ID'),
          chalk.bold('Command'),
          chalk.bold('Attempts'),
          chalk.bold('Error'),
          chalk.bold('Failed At'),
        ],
        colWidths: [20, 25, 10, 30, 22],
        style: { head: [], border: [] },
        wordWrap: true,
      });

      for (const entry of entries) {
        table.push([
          truncId(entry.original_job_id),
          truncStr(entry.command, 23),
          `${entry.attempts}/${entry.max_retries}`,
          truncStr(entry.error || '-', 28),
          formatDate(entry.failed_at),
        ]);
      }

      console.log(table.toString());
      console.log();
    });

  dlq
    .command('retry')
    .description('Retry a job from the Dead Letter Queue')
    .argument('<job-id>', 'Job ID to retry (original or DLQ ID)')
    .action((jobId) => {
      getDb();

      const job = retryFromDLQ(jobId);

      if (!job) {
        console.error(chalk.red(`Error: Job "${jobId}" not found in DLQ.`));
        process.exit(1);
      }

      console.log(chalk.green(`✔ Job "${job.id}" moved back to queue with state "pending"`));
      console.log(chalk.dim('  Attempts reset to 0. Job will be picked up by the next available worker.'));
    });

  dlq
    .command('purge')
    .description('Remove all entries from the Dead Letter Queue')
    .action(() => {
      getDb();

      const count = purgeDLQ();

      if (count === 0) {
        console.log(chalk.yellow('DLQ is already empty.'));
      } else {
        console.log(chalk.green(`✔ Purged ${count} entry/entries from the DLQ.`));
      }
    });
}

function truncId(id) {
  return id.length > 18 ? id.slice(0, 8) + '…' + id.slice(-8) : id;
}

function truncStr(str, max) {
  return str.length > max ? str.slice(0, max - 1) + '…' : str;
}

function formatDate(iso) {
  if (!iso) return '-';
  try {
    const d = new Date(iso);
    return d.toLocaleString('en-US', { month: 'short', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false });
  } catch {
    return iso.slice(0, 19);
  }
}
