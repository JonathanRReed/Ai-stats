/**
 * Plain number and label formatting for published measurements, shared by the benchmark tables,
 * the model pages and Compare. Pure functions with no page imports, so any island can use them.
 */
import { displayLevel } from './model-name-parts';

export type SettingValue = string | number | boolean;

export const number = (digits: number) => new Intl.NumberFormat('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
const integer = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });

/** A published cost of exactly zero sits beside real token use in some sources, so it reads as unreported rather than free. */
export const reportedCost = (value: number | undefined): number | undefined => value !== undefined && Number.isFinite(value) && value > 0 ? value : undefined;

/** Whole dollars from $100 up, cents from $1, then three or four decimals so a small cost never rounds to zero. */
export function formatUsd(value: number): string {
  if (value === 0) return '$0';
  const size = Math.abs(value);
  if (size < 0.0001) return '<$0.0001';
  const digits = size >= 100 ? 0 : size >= 0.1 ? 2 : size >= 0.01 ? 3 : 4;
  return `$${number(digits).format(value)}`;
}

export function formatCount(value: number): string {
  return integer.format(value);
}

export function formatTokens(value: number): string {
  const size = Math.abs(value);
  if (size >= 1e9) return `${number(2).format(value / 1e9)}B`;
  if (size >= 1e6) return `${number(1).format(value / 1e6)}M`;
  if (size >= 1e4) return `${number(1).format(value / 1e3)}k`;
  return integer.format(value);
}

export function formatDuration(seconds: number): string {
  if (seconds >= 3600) return `${number(1).format(seconds / 3600)} h`;
  if (seconds >= 120) return `${number(1).format(seconds / 60)} min`;
  return `${number(seconds >= 10 ? 0 : 1).format(seconds)} s`;
}


const VALUE_WORDS: Record<string, string> = { xhigh: 'extra high' };
const LONG_VALUE = 40;

/** "reasoningEffort" and "Reasoning effort" both read "reasoning effort". */
const conditionName = (key: string) =>
  key.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').trim().toLowerCase();

const conditionValue = (value: SettingValue): string => {
  if (typeof value === 'boolean') return value ? 'yes' : 'no';
  const text = String(value);
  return VALUE_WORDS[text.toLowerCase()] ?? displayLevel(text);
};

export type ConditionPart = { label: string; value: string };

/** Short settings, as plain label and value pairs. Long values (a weights table, for example) are returned apart. */
export function conditionParts(conditions: Record<string, SettingValue> | null): { shown: ConditionPart[]; long: ConditionPart[] } {
  const shown: ConditionPart[] = [];
  const long: ConditionPart[] = [];
  for (const [key, raw] of Object.entries(conditions ?? {}).sort(([a], [b]) => a.localeCompare(b))) {
    const part = { label: conditionName(key), value: conditionValue(raw) };
    (part.value.length > LONG_VALUE ? long : shown).push(part);
  }
  return { shown, long };
}

/** One line of plain conditions for sorting and small print. */
export function conditionText(conditions: Record<string, SettingValue> | null): string {
  if (conditions === null) return 'Not recorded';
  const { shown } = conditionParts(conditions);
  return shown.length ? shown.map((part) => `${part.label} ${part.value}`).join(', ') : 'None recorded';
}

