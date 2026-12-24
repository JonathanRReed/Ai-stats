/**
 * Rules for "Line up", a daily at /play: one dated release is on the table, and each new
 * one goes in where it belongs, before, between or after those already there. Pure and seeded.
 *
 * It reads the same dated releases as "Guess the month" (buildReleases in daily-month.ts).
 */
import { hashString, type BlockMark } from './daily-game';
import { ERAS, lineName, MONTH_LABS, monthOf, releaseName, timelineFor, type Release } from './daily-month';

/** Cards to place in a day. One more is already on the table. */
export const LINEUP_CARDS = 8;
export const LINEUP_LIVES = 3;

/* Which side of a card is right ------------------------------------------- */
/** Publishers can date one release a few days apart, so releases this close have no fixed order. */
export const TIE_DAYS = 14;
const DAY_MS = 86_400_000;
export const daysBetween = (from: string, to: string): number => Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS);

/**
 * True when `a` came out clearly before `b`: in an earlier month, and more than TIE_DAYS before.
 * Anything else is a tie, and either order is right.
 *
 * Ties don't chain (A may tie with B and B with C while A is clearly before C), but "clearly
 * before" does: if A is clearly before B and B clearly before C, A is clearly before C. So against
 * a line kept in date order, the cards clearly before a new one are always the first few and those
 * clearly after it the last few, and the right gaps are the unbroken run between them.
 */
export const clearlyBefore = (a: Release, b: Release): boolean =>
  monthOf(a.date) < monthOf(b.date) && daysBetween(a.date, b.date) > TIE_DAYS;

const byDate = (a: Release, b: Release): number => a.date.localeCompare(b.date) || a.key.localeCompare(b.key);
/** The line is always kept in date order, so a tie answered "the wrong way round" never leaves two dates reversed. */
export const lineOf = (cards: Release[]): Release[] => [...cards].sort(byDate);

/** Every right gap for a card, first to last. Gap 0 is before the first card, gap `line.length` after the last. */
export function rightGaps(line: Release[], card: Release): [first: number, last: number] {
  return [line.filter((item) => clearlyBefore(item, card)).length, line.length - line.filter((item) => clearlyBefore(card, item)).length];
}

export type Placed = {
  /** `near` is one place out. It still counts as a miss. */
  mark: Extract<BlockMark, 'hit' | 'near' | 'miss'>;
  /** Places out: below zero is too early, above is too late. */
  off: number;
  /** Where the card belongs on the line it was played into. */
  home: number;
};
export function judge(line: Release[], card: Release, gap: number): Placed {
  const [first, last] = rightGaps(line, card);
  const off = gap < first ? gap - first : gap > last ? gap - last : 0;
  return { mark: off === 0 ? 'hit' : Math.abs(off) === 1 ? 'near' : 'miss', off, home: line.filter((item) => byDate(item, card) < 0).length };
}

/**
 * How far out the last pick was, worked out again from what was saved. Null when a card has left the data,
 * or its dates have changed and the pick no longer earns the mark it was given.
 */
export function lastOff(byKey: ReadonlyMap<string, Release>, { keys, picks, marks }: { keys: string[]; picks: number[]; marks: BlockMark[] }): number | null {
  const cards = keys.slice(0, marks.length + 1).map((key) => byKey.get(key));
  const card = cards.pop(), pick = picks.at(-1);
  if (pick === undefined || !card || cards.some((item) => !item)) return null;
  const { off, mark } = judge(lineOf(cards as Release[]), card, pick);
  return mark === marks.at(-1) ? off : null;
}

/* Dealing ----------------------------------------------------------------- */
/** Sizes, cut-down versions and one-purpose models. Few people could date one, so a day leaves them out. */
const SIDE_MODEL = /\d(?:\.\d+)?[BM]\b|\b(?:nano|micro|lite|small|tiny|vl|omni|coder?|codex|vision|multimodal|voice|saba|mamba|nemo|cascade|speciale|terminus|exp|law|instant|v\d)\b|\d\.?\d?V\b/i;
export const isHeadline = (release: Release): boolean => !SIDE_MODEL.test(release.name);
/** The labs a day opens on: the first six of MONTH_LABS, the ones most people can place. */
const OPENING_LABS = new Set(MONTH_LABS.slice(0, 6));

const DAYS_A_MONTH = 30.44;
/** Months to the nearest card on the line. */
const nearest = (line: Release[], card: Release): number => Math.min(...line.map((item) => Math.abs(daysBetween(item.date, card.date)))) / DAYS_A_MONTH;

/** How far each of the day's cards may fall from its nearest neighbour, in months. Wide first, close at the end. */
const DAILY_STEPS: Array<[least: number, most: number]> = [[11, 60], [8, 60], [5, 14], [4, 10], [3, 7], [2, 5], [1.5, 3.5], [1, 2.5]];
/** The endless game closes in more slowly, because a run should last. */
const endlessStep = (step: number): [number, number] => { const most = Math.max(2, 24 * 0.86 ** step); return [most / 2.5, most * 2]; };

/** No two of a day's cards came out closer together than this, so every neighbour is clearly before or after. */
export const DAILY_GAP_DAYS = 30;
/** No release returns to the daily for this many days. */
const REST_DAYS = 4;
/** One release from each lab at most twice, and from each quarter at most twice, so no day is one lab or one season. */
const MOST_ALIKE = 2;
const quarterOf = (release: Release): number => Math.floor(monthOf(release.date) / 3);

/** An era first, then a release from it. Recent months hold most of the pool and would otherwise hold most of the cards. */
function draw(open: Release[], salt: string): Release | null {
  const eras = [...new Set(open.map((item) => ERAS.filter((start) => item.date >= start).length))]
    .sort((a, b) => hashString(`${salt}:era:${a}`) - hashString(`${salt}:era:${b}`));
  const inEra = open.filter((item) => ERAS.filter((start) => item.date >= start).length === eras[0]);
  return inEra.sort((a, b) => hashString(`${salt}:${a.key}`) - hashString(`${salt}:${b.key}`) || a.key.localeCompare(b.key))[0] ?? null;
}
/** One spelling for a release however a game writes it. */
const plainName = (name: string): string => lineName(releaseName(name) ?? name).toLowerCase();
/** The releases left once every one of these names is taken out. */
export function withoutNames(pool: Release[], names: Iterable<string>): Release[] {
  const out = new Set([...names].map(plainName));
  return pool.filter((item) => !out.has(plainName(item.name)));
}
/** The first of these filters to leave anything. */
const firstOf = (pool: Release[], filters: Array<(item: Release) => boolean>): Release[] => {
  for (const filter of filters) {
    const left = pool.filter(filter);
    if (left.length) return left;
  }
  return [];
};

/**
 * The day's nine releases: the one on the table, then eight to place, in order. The same for
 * everyone. `avoid` holds names whose date another of today's games asks for or prints.
 *
 * No two are ever within DAILY_GAP_DAYS or a tie, so each card of a day has exactly one right gap.
 */
export function lineupDeal(pool: Release[], day: number, avoid: Iterable<string> = []): Release[] {
  if (!Number.isInteger(day) || day < 0) return [];
  const skip = new Set([...avoid].map(plainName));
  const all = pool.filter((item) => isHeadline(item) && !skip.has(plainName(item.name)));
  const rested = all.filter((item) => hashString(`lineup-rest:${item.key}`) % REST_DAYS === day % REST_DAYS);
  // The first card sits in the middle of the timeline, so "before" and "after" both start open.
  const span = timelineFor(all), quarter = (span.last - span.first) / 4;
  const middle = (item: Release) => monthOf(item.date) >= span.first + quarter && monthOf(item.date) <= span.last - quarter && OPENING_LABS.has(item.lab);
  const first = draw(rested.filter(middle), `lineup:${day}:table`) ?? draw(firstOf(all, [middle, () => true]), `lineup:${day}:table`);
  if (!first) return [];
  const dealt = [first];
  for (let step = 0; step < LINEUP_CARDS; step++) {
    const [least, most] = DAILY_STEPS[step];
    const fits = (item: Release) => dealt.every((other) => Math.abs(daysBetween(item.date, other.date)) >= DAILY_GAP_DAYS && (clearlyBefore(item, other) || clearlyBefore(other, item))) &&
      dealt.filter((other) => other.lab === item.lab).length < MOST_ALIKE && dealt.at(-1)!.lab !== item.lab &&
      dealt.filter((other) => quarterOf(other) === quarterOf(item)).length < MOST_ALIKE;
    const known = (item: Release) => step > 1 || OPENING_LABS.has(item.lab);
    const spaced = (item: Release) => nearest(dealt, item) >= least && nearest(dealt, item) <= most;
    const wide = (item: Release) => nearest(dealt, item) >= least;
    const card = draw(firstOf(rested, [(item) => fits(item) && known(item) && spaced(item)]), `lineup:${day}:${step}`)
      ?? draw(firstOf(all, [(item) => fits(item) && known(item) && spaced(item), (item) => fits(item) && wide(item), fits]), `lineup:${day}:${step}`);
    if (!card) break;
    dealt.push(card);
  }
  return dealt;
}

/** How long the endless line grows before cut-down and one-purpose models join the deal. */
const SIDE_MODELS_FROM = 12;
/** The next card of an endless run, or null once everything is on the line. */
export function endlessCard(pool: Release[], seed: number, line: Release[], previous?: Release): Release | null {
  const salt = `lineup-endless:${seed}:${line.length}`;
  const on = new Set(line.map((item) => item.key));
  const off = pool.filter((item) => !on.has(item.key));
  if (!line.length) {
    const headline = off.filter((item) => isHeadline(item) && OPENING_LABS.has(item.lab));
    return draw(headline.length ? headline : off, salt);
  }
  const step = line.length - 1;
  const [least, most] = endlessStep(step);
  const known = (item: Release) => (step >= SIDE_MODELS_FROM || isHeadline(item)) && (step > 1 || OPENING_LABS.has(item.lab));
  const other = (item: Release) => item.lab !== previous?.lab;
  const spaced = (item: Release) => nearest(line, item) >= least && nearest(line, item) <= most;
  // A card that ties with one on the line is half given away, so it is dealt only when nothing else is left.
  const sharp = (item: Release) => { const [first, last] = rightGaps(line, item); return first === last; };
  return draw(firstOf(off, [
    (item) => known(item) && other(item) && spaced(item) && sharp(item),
    (item) => known(item) && other(item) && sharp(item) && nearest(line, item) >= least,
    (item) => known(item) && other(item) && sharp(item),
    (item) => other(item) && sharp(item),
    (item) => { const [first, last] = rightGaps(line, item); return last - first <= 1; },
    () => true,
  ]), salt);
}

/* The table --------------------------------------------------------------- */
/**
 * Which gap a point along the line means. The line has one place more than it has cards, so the
 * places touch and there is no dead space between them: the nearest gap always answers.
 */
export const gapAt = (offset: number, length: number, cards: number): number =>
  Math.min(cards, Math.max(0, Math.floor(offset / (length / (cards + 1)))));

/** Where a date sits along the ruler, from 0 at the first month to 1 at the end of the last. */
export function shareOfSpan(date: string, span: { first: number; last: number }): number {
  const start = Date.UTC(Math.floor(span.first / 12), span.first % 12), end = Date.UTC(Math.floor(span.last / 12), (span.last % 12) + 1);
  return Math.min(1, Math.max(0, (Date.parse(date) - start) / (end - start)));
}

/* What a card teaches ------------------------------------------------------ */
/** "12 days", "5 weeks", "7 months". */
export function elapsed(days: number): string {
  const size = Math.abs(days);
  const [count, unit] = size < 14 ? [size, 'day'] : size < 60 ? [Math.round(size / 7), 'week'] : [Math.round(size / DAYS_A_MONTH), 'month'];
  return `${count} ${unit}${count === 1 ? '' : 's'}`;
}
const after = (days: number, name: string): string => (days === 0 ? `the same day as ${name}` : `${elapsed(days)} after ${name}`);

/** "Right.", or how far out it was and which way. */
export function verdict({ off }: Pick<Placed, 'off'>): string {
  const places = Math.abs(off);
  return off === 0 ? 'Right.' : `${places === 1 ? 'One place' : `${places} places`} too ${off < 0 ? 'early' : 'late'}.`;
}
/** Says so when either order was right, naming the closest card the new one ties with. Null when there is no tie. */
export function tieSentence(line: Release[], card: Release): string | null {
  const apart = (item: Release) => Math.abs(daysBetween(item.date, card.date));
  const tied = line.filter((item) => item.key !== card.key && !clearlyBefore(item, card) && !clearlyBefore(card, item)).sort((a, b) => apart(a) - apart(b))[0];
  if (!tied) return null;
  const when = apart(tied) === 0 ? 'the same day' : apart(tied) > TIE_DAYS ? 'in the same month' : `${elapsed(apart(tied))} apart`;
  return `${card.name} and ${tied.name} came out ${when}, so either order is right.`;
}
/** The gap to the cards either side, once it is where it belongs. */
export function gapSentence(line: Release[], card: Release): string {
  const at = line.findIndex((item) => item.key === card.key);
  const before = line[at - 1], next = line[at + 1];
  const parts = [before ? after(daysBetween(before.date, card.date), before.name) : '',
    next ? (daysBetween(card.date, next.date) === 0 ? `the same day as ${next.name}` : `${elapsed(daysBetween(card.date, next.date))} before ${next.name}`) : ''].filter(Boolean);
  return parts.length ? `${card.name} came out ${parts.join(' and ')}.` : '';
}
/**
 * One more true thing about the card, or null: what its lab already had out, and the two
 * releases' Index or price as listed now. Only numbers recorded for both are compared.
 *
 * `asked` holds names a game of the day still asks about, this one's later cards included. The fact
 * never names one of them, and says nothing of the card's own numbers when it is one.
 */
export function lineupFact(pool: Release[], card: Release, format: { index: (value: number) => string; price: (value: number) => string }, asked: Iterable<string> = []): string | null {
  const quiet = new Set([...asked].map(plainName));
  const earlier = pool.filter((item) => item.lab === card.lab && item.date < card.date && !quiet.has(plainName(item.name)));
  const last = earlier.at(-1);
  if (!last) return null;
  const age = `${card.lab} had ${last.name} out ${elapsed(daysBetween(last.date, card.date))} before`;
  if (quiet.has(plainName(card.name))) return `${age}.`;
  if (last.index !== null && card.index !== null) {
    const [from, to] = [format.index(last.index), format.index(card.index)];
    return from === to ? `${age}. Both are at Index ${to}.` : `${age}. Its Index is ${from}, this one’s is ${to}.`;
  }
  if (last.price !== null && card.price !== null) {
    const [from, to] = [format.price(last.price), format.price(card.price)];
    return from === to ? `${age}. Both list at ${to} per 1M tokens.` : `${age}. It lists at ${from} per 1M tokens, this one at ${to}.`;
  }
  return `${age}.`;
}

/** The right answer with the least room: how many days separated it from its nearest neighbour when it was played. */
export function tightestCall(dealt: Release[], marks: BlockMark[]): { card: Release; neighbour: Release; days: number } | null {
  let best: { card: Release; neighbour: Release; days: number } | null = null;
  marks.forEach((mark, step) => {
    const card = dealt[step + 1];
    if (mark !== 'hit' || !card) return;
    for (const neighbour of dealt.slice(0, step + 1)) {
      const days = Math.abs(daysBetween(neighbour.date, card.date));
      if (!best || days < best.days) best = { card, neighbour, days };
    }
  });
  return best;
}

/* The endless run --------------------------------------------------------- */
/** `keys` holds the card on the table, then every card dealt, the one in hand last. */
export type LineupRun = { seed: number; keys: string[]; marks: BlockMark[] };
export const livesLeft = (marks: BlockMark[]): number => Math.max(0, LINEUP_LIVES - marks.filter((mark) => mark !== 'hit').length);
export const placedRight = (marks: BlockMark[]): number => marks.filter((mark) => mark === 'hit').length;
export const currentStreak = (marks: BlockMark[]): number => marks.length - 1 - marks.findLastIndex((mark) => mark !== 'hit');
export function longestStreak(marks: BlockMark[]): number {
  let run = 0, longest = 0;
  for (const mark of marks) { run = mark === 'hit' ? run + 1 : 0; longest = Math.max(longest, run); }
  return longest;
}
export function newLineupRun(pool: Release[], seed: number): LineupRun | null {
  const table = endlessCard(pool, seed, []);
  const next = table && endlessCard(pool, seed, [table], table);
  return table && next ? { seed, keys: [table.key, next.key], marks: [] } : null;
}
const isMark = (value: unknown): value is BlockMark => value === 'hit' || value === 'near' || value === 'miss';
/** A stored run is used only when every card on it is still in the data and it has a card left to place. */
export function isLineupRun(value: unknown, known: (key: string) => boolean): value is LineupRun {
  const run = value as LineupRun | null;
  return Boolean(run) && typeof run === 'object' && Number.isInteger(run!.seed) && Array.isArray(run!.keys) && Array.isArray(run!.marks) &&
    run!.keys.length === run!.marks.length + 2 && new Set(run!.keys).size === run!.keys.length &&
    run!.keys.every((key) => typeof key === 'string' && known(key)) && run!.marks.every(isMark) && livesLeft(run!.marks) > 0;
}
export type LineupBest = { placed: number; streak: number };
export const isLineupBest = (value: unknown): value is LineupBest =>
  Boolean(value) && typeof value === 'object' && Number.isInteger((value as LineupBest).placed) && Number.isInteger((value as LineupBest).streak);
