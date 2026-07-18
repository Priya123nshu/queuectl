import { getDb } from '../db.js';

/**
 * Get a configuration value.
 * @param {string} key
 * @returns {string|null}
 */
export function getConfig(key) {
  const db = getDb();
  const row = db.prepare('SELECT value FROM config WHERE key = ?').get(key);
  return row ? row.value : null;
}

/**
 * Set a configuration value.
 * @param {string} key
 * @param {string} value
 */
export function setConfig(key, value) {
  const db = getDb();
  db.prepare(
    'INSERT INTO config (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = ?'
  ).run(key, value, value);
}

/**
 * List all configuration values.
 * @returns {Array<{key: string, value: string}>}
 */
export function listConfig() {
  const db = getDb();
  return db.prepare('SELECT key, value FROM config ORDER BY key').all();
}

/**
 * Get a config value as a number, with a fallback default.
 * @param {string} key
 * @param {number} defaultValue
 * @returns {number}
 */
export function getConfigNum(key, defaultValue) {
  const val = getConfig(key);
  if (val === null) return defaultValue;
  const num = Number(val);
  return isNaN(num) ? defaultValue : num;
}

/** Valid configuration keys and their descriptions */
export const CONFIG_KEYS = {
  'max-retries': 'Maximum retry attempts before moving to DLQ (default: 3)',
  'backoff-base': 'Base for exponential backoff delay calculation (default: 2)',
  'job-timeout': 'Job execution timeout in seconds (default: 60)',
};
