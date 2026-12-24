/**
 * The Today set at /play: which releases and pairs a UTC day deals, how far a player has got, and
 * the one share text for the day. Pure and seeded, like the rest of the game rules.
 */
import { blockRow, dailyPick, hashString, placementError, placementScore, PLACE_MAX, puzzleNumber, scoreMark, scoreTier, type BlockMark } from './daily-game';
import { checkMark, dotsOver, dotsSolved, DOT_CHECKS, DOT_COUNT, rightIn, type DotsPlay } from './daily-dots';
import { LINEUP_CARDS } from './daily-lineup';
import { MONTH_ROUNDS } from './daily-month';
import { gapBand, lowestHash, pickRight, questionFor, type Answer, type PairModel, type Question } from './higher-lower';

export const PAIR_COUNT = 10;
export const PLACE_ROUNDS = 5;
/** How many past days can be replayed. */
export const ARCHIVE_DAYS = 14;

/** Past days open to replay, newest first. Never before the first puzzle. */
export function archiveDays(today: number): number[] {
  return Array.from({ length: Math.min(ARCHIVE_DAYS, Math.max(0, today)) }, (_, index) => today - 1 - index);
}

/* Place the release: five releases a day. */
const REST_DAYS = 3;
const placeCache = new Map<string, string[][]>();
/** The four releases after the first, for every day up to `day`. None returns within three days. */
function extraPlacements(keys: string[], day: number): string[] {
  const cacheKey = keys.join('\u0000');
  const days = placeCache.get(cacheKey) ?? [];
  for (let current = days.length; current <= day; current++) {
    const resting = new Set(days.slice(Math.max(0, current - REST_DAYS)).flat());
    const ranked = [...keys].sort((a, b) => hashString(`place5:${current}:${a}`) - hashString(`place5:${current}:${b}`) || a.localeCompare(b));
    days.push([...ranked.filter((key) => !resting.has(key)), ...ranked.filter((key) => resting.has(key))].slice(0, PLACE_ROUNDS + 1));
  }
  placeCache.set(cacheKey, days);
  return days[day];
}

/**
 * Opens the day on the releases a player has most to go on: the lab with the most earlier models
 * first. It reads only what is on screen, so the order gives nothing away.
 */
export function easiestFirst<T extends { key: string; provider: string; release: string | null }>(targets: T[], pool: T[]): T[] {
  const history = (target: T) => pool.filter((item) => item.provider === target.provider && item.release !== null && target.release !== null && item.release < target.release).length;
  return [...targets].sort((a, b) => history(b) - history(a) || a.key.localeCompare(b.key));
}

/**
 * Today's releases, first to last. The first is the same one the single-shot version picked, so a
 * pick made before this mode had five rounds still counts. `avoid` holds the answers of the game about the dots.
 */
export function placeTargets<T extends { key: string }>(pool: T[], day: number, avoid: Iterable<string> = []): T[] {
  if (!pool.length || !Number.isInteger(day) || day < 0) return [];
  const byKey = new Map(pool.map((item) => [item.key, item]));
  const skip = new Set(avoid);
  const first = dailyPick(pool, day, 'place');
  const chosen: T[] = first && !skip.has(first.key) ? [first] : [];
  for (const key of extraPlacements([...byKey.keys()].sort(), day)) {
    if (chosen.length >= PLACE_ROUNDS) break;
    if (!skip.has(key) && !chosen.some((item) => item.key === key)) chosen.push(byKey.get(key)!);
  }
  // Six answers to avoid can use up the day's spare, so the rest of the pool fills in.
  while (chosen.length < PLACE_ROUNDS) {
    const open = pool.filter((item) => !skip.has(item.key) && !chosen.includes(item));
    if (!open.length) break;
    chosen.push(lowestHash(open, `place5:${day}`));
  }
  return chosen;
}

/* Higher or lower: ten pairs, the same for everyone, closer as they go. */
export type Pair = { question: Question; left: string; right: string };
/** Two pairs at each of the five difficulty steps. These are rounds the endless gap bands are read at. */
const RAMP = [1, 3, 4, 6, 7, 10, 11, 15, 16, 20];

/**
 * Ten pairs for a UTC day. Each pair is picked on its own, so a model entering or leaving the pool
 * moves few pairs. `avoid` holds today's answers in the other games, which a shown value would spoil.
 */
export function dailyPairs(pool: PairModel[], day: number, avoid: Iterable<string> = []): Pair[] {
  const skip = new Set(avoid);
  const kept = pool.filter((model) => !skip.has(model.key));
  const open = kept.length >= PAIR_COUNT * 2 ? kept : pool;
  const sorted = [...open].sort((a, b) => a.index - b.index || a.key.localeCompare(b.key));
  const trim = Math.floor(sorted.length / 5);
  const middle = sorted.slice(trim, sorted.length - trim);
  if (!middle.length || !Number.isInteger(day) || day < 0) return [];

  const seed = hashString(`daily-pairs:${day}`);
  const used: string[] = [];
  const pairs: Pair[] = [];
  for (let number = 1; number <= PAIR_COUNT; number++) {
    const fresh = middle.filter((model) => !used.includes(model.key));
    const left = lowestHash(fresh.length ? fresh : middle, `${seed}:left:${number}`);
    const rest = open.filter((model) => model.key === left.key || !used.includes(model.key));
    const asked = questionFor(seed, number);
    for (const question of [asked, asked === 'index' ? 'cost' : 'index'] as const) {
      const right = pickRight(rest, left, question, number, seed, used, gapBand(question, RAMP[number - 1]));
      if (!right) continue;
      pairs.push({ question, left: left.key, right: right.key });
      used.push(left.key, right.key);
      break;
    }
  }
  return pairs;
}

/* What a browser has done with one day's set. */
export type PairsPlay = { pairs: Pair[]; marks: BlockMark[]; picks: Answer[] };
export type PlacePlay = { keys: string[]; picks: number[]; scores: number[]; hinted: number[] };

const isRecord = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === 'object';
export function isPairsPlay(value: unknown): value is PairsPlay {
  if (!isRecord(value)) return false;
  const { pairs, marks, picks } = value as Partial<PairsPlay>;
  return Array.isArray(pairs) && pairs.length > 0 && pairs.length <= PAIR_COUNT &&
    pairs.every((pair) => isRecord(pair) && typeof pair.left === 'string' && typeof pair.right === 'string' && (pair.question === 'index' || pair.question === 'cost')) &&
    Array.isArray(marks) && Array.isArray(picks) && marks.length === picks.length && marks.length <= pairs.length &&
    marks.every((mark) => mark === 'hit' || mark === 'miss') && picks.every((pick) => pick === 'higher' || pick === 'lower');
}
export function isPlacePlay(value: unknown): value is PlacePlay {
  if (!isRecord(value)) return false;
  const { keys, picks, scores, hinted } = value as Partial<PlacePlay>;
  const numbers = (list: unknown): list is number[] => Array.isArray(list) && list.every((item) => typeof item === 'number' && Number.isFinite(item));
  return Array.isArray(keys) && keys.length > 0 && keys.length <= PLACE_ROUNDS && keys.every((key) => typeof key === 'string') &&
    numbers(picks) && numbers(scores) && numbers(hinted) && picks.length === scores.length && picks.length <= keys.length;
}

/** `picks` are months as one number (see monthOf), so a longer timeline never moves a stored guess. */
export type MonthPlay = { keys: string[]; picks: number[]; scores: number[] };
export function isMonthPlay(value: unknown): value is MonthPlay {
  if (!isRecord(value)) return false;
  const { keys, picks, scores } = value as Partial<MonthPlay>;
  const numbers = (list: unknown): list is number[] => Array.isArray(list) && list.every((item) => typeof item === 'number' && Number.isFinite(item));
  return Array.isArray(keys) && keys.length > 0 && keys.length <= MONTH_ROUNDS && keys.every((key) => typeof key === 'string') &&
    numbers(picks) && numbers(scores) && picks.length === scores.length && picks.length <= keys.length;
}

/** `keys` starts with the card already on the table; `picks` are the gaps chosen, one per card after it. */
export type LineupPlay = { keys: string[]; picks: number[]; marks: BlockMark[] };
export function isLineupPlay(value: unknown): value is LineupPlay {
  if (!isRecord(value)) return false;
  const { keys, picks, marks } = value as Partial<LineupPlay>;
  return Array.isArray(keys) && keys.length > 1 && keys.length <= LINEUP_CARDS + 1 && keys.every((key) => typeof key === 'string') &&
    Array.isArray(picks) && Array.isArray(marks) && picks.length === marks.length && marks.length < keys.length &&
    picks.every((pick, step) => Number.isInteger(pick) && pick >= 0 && pick <= step + 1) && marks.every((mark) => mark === 'hit' || mark === 'near' || mark === 'miss');
}

export const totalScore = (scores: number[]): number => scores.reduce((sum, score) => sum + score, 0);
export const formatScore = (score: number): string => score.toLocaleString('en-US');

/** Every daily there has been. A game that is no longer dealt stays here, so its saved days still open and still count for a streak. */
export type DailyId = 'pairs' | 'lineup' | 'dots' | 'name' | 'place' | 'budget' | 'month';
export const DAILY_IDS: DailyId[] = ['pairs', 'lineup', 'dots', 'name', 'place', 'budget', 'month'];
/** The two games every set opens with, and the ones that take turns to be the third. A day holds Six names, six dots or the Name the dot it replaced, never both. */
export const SET_FIRST: DailyId[] = ['pairs', 'lineup'];
export const SET_THIRD: DailyId[] = ['dots', 'name', 'place', 'budget'];

/**
 * A day's games: the three that make its set, and the others it can still be played with. Those are
 * extras, so nothing counts them as unfinished. `offered` is what the day holds.
 */
export type DayGames = { set: DailyId[]; more: DailyId[] };
export function dayGames(day: number, offered: DailyId[]): DayGames {
  const turns = SET_THIRD.filter((id) => offered.includes(id)), third = turns[day % turns.length];
  const set = [...SET_FIRST, third].filter((id) => offered.includes(id));
  return { set, more: offered.filter((id) => !set.includes(id)) };
}
/** Where a link to a game the day does not hold leads: to the one that took its place, or the one that had it before. */
export const INSTEAD: Partial<Record<DailyId, DailyId>> = { month: 'lineup', name: 'dots', dots: 'name' };
export const DAILY_NAMES: Record<DailyId, string> = {
  pairs: 'Higher or lower', dots: 'Six names, six dots', name: 'Name the dot', place: 'Place the release', month: 'Guess the month', lineup: 'Line up', budget: 'Under budget',
};
/** Where each game keeps a day in this browser. */
export const DAILY_SLOT: Record<DailyId, string> = { pairs: 'pairs', dots: 'dots', name: 'guess', place: 'place5', month: 'month', lineup: 'lineup', budget: 'budget' };

export type DailyStatus = {
  state: 'new' | 'playing' | 'done';
  /** Short readout: "7/10", "3 of 5", "3,850". Empty before the first move. */
  score: string;
  /** One square per step; steps not taken yet are null. */
  marks: Array<BlockMark | null>;
  hints: number;
  /** Said after the score when it is shared. */
  note?: string;
};

const padded = (marks: BlockMark[], length: number): Array<BlockMark | null> => Array.from({ length }, (_, index) => marks[index] ?? null);

export function pairsStatus(play: PairsPlay | null): DailyStatus {
  const marks = play?.marks ?? [], total = play?.pairs.length ?? PAIR_COUNT;
  const right = marks.filter((mark) => mark === 'hit').length;
  const state = !marks.length ? 'new' : marks.length >= total ? 'done' : 'playing';
  return { state, score: state === 'done' ? `${right}/${total}` : state === 'playing' ? `${marks.length} of ${total}` : '', marks: padded(marks, total), hints: 0 };
}

export function nameStatus(marks: BlockMark[], tries: number, hints = 0): DailyStatus {
  const hit = marks.includes('hit');
  const state = !marks.length ? 'new' : hit || marks.length >= tries ? 'done' : 'playing';
  return { state, score: state === 'done' ? `${hit ? marks.length : 'X'}/${tries}` : state === 'playing' ? `${marks.length} of ${tries}` : '', marks: padded(marks, tries), hints };
}

/** One square per check. The score is how many names were right on the last one. */
export function dotsStatus(play: DotsPlay | null): DailyStatus {
  const keys = play?.keys ?? [], checks = play?.checks ?? [], over = play !== null && dotsOver(play);
  const right = checks.map((names) => rightIn(keys, names));
  return {
    state: !checks.length ? 'new' : over ? 'done' : 'playing', score: over ? `${right.at(-1)}/${keys.length}` : checks.length ? `${checks.length} of ${DOT_CHECKS}` : '',
    marks: padded(right.map((count, index) => checkMark(count, DOT_COUNT, index === 0)), DOT_CHECKS), hints: 0,
    ...(over && dotsSolved(play) ? { note: `in ${checks.length} ${checks.length === 1 ? 'check' : 'checks'}` } : {}),
  };
}

export function placeStatus(play: PlacePlay | null): DailyStatus {
  const scores = play?.scores ?? [], total = play?.keys.length ?? PLACE_ROUNDS;
  const state = !scores.length ? 'new' : scores.length >= total ? 'done' : 'playing';
  return {
    state, score: state === 'done' ? formatScore(totalScore(scores)) : state === 'playing' ? `${scores.length} of ${total}` : '',
    marks: padded(scores.map(scoreMark), total), hints: play?.hinted.length ?? 0,
  };
}

export function monthStatus(play: MonthPlay | null): DailyStatus {
  const scores = play?.scores ?? [], total = play?.keys.length ?? MONTH_ROUNDS;
  const state = !scores.length ? 'new' : scores.length >= total ? 'done' : 'playing';
  return {
    state, score: state === 'done' ? formatScore(totalScore(scores)) : state === 'playing' ? `${scores.length} of ${total}` : '',
    marks: padded(scores.map(scoreMark), total), hints: 0,
  };
}

export function lineupStatus(play: LineupPlay | null): DailyStatus {
  const marks = play?.marks ?? [], total = play ? play.keys.length - 1 : LINEUP_CARDS;
  const state = !marks.length ? 'new' : marks.length >= total ? 'done' : 'playing';
  return {
    state, score: state === 'done' ? `${marks.filter((mark) => mark === 'hit').length}/${total}` : state === 'playing' ? `${marks.length} of ${total}` : '',
    marks: padded(marks, total), hints: 0,
  };
}

const shareRow = (status: DailyStatus): string => blockRow(status.marks.filter((mark): mark is BlockMark => mark !== null));
const shareScore = (id: DailyId, status: DailyStatus): string => (id === 'place' || id === 'month' ? `${status.score}/${formatScore(PLACE_MAX * status.marks.length)}` : status.note ? `${status.score} ${status.note}` : status.score);
const hints = (count: number) => (count ? ` (${count} ${count === 1 ? 'hint' : 'hints'})` : '');

/** One game's share text: its score and squares, never an answer. */
export function dailyResultText(id: DailyId, day: number, status: DailyStatus, url: string): string {
  return [`AI Stats daily #${puzzleNumber(day)} · ${DAILY_NAMES[id]} · ${shareScore(id, status)}${hints(status.hints)}`,
    shareRow(status), url].join('\n');
}

/** Everything finished today in one block of text, the set first. Null when nothing is finished. */
export function todayShareText(day: number, statuses: Partial<Record<DailyId, DailyStatus>>, url: string, games: DailyId[] = DAILY_IDS): string | null {
  const lines = games.flatMap((id) => {
    const status = statuses[id];
    if (!status || status.state !== 'done') return [];
    return [`${shareRow(status)} ${DAILY_NAMES[id]} ${shareScore(id, status)}${hints(status.hints)}`];
  });
  return lines.length ? [`AI Stats #${puzzleNumber(day)}`, ...lines, url].join('\n') : null;
}

/**
 * A pick made when Place the release had one shot a day becomes round one of five, scored the new
 * way. `keys` is today's list; `first` is the release that pick was made on.
 */
export function fromSingleShot(keys: string[], first: string, pick: number, actual: number, hinted: boolean): PlacePlay {
  return {
    keys: [first, ...keys.filter((key) => key !== first)].slice(0, PLACE_ROUNDS),
    picks: [pick], scores: [placementScore(placementError(pick, actual))], hinted: hinted ? [0] : [],
  };
}

/**
 * Lifetime Place the release numbers. `played`, `totalError` and `best` count single releases, as
 * they did when a day held one, so earlier numbers carry straight over.
 */
export type PlaceStats = { played: number; totalError: number; best: number | null; lastDay: number | null; fullDay?: number; days?: number; bestTotal?: number };
export const emptyPlaceStats = (): PlaceStats => ({ played: 0, totalError: 0, best: null, lastDay: null });
export const isPlaceStats = (value: unknown): value is PlaceStats =>
  isRecord(value) && Number.isInteger(value.played) && typeof value.totalError === 'number';

/** Adds a finished five-release day once. `errors` is the miss of each release, in order. */
export function recordPlaceDay(stats: PlaceStats, day: number, errors: number[], total: number): PlaceStats {
  if (stats.fullDay === day || (stats.lastDay !== null && day < stats.lastDay)) return stats;
  // A single-shot pick already counted today is not added a second time.
  const added = stats.lastDay === day ? errors.slice(1) : errors;
  const misses = stats.best === null ? added : [stats.best, ...added];
  return {
    played: stats.played + added.length,
    totalError: stats.totalError + added.reduce((sum, error) => sum + error, 0),
    best: misses.length ? Math.min(...misses) : null,
    lastDay: day, fullDay: day, days: (stats.days ?? 0) + 1, bestTotal: Math.max(stats.bestTotal ?? 0, total),
  };
}

export type PairsStats = { played: number; right: number; best: number; lastDay: number | null };
export const emptyPairsStats = (): PairsStats => ({ played: 0, right: 0, best: 0, lastDay: null });
export const isPairsStats = (value: unknown): value is PairsStats =>
  isRecord(value) && Number.isInteger(value.played) && Number.isInteger(value.right) && Number.isInteger(value.best);
export function recordPairsDay(stats: PairsStats, day: number, right: number): PairsStats {
  if (stats.lastDay !== null && day <= stats.lastDay) return stats;
  return { played: stats.played + 1, right: stats.right + right, best: Math.max(stats.best, right), lastDay: day };
}

/** How big the moment is, so every game answers the same size of thing the same way. */
export type Moment = 'miss' | 'small' | 'medium' | 'large';
const TIER_MOMENTS = { bullseye: 'large', close: 'medium', near: 'small', far: 'miss' } as const;
export const placementMoment = (score: number): Moment => TIER_MOMENTS[scoreTier(score)];
/** A finished day of pairs or releases, by how much of what was on offer it won. */
export const totalMoment = (got: number, max: number): Moment => (got >= max ? 'large' : got >= max * 0.8 ? 'medium' : 'small');
export const dotMoment = (won: boolean, guesses: number): Moment => (!won ? 'miss' : guesses === 1 ? 'large' : 'medium');
