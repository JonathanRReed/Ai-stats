/**
 * How two models' numbers are set against each other on Compare and the pair pages. Pure and free of page
 * code, so the server and the browser draw the same difference from the same values.
 *
 * A difference exists only when both values do. Nothing here fills a gap.
 */
import { formatPoints } from './format-utils';
import { taskCost, taskTime, tokenPrice } from './task-format';

export type Kind = 'points' | 'ratio';
export type Measure = {
  key: string;
  label: string;
  kind: Kind;
  best: 'high' | 'low';
  /** What the better side of a ratio is: "cheaper", "faster". */
  word?: string;
  format: (value: number) => string;
};

/** "4.1 min" for a long wait, "850 ms" and "2.4 s" for a short one. */
const wait = (seconds: number): string =>
  seconds < 1 ? `${Math.round(seconds * 1000)} ms` : seconds < 10 ? `${Number(seconds.toFixed(1))} s` : taskTime(seconds)!;
/** "1.05M", "256k". */
const contextSize = (tokens: number): string =>
  tokens >= 1e6 ? `${Number((tokens / 1e6).toFixed(2))}M` : tokens >= 1e3 ? `${Math.round(tokens / 1e3)}k` : String(tokens);

/** What `answerWait` is called on every page that compares it. */
export const ANSWER_WAIT_LABEL = 'Answer starts in';
export const ANSWER_WAIT_NOTE = 'An answer starts at its first word, after any reasoning.';

const INDEX: Measure = { key: 'index', label: 'AA Index', kind: 'points', best: 'high', format: formatPoints };
const COST: Measure = { key: 'cost', label: 'Cost per task', kind: 'ratio', best: 'low', word: 'cheaper', format: (v) => taskCost(v)! };
const SECONDS: Measure = { key: 'seconds', label: 'Time per task', kind: 'ratio', best: 'low', word: 'quicker', format: (v) => taskTime(v)! };
const SPEED: Measure = { key: 'speed', label: 'Tokens/s', kind: 'ratio', best: 'high', word: 'faster', format: formatPoints };
const price = (key: string, label: string): Measure => ({ key, label, kind: 'ratio', best: 'low', word: 'cheaper', format: (v) => tokenPrice(v)! });

/** The columns of the Compare table, in order. Price is the 3:1 blend, which one number can sort by. */
export const RIVAL_MEASURES = [INDEX, COST, SECONDS, SPEED, price('price', 'Price')] as const;
/** The rows at the top of a pair page. */
export const DUEL_MEASURES: readonly Measure[] = [
  INDEX, COST, SECONDS, SPEED, price('input', 'Input, $/1M'), price('output', 'Output, $/1M'),
  { key: 'answer', label: ANSWER_WAIT_LABEL, kind: 'ratio', best: 'low', word: 'quicker', format: wait },
  { key: 'context', label: 'Context window', kind: 'ratio', best: 'high', word: 'larger', format: contextSize },
];
export const benchmarkMeasure = (key: string, label: string, scale: 'points' | 'percent'): Measure =>
  ({ key, label, kind: 'points', best: 'high', format: scale === 'points' ? formatPoints : (v) => `${v.toFixed(1)}%` });

type SourceValues = {
  intelligence?: number | null; aaTaskCost?: number | null; aaTaskSeconds?: number | null; outputSpeed?: number | null;
  priceInput?: number | null; priceOutput?: number | null; priceBlended?: number | null;
};
export type MeasureValues = Record<'index' | 'cost' | 'seconds' | 'speed' | 'input' | 'output' | 'price', number | null>;
const known = (value: number | null | undefined): number | null => (typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null);
/** A recorded cost, time or speed of zero sits beside real token use, so it is unreported and never "free" or "instant". */
const positive = (value: number | null | undefined): number | null => known(value) || null;
/**
 * Seconds from the request to the first word of the answer, reasoning included. The first token is never used instead:
 * for a third of the models it is only the start of the visible reasoning, and the answer comes much later.
 */
export const answerWait = (speed: readonly { key: string; value: number | null }[]): number | null =>
  positive(speed.find((metric) => metric.key === 'median_time_to_first_answer_token')?.value);
export const measureValues = (record: SourceValues): MeasureValues => ({
  index: known(record.intelligence), cost: positive(record.aaTaskCost), seconds: positive(record.aaTaskSeconds), speed: positive(record.outputSpeed),
  input: known(record.priceInput), output: known(record.priceOutput), price: known(record.priceBlended),
});

/** Ratios from here up are written "2.8×", smaller ones as a percentage. */
const TIMES_FROM = 1.95;
const times = (ratio: number): string => `${ratio < 9.95 ? Number(ratio.toFixed(1)) : Math.round(ratio)}×`;
/** Never rounds a real difference to 0%, nor a remainder to 100%. */
const percent = (share: number): string => {
  const value = share * 100;
  return `${value < 0.95 ? Math.max(value, 0.1).toFixed(1) : value > 99 ? Number(Math.min(value, 99.9).toFixed(1)) : Math.round(value)}%`;
};
const comparable = (measure: Measure, a: number | null | undefined, b: number | null | undefined): a is number =>
  a != null && b != null && (measure.kind === 'points' || (a > 0 && b > 0) || a === b);
const equal = (measure: Measure, a: number, b: number): boolean =>
  measure.kind === 'points' ? Number(Math.abs(a - b).toFixed(1)) === 0 : a === b;

/**
 * How far a value is ahead of a reference: points, or the natural log of the ratio, positive when better.
 * Null when either value is missing, or when one is zero and a ratio has no meaning.
 */
export function advantage(measure: Measure, value: number | null | undefined, reference: number | null | undefined): number | null {
  if (!comparable(measure, value, reference)) return null;
  if (equal(measure, value, reference!)) return 0;
  const raw = measure.kind === 'points' ? value - reference! : Math.log(value / reference!);
  return measure.best === 'high' ? raw : -raw;
}

/** The change from the reference to this value: "+3", "−30%", "2.8×", "same". */
export function changeText(measure: Measure, value: number | null | undefined, reference: number | null | undefined): string | null {
  if (!comparable(measure, value, reference)) return null;
  if (equal(measure, value, reference!)) return 'same';
  if (measure.kind === 'points') return `${value > reference! ? '+' : '−'}${formatPoints(Math.abs(value - reference!))}`;
  const ratio = value / reference!;
  if (ratio >= TIMES_FROM) return times(ratio);
  const share = percent(Math.abs(ratio - 1));
  return ratio > 1 ? `+${share}` : `−${share}`;
}

export type Lead = { side: 'a' | 'b' | null; amount: number };
/** Which of two values is better, and by how many points or how many times. */
export function leadOf(measure: Measure, a: number | null | undefined, b: number | null | undefined): Lead | null {
  const ahead = advantage(measure, a, b);
  if (ahead === null) return null;
  if (ahead === 0) return { side: null, amount: measure.kind === 'points' ? 0 : 1 };
  return { side: ahead > 0 ? 'a' : 'b', amount: measure.kind === 'points' ? Math.abs(ahead) : Math.exp(Math.abs(ahead)) };
}
/** "4×", or "30%" for a smaller lead. A lower-is-better lead is the share saved. */
const leadAmount = (measure: Measure, ratio: number): string =>
  ratio >= TIMES_FROM ? times(ratio) : percent(measure.best === 'low' ? 1 - 1 / ratio : ratio - 1);
const pointsText = (gap: number): string => `${formatPoints(gap)} ${formatPoints(gap) === '1' ? 'point' : 'points'}`;
/** "+3 points", "4× cheaper", "same". */
export function leadText(measure: Measure, lead: Lead): string {
  if (!lead.side) return 'same';
  if (measure.kind === 'ratio') return `${leadAmount(measure, lead.amount)} ${measure.word}`;
  return `+${pointsText(lead.amount)}`;
}

/** A bar's full length: 50 points, or the largest ratio on the page and never less than ten times. */
const POINTS_SCALE = 50;
export const ratioScale = (amounts: readonly number[]): number => Math.max(10, ...amounts);
export const barShare = (measure: Measure, lead: Lead, largestRatio: number): number =>
  Math.min(1, measure.kind === 'points' ? lead.amount / POINTS_SCALE : Math.log(lead.amount) / Math.log(largestRatio));

export type DuelRow = { a: string | null; b: string | null; side: Lead['side']; text: string | null; share: number };
/** One measure of a pair, ready to draw. */
export function duelRow(measure: Measure, a: number | null, b: number | null, largestRatio: number): DuelRow {
  const lead = leadOf(measure, a, b);
  return {
    a: a === null ? null : measure.format(a), b: b === null ? null : measure.format(b),
    side: lead?.side ?? null, text: lead && leadText(measure, lead), share: lead ? barShare(measure, lead, largestRatio) : 0,
  };
}

export type TradePart = { side: 'a' | 'b' | null; text: string };
const list = (items: string[]): string => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`);
/**
 * The trade between two models in one or two sentences: what each does better on score, cost and time.
 * A part with a side is about that model, and its text follows the name.
 */
export function tradeOff(a: Pick<MeasureValues, 'index' | 'cost' | 'seconds'>, b: Pick<MeasureValues, 'index' | 'cost' | 'seconds'>): TradePart[] {
  const wins: Record<'a' | 'b', string[]> = { a: [], b: [] };
  const index = leadOf(INDEX, a.index, b.index), cost = leadOf(COST, a.cost, b.cost), seconds = leadOf(SECONDS, a.seconds, b.seconds);
  if (index?.side) wins[index.side].push(`scores ${pointsText(index.amount)} higher`);
  if (cost?.side) wins[cost.side].push(`costs ${leadAmount(COST, cost.amount)} less per task`);
  if (seconds?.side) wins[seconds.side].push(`finishes a task ${leadAmount(SECONDS, seconds.amount)} sooner`);
  const parts: TradePart[] = [];
  if (index && !index.side) parts.push({ side: null, text: 'Same AA Index.' });
  for (const side of index?.side === 'b' ? (['b', 'a'] as const) : (['a', 'b'] as const)) if (wins[side].length) parts.push({ side, text: `${list(wins[side])}.` });
  for (const [side, own] of [['a', a], ['b', b]] as const) {
    const missing = [own.index === null ? 'AA Index' : '', own.cost === null ? 'cost per task' : '', own.seconds === null ? 'time per task' : ''].filter(Boolean);
    if (missing.length) parts.push({ side, text: `has no recorded ${missing.length > 1 ? `${missing.slice(0, -1).join(', ')} or ${missing.at(-1)}` : missing[0]}.` });
  }
  return parts;
}

export type ColumnScale = { axis: number; span: number };
/** Where the chosen model's line sits in a column of bars, as a share of its width, and what the full width is worth. */
export function columnScale(advantages: readonly (number | null)[]): ColumnScale {
  const known = advantages.filter((value): value is number => value !== null);
  const behind = -Math.min(0, ...known), ahead = Math.max(0, ...known), span = behind + ahead;
  return { axis: span ? behind / span : 0.5, span };
}
export function columnBar(value: number | null, { axis, span }: ColumnScale): { left: number; width: number } | null {
  if (!value || !span) return null;
  const width = Math.abs(value) / span;
  return { left: value > 0 ? axis : axis - width, width };
}

/** How strongly the pair grid tints a cell: full at 30 points or ten times. */
export const tint = (measure: Measure, value: number): number => Math.min(1, Math.abs(value) / (measure.kind === 'points' ? 30 : Math.log(10)));
