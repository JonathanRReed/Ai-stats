/**
 * Rules for "Six names, six dots", a daily at /play: six dots on the chart are numbered, six model
 * names are listed, and the player matches them. A check says how many are right and never which.
 * Pure and seeded, like the other daily rules.
 */
import { hashString, type BlockMark, type GameCandidate } from './daily-game';

export const DOT_COUNT = 6;
export const DOT_CHECKS = 4;

/* Dealing ------------------------------------------------------------------ */
type Placed = Pick<GameCandidate, 'key' | 'provider' | 'index' | 'cost'>;
/** The plot on a 390px phone, in pixels to a tenfold cost and to an Index point. Spacing is measured where it is tightest. */
const PHONE = { decade: 71, point: 1.8 };
export const dotGap = (a: Placed, b: Placed): number =>
  Math.hypot(Math.log10(a.cost / b.cost) * PHONE.decade, (a.index - b.index) * PHONE.point);

/**
 * How near a dot's closest neighbor may be, in those pixels. Close dots are the hard ones, so the
 * week closes in: Monday and Tuesday are wide, the weekend is tight. The least is one numbered dot's
 * width, so two never overlap on a phone.
 */
export type Spacing = { least: number; most: number };
export const SPACING: Record<'wide' | 'middle' | 'tight', Spacing> = {
  wide: { least: 34, most: 90 }, middle: { least: 27, most: 60 }, tight: { least: 22, most: 38 },
};
/** Day 0 was a Sunday. */
export const spacingFor = (day: number): Spacing => { const weekday = day % 7; return weekday === 0 || weekday === 6 ? SPACING.tight : weekday <= 2 ? SPACING.wide : SPACING.middle; };

const ATTEMPTS = 60;
/** One lab twice gives a newcomer something to reason with: its Haiku costs less than its Opus. Three times would give the rest away. */
const LAB_MOST = 2;

/** Six models from `pool`, cheapest first, which is also how the dots are numbered. Empty when no six fit. */
export function dealDots<T extends Placed>(pool: T[], seed: string, spacing: Spacing): T[] {
  const open = pool.filter((model) => model.cost > 0 && Number.isFinite(model.index));
  let kept: T[] = [];
  for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
    const rank = new Map(open.map((model) => [model.key, hashString(`${seed}:${attempt}:${model.key}`)]));
    const chosen: T[] = [];
    for (const model of [...open].sort((a, b) => rank.get(a.key)! - rank.get(b.key)! || a.key.localeCompare(b.key))) {
      if (chosen.filter((other) => other.provider === model.provider).length >= LAB_MOST) continue;
      const near = Math.min(...chosen.map((other) => dotGap(other, model)));
      if (chosen.length && (near < spacing.least || near > spacing.most)) continue;
      if (chosen.push(model) === DOT_COUNT) break;
    }
    if (chosen.length < DOT_COUNT) continue;
    kept = chosen;
    if (new Set(chosen.map((model) => model.provider)).size < DOT_COUNT) break;
  }
  return kept.sort((a, b) => a.cost - b.cost || a.index - b.index || a.key.localeCompare(b.key));
}

/** No model returns to the daily for this many days. */
const REST_DAYS = 3;
const chains = new Map<string, string[][]>();
/** The day's six, or none when the pool is too thin. */
export function dailyDots<T extends Placed>(pool: T[], day: number): T[] {
  if (!Number.isInteger(day) || day < 0) return [];
  const byKey = new Map(pool.map((model) => [model.key, model]));
  const chain = pool.map((model) => `${model.key}:${model.index}:${model.cost}`).join('\u0000'), days = chains.get(chain) ?? [];
  for (let current = days.length; current <= day; current++) {
    const resting = new Set(days.slice(Math.max(0, current - REST_DAYS)).flat());
    const rested = dealDots(pool.filter((model) => !resting.has(model.key)), `dots:${current}`, spacingFor(current));
    days.push((rested.length ? rested : dealDots(pool, `dots:${current}`, spacingFor(current))).map((model) => model.key));
  }
  chains.set(chain, days);
  return days[day].map((key) => byKey.get(key)!);
}

/* Playing ------------------------------------------------------------------ */
/**
 * `keys` are the models behind dots 1 to 6. `placed` is the name on each dot, by key, and `checks`
 * holds every arrangement that was checked.
 */
export type DotsPlay = { keys: string[]; placed: Array<string | null>; checks: string[][] };
export const newDots = (keys: string[]): DotsPlay => ({ keys, placed: keys.map(() => null), checks: [] });

export const rightIn = (keys: string[], names: Array<string | null>): number => names.filter((name, dot) => name === keys[dot]).length;
export const dotsSolved = (play: DotsPlay): boolean => play.checks.length > 0 && rightIn(play.keys, play.checks.at(-1)!) === play.keys.length;
export const dotsOver = (play: DotsPlay): boolean => play.checks.length >= DOT_CHECKS || dotsSolved(play);
/** The check that already tried this arrangement, or -1. */
export const triedAt = (play: DotsPlay): number => play.checks.findIndex((names) => names.every((name, dot) => name === play.placed[dot]));

/** Puts a name on a dot. A name that was on another dot swaps with whatever was here; one from the list sends it back there. */
export function putName(play: DotsPlay, name: string, dot: number): DotsPlay {
  if (dotsOver(play) || !play.keys.includes(name)) return play;
  const from = play.placed.indexOf(name), placed = [...play.placed];
  if (from >= 0) placed[from] = placed[dot];
  placed[dot] = name;
  return { ...play, placed };
}
/** Spends a check on the names as they stand. Nothing happens until all six are down, or when they were checked before. */
export function checkDots(play: DotsPlay): DotsPlay {
  if (dotsOver(play) || play.placed.includes(null) || triedAt(play) >= 0) return play;
  return { ...play, checks: [...play.checks, play.placed as string[]] };
}

/** Half right or better is a near miss. */
export const checkMark = (right: number, total: number, first: boolean): BlockMark => (right === total ? (first ? 'bull' : 'hit') : right * 2 >= total ? 'near' : 'miss');

const isKeys = (value: unknown): value is string[] => Array.isArray(value) && value.length === DOT_COUNT && value.every((item) => typeof item === 'string') && new Set(value).size === DOT_COUNT;
export function isDotsPlay(value: unknown): value is DotsPlay {
  if (!value || typeof value !== 'object') return false;
  const { keys, placed, checks } = value as Partial<DotsPlay>;
  if (!isKeys(keys) || !Array.isArray(placed) || placed.length !== DOT_COUNT || !Array.isArray(checks) || checks.length > DOT_CHECKS) return false;
  const names = placed.filter((name) => name !== null);
  return names.every((name) => keys.includes(name)) && new Set(names).size === names.length
    && checks.every((tried, index) => isKeys(tried) && tried.every((name) => keys.includes(name)) && (index === checks.length - 1 || rightIn(keys, tried) < DOT_COUNT));
}

export type DotsStats = { days: number; solved: number; checks: number; lastDay: number | null };
export const emptyDotsStats = (): DotsStats => ({ days: 0, solved: 0, checks: 0, lastDay: null });
export const isDotsStats = (value: unknown): value is DotsStats =>
  Boolean(value) && typeof value === 'object' && ['days', 'solved', 'checks'].every((key) => Number.isInteger((value as Record<string, unknown>)[key]));
/** Adds a finished day once. `checks` adds up the checks of solved days only. */
export function recordDotsDay(stats: DotsStats, day: number, play: DotsPlay): DotsStats {
  if (!dotsOver(play) || (stats.lastDay !== null && day <= stats.lastDay)) return stats;
  const solved = dotsSolved(play);
  return { days: stats.days + 1, solved: stats.solved + Number(solved), checks: stats.checks + (solved ? play.checks.length : 0), lastDay: day };
}
