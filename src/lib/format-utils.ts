import { tokenPrice } from './task-format';

/**
 * Format a benchmark score as a percentage string
 * @param score - Score value (can be decimal 0-1 or already a percentage)
 * @returns Formatted score string with % symbol, or 'N/A' if invalid
 */
export function formatScore(score: string | number | null | undefined): string {
  if (score === null || score === undefined) return 'N/A';
  const num = Number(score);
  if (!Number.isFinite(num)) return 'N/A';
  const pct = num <= 1 ? num * 100 : num;
  return `${pct.toFixed(1)}%`;
}

/**
 * A measured number at the precision its publisher gave, to one decimal at most: 65 stays 65.
 * Padding it to 65.0 would claim a digit nobody measured.
 */
export const formatPoints = (value: number): string => String(Number(value.toFixed(1)));

/** Artificial Analysis composite indexes are points, not accuracy percentages. */
export function formatIndex(score: string | number | null | undefined): string {
  if (score === null || score === undefined || (typeof score === 'string' && !score.trim())) return 'N/A';
  const value = Number(score);
  return Number.isFinite(value) ? formatPoints(value) : 'N/A';
}

/** A price per 1M tokens as every page prints it, or '-' when there is none. */
export const formatPrice = (price: number | null | undefined): string =>
  typeof price === 'number' && Number.isFinite(price) && price >= 0 ? tokenPrice(price)! : '-';

/**
 * Format tokens per second value
 * @param tps - Tokens per second value
 * @returns Formatted TPS string, or '-' if invalid
 */
export function formatTPS(tps: number | null | undefined): string {
  return tps && Number(tps) > 0 ? formatPoints(Number(tps)) : '-';
}

/**
 * Format time to first token value
 * @param ttft - Time to first token in seconds
 * @returns Formatted TTFT string with 's' suffix, or '-' if invalid
 */
export function formatTTFT(ttft: number | null | undefined): string {
  return ttft && Number(ttft) > 0 ? `${Number(ttft).toFixed(2)}s` : '-';
}

/**
 * Sanitize HTML string to prevent XSS attacks
 * @param str - String to sanitize
 * @returns Sanitized HTML string
 */
export function sanitizeHTML(str: string): string {
  const div = document.createElement('div');
  div.textContent = str || '';
  return div.innerHTML;
}

const DAY_UTC = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const DAY_PACIFIC = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'America/Los_Angeles' });

/**
 * A recorded date for reading: "Dec 24, 2026".
 * A value with a time of day is one of our readings and uses America/Los_Angeles;
 * a plain day or midnight UTC is a date stated by a source and stays in UTC.
 * A date nobody can read is written as it was stored, or as `unreadable`.
 */
export function formatDay(value: string | Date, unreadable = typeof value === 'string' && value ? value : 'Not recorded'): string {
  const date = value instanceof Date
    ? value
    : new Date(/^\d{4}-\d{2}-\d{2} /.test(value.trim())
        ? value.trim().replace(' ', 'T').replace(/([+-]\d{2})$/, '$1:00')
        : value.trim());
  if (Number.isNaN(date.getTime())) return unreadable;
  const midnightUtc =
    date.getUTCHours() === 0 &&
    date.getUTCMinutes() === 0 &&
    date.getUTCSeconds() === 0 &&
    date.getUTCMilliseconds() === 0;
  return (midnightUtc ? DAY_UTC : DAY_PACIFIC).format(date);
}

export const log = import.meta.env.DEV ? console.log.bind(console) : (() => {}) as typeof console.log;
export const warn = import.meta.env.DEV ? console.warn.bind(console) : (() => {}) as typeof console.warn;
export const error = console.error.bind(console); // Always log errors
