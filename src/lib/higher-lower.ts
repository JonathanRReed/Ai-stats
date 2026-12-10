/**
 * Rules for "Higher or lower", the endless mode at /play. Pure and seeded: the same pool and
 * seed always give the same run, and nothing here reads the clock, storage or the network.
 */
import { FILLED, EMPTY, hashString, type GameCandidate } from './daily-game';

export type Question = 'index' | 'cost';
export type Answer = 'higher' | 'lower';
export type PairModel = Pick<GameCandidate, 'key' | 'index' | 'cost'>;
export type Round = {
  /** 1 for the first question of a run, so the streak before it is number - 1. */
  number: number;
  question: Question;
  /** Candidate key of the model whose value is shown. */
  left: string;
  /** Candidate key of the model whose value is hidden. */
  right: string;
  /** Keys already used this run, oldest first. */
  seen: string[];
};

/** The first rounds ask about the Index only. This round introduces the cost question. */
export const FIRST_COST_ROUND = 4;

/** Cost as the page prints it, so two values that look equal are treated as equal. */
export function shownCost(value: number): string {
  return '$' + (value < 0.01 ? value.toFixed(4) : value < 0.1 ? value.toFixed(3) : value.toFixed(2));
}
/** The compared value at the precision the player sees. */
export const shownValue = (model: PairModel, question: Question): number =>
  question === 'index' ? Number(model.index.toFixed(1)) : Number(shownCost(model.cost).slice(1));

export function correctAnswer(left: PairModel, right: PairModel, question: Question): Answer {
  return shownValue(right, question) > shownValue(left, question) ? 'higher' : 'lower';
}

export function questionFor(seed: number, round: number): Question {
  let question: Question = 'index';
  for (let current = FIRST_COST_ROUND; current <= round; current++) {
    question = current === FIRST_COST_ROUND ? 'cost'
      // About one round in three, and never two cost rounds in a row.
      : question === 'index' && hashString(`${seed}:question:${current}`) % 2 === 0 ? 'cost' : 'index';
  }
  return question;
}

/**
 * How far apart the two values should be. Index gaps are in points, cost gaps are the ratio of
 * the dearer to the cheaper. Pairs start easy and close in as the streak grows.
 */
const TIERS: Array<{ until: number; index: [number, number]; cost: [number, number] }> = [
  // Capped at the top too: a gap nobody could miss is not a decision.
  { until: 3, index: [14, 24], cost: [8, 40] },
  { until: 6, index: [9, 18], cost: [5, 20] },
  { until: 10, index: [5, 10], cost: [3, 8] },
  { until: 15, index: [3, 6], cost: [1.8, 4] },
  // Never closer than two Index points or a quarter on cost: one point apart is a coin flip.
  { until: Infinity, index: [2, 3], cost: [1.25, 2] },
];
export const tierFor = (round: number): number => TIERS.findIndex((tier) => round <= tier.until);
export const gapBand = (question: Question, round: number): [number, number] => TIERS[tierFor(round)][question];

export function gapBetween(a: PairModel, b: PairModel, question: Question): number {
  const x = shownValue(a, question), y = shownValue(b, question);
  if (question === 'index') return Number(Math.abs(x - y).toFixed(1));
  return Math.max(x, y) / Math.min(x, y);
}

export function lowestHash<T extends { key: string }>(items: T[], salt: string): T {
  let best = items[0], bestHash = Infinity;
  for (const item of items) {
    const hash = hashString(`${salt}:${item.key}`);
    if (hash < bestHash) { best = item; bestHash = hash; }
  }
  return best;
}

/** The model to ask about next to `left`, with a gap inside `band` where one exists. */
export function pickRight(pool: PairModel[], left: PairModel, question: Question, round: number, seed: number, seen: string[], band = gapBand(question, round)): PairModel | null {
  const open = pool.filter((model) => model.key !== left.key && shownValue(model, question) !== shownValue(left, question));
  if (!open.length) return null;
  // Keep a model away for a third of the pool before it can come back.
  const recent = new Set(seen.slice(-Math.floor(pool.length / 3)));
  const fresh = open.filter((model) => !recent.has(model.key));
  const usable = fresh.length ? fresh : open;

  // A coin decides the answer first, so "lower" is not the safe call at the top of the range.
  const wanted: Answer = hashString(`${seed}:direction:${round}`) % 2 === 0 ? 'higher' : 'lower';
  const [min, max] = band;
  const inBand = usable.filter((model) => { const gap = gapBetween(left, model, question); return gap >= min && gap <= max; });
  const salt = `${seed}:right:${round}`;
  const wantedInBand = inBand.filter((model) => correctAnswer(left, model, question) === wanted);
  if (wantedInBand.length) return lowestHash(wantedInBand, salt);
  if (inBand.length) return lowestHash(inBand, salt);
  // Nothing in the band: take the closest gap to it that exists.
  const miss = (model: PairModel) => { const gap = gapBetween(left, model, question); return gap < min ? min / gap : gap / max; };
  const nearest = Math.min(...usable.map(miss));
  return lowestHash(usable.filter((model) => miss(model) <= nearest * 1.1), salt);
}

/** Opens a run from the middle of the pool, so either answer is possible. Null when no pair can be made. */
export function firstRound(pool: PairModel[], seed: number): Round | null {
  const sorted = [...pool].sort((a, b) => a.index - b.index || a.key.localeCompare(b.key));
  const trim = Math.floor(sorted.length / 5);
  const middle = sorted.slice(trim, sorted.length - trim);
  if (!middle.length) return null;
  const left = lowestHash(middle, `${seed}:left`);
  const right = pickRight(pool, left, 'index', 1, seed, [left.key]);
  return right ? { number: 1, question: 'index', left: left.key, right: right.key, seen: [left.key, right.key] } : null;
}

/** After a correct answer the revealed model becomes the one on the left. */
export function nextRound(pool: PairModel[], previous: Round, seed: number): Round | null {
  const left = pool.find((model) => model.key === previous.right);
  if (!left) return null;
  const number = previous.number + 1;
  let question = questionFor(seed, number);
  let right = pickRight(pool, left, question, number, seed, previous.seen);
  if (!right) {
    question = question === 'index' ? 'cost' : 'index';
    right = pickRight(pool, left, question, number, seed, previous.seen);
  }
  return right ? { number, question, left: left.key, right: right.key, seen: [...previous.seen, right.key] } : null;
}

const MAX_BLOCKS = 20;
/** Plain-text summary for "Copy result": one filled block per right answer, then the miss. */
export function streakResultText(streak: number, url: string, hints = 0): string {
  const row = streak > MAX_BLOCKS ? FILLED.repeat(MAX_BLOCKS) + '+' : FILLED.repeat(streak) + EMPTY;
  const note = hints > 0 ? ` · ${hints} ${hints === 1 ? 'hint' : 'hints'}` : '';
  return [`AI Stats higher or lower · ${streak} in a row${note}`, row, url].join('\n');
}

/* A run is decided by its seed, so a link that carries one deals a friend the same pairs. */
export const challengeLink = (url: string, seed: number, score = 0): string => `${url}#endless-${seed}${score > 0 ? `-${score}` : ''}`;
const CHALLENGE = /^#?endless-(\d{1,10})(?:-(\d{1,4}))?$/;
export function challengeSeed(hash: string): number | null {
  const match = CHALLENGE.exec(hash);
  const seed = match ? Number(match[1]) : NaN;
  return Number.isInteger(seed) && seed < 0x7fffffff ? seed : null;
}
/** The run the sender made on this seed, to beat. 0 when the link carries none. */
export const challengeTarget = (hash: string): number => (challengeSeed(hash) === null ? 0 : Number(CHALLENGE.exec(hash)![2] ?? 0));

/** Reads the stored best streak; anything malformed counts as none. */
export function parseBest(raw: string | null): number {
  try {
    const value = raw ? (JSON.parse(raw) as { best?: unknown }).best : 0;
    return Number.isInteger(value) && (value as number) > 0 ? (value as number) : 0;
  } catch { return 0; }
}
