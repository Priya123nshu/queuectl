import chalk from 'chalk';
import Table from 'cli-table3';
import { listJobs } from '../models/job.js';
import { getDb } from '../db.js';

/**
 * Register the list command with Commander.
 * @param {import('commander').Command} program
 */
export function registerListCommand(program) {
  program
    .command('list')
    .description('List jobs, optionally filtered by state')
    .option('-s, --state <state>', 'Filter by state (pending, processing, completed, failed, dead)')
    .option('-l, --limit <n>', 'Limit number of results', '50')
    .action((opts) => {
      getDb(); // Ensure DB is initialized

      const validStates = ['pending', 'processing', 'completed', 'failed', 'dead'];
      if (opts.state && !validStates.includes(opts.state)) {
        console.error(chalk.red(`Error: Invalid state "${opts.state}". Valid states: ${validStates.join(', ')}`));
        process.exit(1);
      }

      const jobs = listJobs(opts.state);
      const limit = parseInt(opts.limit, 10) || 50;
      const displayed = jobs.slice(0, limit);

      if (displayed.length === 0) {
        console.log(chalk.yellow(opts.state
          ? `No jobs with state "${opts.state}".`
          : 'No jobs found.'));
        return;
      }

      const stateLabel = opts.state ? ` (${opts.state})` : '';
      console.log(chalk.bold(`\nJobs${stateLabel}: ${displayed.length}${jobs.length > limit ? ` of ${jobs.length}` : ''}\n`));

      const table = new Table({
        head: [
          chalk.bold('ID'),
          chalk.bold('Command'),
          chalk.bold('State'),
          chalk.bold('Attempts'),
          chalk.bold('Priority'),
          chalk.bold('Created'),
        ],
        colWidths: [20, 30, 14, 10, 10, 22],
        style: { head: [], border: [] },
        wordWrap: true,
      });

      for (const job of displayed) {
        const stateColor = {
          pending: chalk.yellow,
          processing: chalk.blue,
          completed: chalk.green,
          failed: chalk.red,
          dead: chalk.magenta,
        }[job.state] || chalk.white;

        table.push([
          truncId(job.id),
          truncStr(job.command, 28),
          stateColor(job.state),
          `${job.attempts}/${job.max_retries}`,
          job.priority,
          formatDate(job.created_at),
        ]);
      }

      console.log(table.toString());

      if (jobs.length > limit) {
        console.log(chalk.dim(`\n  Showing ${limit} of ${jobs.length} jobs. Use --limit to see more.`));
      }
      console.log();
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
