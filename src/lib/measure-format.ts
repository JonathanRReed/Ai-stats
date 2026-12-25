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

/** "reasoningEffort" and "Reasoning effort" both read "reasoning level", the site's word for it. */
const conditionName = (key: string) => key.replace('LiveBench', 'Livebench')
  .replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').trim().toLowerCase()
  .replace('reasoning effort', 'reasoning level').replace('livebench', 'LiveBench').replace('metr ', 'METR ');
/** Command-line tools as their files name them, some with a version after "@" or ":". */
const TOOLS: Record<string, string> = {'claude code': 'Claude Code', 'codex cli': 'Codex CLI', 'cursor cli': 'Cursor CLI', 'devin cli': 'Devin CLI', 'gemini cli': 'Gemini CLI',
  'grok build': 'Grok Build', 'kimi code': 'Kimi Code', opencode: 'OpenCode'};
export const toolWords = (text: string): string => text.replace(/\b(?:claude[-_]code|(?:codex|cursor|devin|gemini)[-_]cli|grok-build|kimi_code|opencode)\b[@:]?/g,
  (tool) => TOOLS[tool.replace(/[-_]/g, ' ').replace(/[@:]$/, '')] + (/[@:]$/.test(tool) ? ' ' : ''));

const conditionValue = (value: SettingValue): string => {
  if (typeof value === 'boolean') return value ? 'yes' : 'no';
  const text = toolWords(String(value)).replace(/^(?:METR-Horizon-v|LiveBench-)(?=\d)/, ''), budget = text.match(/^budget_(\d+)$/)?.[1];
  if (budget) return `${formatCount(Number(budget))} thinking tokens`;
  // "loop_truncated_tools_agent"
  if (/^[a-z]+(?:_[a-z]+)+$/.test(text)) return text.replaceAll('_', ' ');
  return VALUE_WORDS[text.toLowerCase()] ?? displayLevel(text);
};

/** A source's field name in words: "average_score" is "Average score". Anything already in words stays. */
export const fieldWords = (name: string): string =>
  /^[a-z0-9]+(?:_[a-z0-9]+)+$/.test(name) ? `${name[0].toUpperCase()}${name.slice(1).replaceAll('_', ' ')}` : name;
/** "METR-Horizon-v1.1" repeats its benchmark's name in front of the version. */
export const versionWords = (version: string): string => {
  const number = version.replace(/^(?:METR-Horizon|LiveBench)-/, '').replace(/^v(?=\d)/i, '');
  return /^\d/.test(number) ? `version ${number}` : version;
};

/** A saved score choice, [metric, unit, version], as "Average score · percent · version 1.1". A native unit is the source's own, so it says nothing. */
export const scoreWords = (key: string): string => {
  const [metric, unit, version] = JSON.parse(key) as string[];
  return [fieldWords(metric), unit === 'native' ? null : unit, version && versionWords(version)].filter(Boolean).join(' · ');
};

export type ConditionPart = { label: string; value: string };

/** Short settings, as plain label and value pairs. Long values (a weights table, for example) are returned apart. */
export function conditionParts(conditions: Record<string, SettingValue> | null): { shown: ConditionPart[]; long: ConditionPart[] } {
  const shown: ConditionPart[] = [];
  const long: ConditionPart[] = [];
  for (const [key, raw] of Object.entries(conditions ?? {}).sort(([a], [b]) => a.localeCompare(b))) {
    // "unknown" is a value nobody recorded.
    if (raw === 'unknown') continue;
    const part = { label: conditionName(key), value: conditionValue(raw) };
    (part.value.length > LONG_VALUE ? long : shown).push(part);
  }
  return { shown, long };
}

/** Every setting of a run, for a menu: "agent: Claude Code · reasoning level: high". */
export function conditionList(conditions: Record<string, SettingValue>): string {
  const { shown, long } = conditionParts(conditions);
  return [...shown, ...long].map((part) => `${part.label}: ${part.value}`).join(' · ')
    || (Object.keys(conditions).length ? 'Not recorded' : 'None recorded');
}

/** One line of plain conditions for sorting and small print. */
export function conditionText(conditions: Record<string, SettingValue> | null): string {
  if (conditions === null) return 'Not recorded';
  const { shown } = conditionParts(conditions);
  return shown.length ? shown.map((part) => `${part.label} ${part.value}`).join(', ') : 'None recorded';
}

