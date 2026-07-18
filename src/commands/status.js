import chalk from 'chalk';
import Table from 'cli-table3';
import { getJobStats } from '../models/job.js';
import { getDLQCount } from '../dlq/dlq.js';
import { getWorkerCount } from '../queue/manager.js';
import { getDb } from '../db.js';

/**
 * Register the status command with Commander.
 * @param {import('commander').Command} program
 */
export function registerStatusCommand(program) {
  program
    .command('status')
    .description('Show summary of all job states and active workers')
    .action(() => {
      getDb(); // Ensure DB is initialized

      const stats = getJobStats();
      const dlqCount = getDLQCount();
      const workerCount = getWorkerCount();

      console.log();
      console.log(chalk.bold.cyan('  ╔══════════════════════════════════╗'));
      console.log(chalk.bold.cyan('  ║        QueueCTL Status           ║'));
      console.log(chalk.bold.cyan('  ╚══════════════════════════════════╝'));
      console.log();

      // Job stats table
      const table = new Table({
        head: [
          chalk.bold('State'),
          chalk.bold('Count'),
        ],
        colWidths: [20, 12],
        style: { head: [], border: [] },
      });

      table.push(
        [chalk.yellow('⏳ Pending'), stats.pending],
        [chalk.blue('⚙  Processing'), stats.processing],
        [chalk.green('✔  Completed'), stats.completed],
        [chalk.red('✖  Failed'), stats.failed],
        [chalk.magenta('💀 Dead'), stats.dead],
        [chalk.dim('─'.repeat(18)), chalk.dim('─'.repeat(10))],
        [chalk.bold('Total'), chalk.bold(stats.total)],
      );

      console.log(table.toString());
      console.log();

      // Workers & DLQ
      console.log(`  ${chalk.bold('Active Workers:')}  ${workerCount > 0 ? chalk.green(workerCount) : chalk.yellow(workerCount)}`);
      console.log(`  ${chalk.bold('DLQ Entries:')}     ${dlqCount > 0 ? chalk.red(dlqCount) : chalk.green(dlqCount)}`);
      console.log();
    });
}
