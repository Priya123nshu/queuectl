#!/usr/bin/env node

import { Command } from 'commander';
import chalk from 'chalk';
import { registerEnqueueCommand } from '../src/commands/enqueue.js';
import { registerWorkerCommand } from '../src/commands/worker.js';
import { registerStatusCommand } from '../src/commands/status.js';
import { registerListCommand } from '../src/commands/list.js';
import { registerDLQCommand } from '../src/commands/dlq.js';
import { registerConfigCommand } from '../src/commands/config.js';
import { registerDashboardCommand } from '../src/commands/dashboard.js';

const program = new Command();

program
  .name('queuectl')
  .description(
    chalk.bold('QueueCTL') +
    ' — A CLI-based background job queue system\n\n' +
    '  Manage background jobs with worker processes, automatic retries\n' +
    '  with exponential backoff, and a Dead Letter Queue (DLQ).\n\n' +
    chalk.dim('  Data stored at: ~/.queuectl/queuectl.db')
  )
  .version('1.0.0', '-v, --version');

// Register all commands
registerEnqueueCommand(program);
registerWorkerCommand(program);
registerStatusCommand(program);
registerListCommand(program);
registerDLQCommand(program);
registerConfigCommand(program);
registerDashboardCommand(program);

// Handle unknown commands
program.on('command:*', (operands) => {
  console.error(chalk.red(`Error: Unknown command "${operands[0]}".`));
  console.error(chalk.dim('Run "queuectl --help" for available commands.'));
  process.exit(1);
});

// Parse CLI arguments
program.parse(process.argv);

// Show help if no command provided
if (process.argv.length <= 2) {
  program.help();
}
