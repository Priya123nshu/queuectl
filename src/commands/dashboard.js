import chalk from 'chalk';
import { startDashboard } from '../dashboard/server.js';
import { getDb } from '../db.js';

/**
 * Register the dashboard command with Commander.
 * @param {import('commander').Command} program
 */
export function registerDashboardCommand(program) {
  program
    .command('dashboard')
    .description('Start a minimal web dashboard for monitoring')
    .option('-p, --port <port>', 'Port to listen on', '3737')
    .action((opts) => {
      getDb();
      const port = parseInt(opts.port, 10);
      console.log(chalk.cyan(`Starting QueueCTL dashboard on port ${port}...`));
      startDashboard(port);
    });
}
