import chalk from 'chalk';
import Table from 'cli-table3';
import { getConfig, setConfig, listConfig, CONFIG_KEYS } from '../config/config.js';
import { getDb } from '../db.js';

/**
 * Register the config command with Commander.
 * @param {import('commander').Command} program
 */
export function registerConfigCommand(program) {
  const config = program
    .command('config')
    .description('Manage QueueCTL configuration');

  config
    .command('set')
    .description('Set a configuration value')
    .argument('<key>', `Configuration key (${Object.keys(CONFIG_KEYS).join(', ')})`)
    .argument('<value>', 'Configuration value')
    .action((key, value) => {
      getDb();

      if (!CONFIG_KEYS[key]) {
        console.error(chalk.red(`Error: Unknown config key "${key}".`));
        console.error(chalk.dim(`Valid keys: ${Object.keys(CONFIG_KEYS).join(', ')}`));
        process.exit(1);
      }

      // Validate numeric values
      const num = Number(value);
      if (isNaN(num) || num < 0) {
        console.error(chalk.red(`Error: Value must be a non-negative number.`));
        process.exit(1);
      }

      setConfig(key, value);
      console.log(chalk.green(`✔ Config "${key}" set to "${value}"`));
    });

  config
    .command('get')
    .description('Get a configuration value')
    .argument('<key>', 'Configuration key')
    .action((key) => {
      getDb();

      const value = getConfig(key);

      if (value === null) {
        console.error(chalk.yellow(`Config key "${key}" not set.`));
        process.exit(1);
      }

      console.log(`${chalk.bold(key)}: ${value}`);
    });

  config
    .command('list')
    .description('List all configuration values')
    .action(() => {
      getDb();

      const configs = listConfig();

      if (configs.length === 0) {
        console.log(chalk.yellow('No configuration set.'));
        return;
      }

      console.log(chalk.bold('\nConfiguration:\n'));

      const table = new Table({
        head: [chalk.bold('Key'), chalk.bold('Value'), chalk.bold('Description')],
        colWidths: [18, 12, 50],
        style: { head: [], border: [] },
        wordWrap: true,
      });

      for (const cfg of configs) {
        table.push([
          chalk.cyan(cfg.key),
          cfg.value,
          chalk.dim(CONFIG_KEYS[cfg.key] || '-'),
        ]);
      }

      console.log(table.toString());
      console.log();
    });
}
