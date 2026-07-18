/**
 * Calculate exponential backoff delay.
 * delay = base ^ attempts (in seconds)
 *
 * @param {number} attempts - Current attempt number (1-indexed)
 * @param {number} [base=2] - Base for exponential calculation
 * @returns {number} Delay in seconds
 */
export function calculateBackoff(attempts, base = 2) {
  return Math.pow(base, attempts);
}

/**
 * Calculate the next run_at time based on backoff delay.
 * @param {number} attempts - Current attempt number
 * @param {number} [base=2] - Base for exponential calculation
 * @returns {string} ISO 8601 timestamp for next execution
 */
export function getNextRunAt(attempts, base = 2) {
  const delaySec = calculateBackoff(attempts, base);
  const nextRun = new Date(Date.now() + delaySec * 1000);
  return nextRun.toISOString();
}
