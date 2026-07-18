import chalk from 'chalk';
import { enqueueJob } from '../models/job.js';
import { getDb } from '../db.js';

/**
 * Register the enqueue command with Commander.
 * @param {import('commander').Command} program
 */
export function registerEnqueueCommand(program) {
  program
    .command('enqueue')
    .description('Add a new job to the queue')
    .argument('[json]', 'Job specification as JSON string')
    .option('-c, --command <cmd>', 'Shell command to execute (shorthand)')
    .option('-p, --priority <n>', 'Job priority (higher = processed first)', '0')
    .option('-r, --max-retries <n>', 'Max retry attempts')
    .option('--run-at <iso>', 'Schedule job for later execution (ISO 8601)')
    .option('--timeout <seconds>', 'Execution timeout in seconds')
    .option('--id <id>', 'Custom job ID')
    .action((json, opts) => {
      getDb(); // Ensure DB is initialized

      let jobData = {};

      if (json) {
        try {
          jobData = JSON.parse(json);
        } catch (err) {
          console.error(chalk.red(`Error: Invalid JSON — ${err.message}`));
          process.exit(1);
        }
      }

      // CLI options override JSON fields
      if (opts.command) jobData.command = opts.command;
      if (opts.id) jobData.id = opts.id;
      if (opts.priority) jobData.priority = parseInt(opts.priority, 10);
      if (opts.maxRetries) jobData.max_retries = parseInt(opts.maxRetries, 10);
      if (opts.runAt) jobData.run_at = opts.runAt;
      if (opts.timeout) jobData.timeout = parseInt(opts.timeout, 10);

      if (!jobData.command) {
        console.error(chalk.red('Error: A command is required. Use --command or provide it in JSON.'));
        process.exit(1);
      }

      try {
        const job = enqueueJob(jobData);
        console.log(chalk.green('✔ Job enqueued successfully'));
        console.log();
        console.log(`  ${chalk.bold('ID:')}         ${job.id}`);
        console.log(`  ${chalk.bold('Command:')}    ${job.command}`);
        console.log(`  ${chalk.bold('Priority:')}   ${job.priority}`);
        console.log(`  ${chalk.bold('Max Retries:')} ${job.max_retries}`);
        console.log(`  ${chalk.bold('Timeout:')}    ${job.timeout}s`);
        if (jobData.run_at) {
          console.log(`  ${chalk.bold('Scheduled:')}  ${job.run_at}`);
        }
        console.log(`  ${chalk.bold('Created:')}    ${job.created_at}`);
      } catch (err) {
        if (err.message.includes('UNIQUE constraint failed')) {
          console.error(chalk.red(`Error: Job with ID "${jobData.id}" already exists.`));
        } else {
          console.error(chalk.red(`Error: ${err.message}`));
        }
        process.exit(1);
      }
    });
}
