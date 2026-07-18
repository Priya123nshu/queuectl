import chalk from 'chalk';
import { startWorkers, stopWorkers, getActiveWorkers } from '../queue/manager.js';
import { getDb } from '../db.js';

/**
 * Register the worker command with Commander.
 * @param {import('commander').Command} program
 */
export function registerWorkerCommand(program) {
  const worker = program
    .command('worker')
    .description('Manage worker processes');

  worker
    .command('start')
    .description('Start worker processes to process jobs')
    .option('-n, --count <n>', 'Number of workers to start', '1')
    .action((opts) => {
      getDb(); // Ensure DB is initialized
      const count = parseInt(opts.count, 10);

      if (isNaN(count) || count < 1) {
        console.error(chalk.red('Error: Worker count must be a positive integer.'));
        process.exit(1);
      }

      console.log(chalk.cyan(`Starting ${count} worker(s)...`));

      try {
        const workers = startWorkers(count);

        console.log(chalk.green(`✔ ${workers.length} worker(s) started successfully`));
        console.log();

        for (const w of workers) {
          console.log(`  ${chalk.bold('Worker:')} ${w.workerId}  ${chalk.dim(`PID: ${w.pid}`)}`);
        }

        const total = getActiveWorkers().length;
        console.log();
        console.log(chalk.dim(`Total active workers: ${total}`));
      } catch (err) {
        console.error(chalk.red(`Error starting workers: ${err.message}`));
        process.exit(1);
      }
    });

  worker
    .command('stop')
    .description('Gracefully stop all running workers')
    .action(() => {
      const active = getActiveWorkers();

      if (active.length === 0) {
        console.log(chalk.yellow('No active workers to stop.'));
        return;
      }

      console.log(chalk.cyan(`Stopping ${active.length} worker(s)...`));

      const stopped = stopWorkers();
      console.log(chalk.green(`✔ Sent shutdown signal to ${stopped} worker(s)`));
      console.log(chalk.dim('Workers will finish their current jobs before exiting.'));
    });

  worker
    .command('list')
    .description('List active worker processes')
    .action(() => {
      const workers = getActiveWorkers();

      if (workers.length === 0) {
        console.log(chalk.yellow('No active workers.'));
        return;
      }

      console.log(chalk.bold(`Active Workers (${workers.length}):`));
      console.log();

      for (const w of workers) {
        console.log(`  ${chalk.cyan('●')} ${w.workerId}  ${chalk.dim(`PID: ${w.pid}`)}  ${chalk.dim(`Started: ${w.startedAt}`)}`);
      }
    });
}
