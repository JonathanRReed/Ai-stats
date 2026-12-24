/** Short, readable forms of what one task takes. A missing value stays missing. */
import { formatUsd } from './measure-format';

/** "45 s", "4.3 min", "26 min", "1.4 h". */
export function taskTime(seconds: number | null): string | null {
  if (seconds === null) return null;
  if (seconds < 59.5) return `${Math.round(seconds)} s`;
  const minutes = seconds / 60;
  if (minutes < 9.95) return `${Number(minutes.toFixed(1))} min`;
  if (minutes < 59.5) return `${Math.round(minutes)} min`;
  return `${Number((minutes / 60).toFixed(1))} h`;
}
/** "820", "53k", "1.2M". */
export function taskTokens(tokens: number | null): string | null {
  if (tokens === null) return null;
  if (tokens < 1_000) return String(Math.round(tokens));
  if (tokens < 999_500) return `${tokens < 9_950 ? Number((tokens / 1_000).toFixed(1)) : Math.round(tokens / 1_000)}k`;
  return `${Number((tokens / 1_000_000).toFixed(tokens < 9_950_000 ? 1 : 0))}M`;
}
export const taskCost = (usd: number | null): string | null => (usd === null ? null : formatUsd(usd));
/** A token price per million, always in cents so a column lines up. */
export const tokenPrice = (usd: number | null): string | null =>
  usd === null ? null : usd > 0 && usd < 0.01 ? formatUsd(usd) : `$${usd.toFixed(2)}`;
/** Input and output prices in one cell, whole dollars without the cents: "$8/$40", "$1.50/$7.50". */
export const pricePair = (input: number | null, output: number | null): string | null => {
  if (input === null || output === null) return null;
  const short = (usd: number) => Number.isInteger(usd) ? `$${usd}` : tokenPrice(usd);
  return `${short(input)}/${short(output)}`;
};
