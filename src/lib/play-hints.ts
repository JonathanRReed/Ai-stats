/**
 * Opt-in hints for the /play modes. Pure functions: every hint is a fact already in the game
 * data, and one with nothing recorded to say is left out, never guessed.
 */
import { formatPoints } from './format-utils';
import { hashString, type GameCandidate } from './daily-game';
import { shownCost, type Question } from './higher-lower';
import { dotDistance } from './practice-game';

/* Higher or lower: a small wallet of hints that a good run refills. */
export const HINTS_AT_START = 2;
export const HINT_EVERY = 5;
export const HINTS_MAX = 3;
/** Hints in hand after the streak reaches `streak`. */
export const hintsEarned = (held: number, streak: number): number =>
  streak > 0 && streak % HINT_EVERY === 0 ? Math.min(HINTS_MAX, held + 1) : held;

const DAY_MS = 86_400_000;
function releaseGap(hidden: GameCandidate, shown: GameCandidate): string | null {
  const a = Date.parse(hidden.release ?? ''), b = Date.parse(shown.release ?? '');
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  const days = Math.round((a - b) / DAY_MS);
  if (!days) return `It came out the same day as ${shown.family}.`;
  const size = Math.abs(days);
  const [count, unit] = size < 14 ? [size, 'day'] : size < 60 ? [Math.round(size / 7), 'week'] : [Math.round(size / 30.4), 'month'];
  return `It came out ${count} ${unit}${count === 1 ? '' : 's'} ${days > 0 ? 'after' : 'before'} ${shown.family}.`;
}

/** What a hint says about the hidden model: where its lab's other models sit, and when it came out. */
export function pairHint(pool: GameCandidate[], shown: GameCandidate, hidden: GameCandidate, question: Question): string[] {
  const mates = pool.filter((item) => item.provider === hidden.provider && item.key !== hidden.key);
  let lab: string | null = null;
  if (mates.length) {
    const values = mates.map((item) => (question === 'index' ? item.index : item.cost));
    const format = (value: number) => (question === 'index' ? formatPoints(value) : shownCost(value));
    const verb = question === 'index' ? 'score' : 'cost';
    const tail = question === 'index' ? '' : ' a task';
    lab = mates.length === 1
      ? `${mates[0].family}, also from ${hidden.provider}, ${verb}s ${format(values[0])}${tail}.`
      : `Other ${hidden.provider} models here ${verb} ${format(Math.min(...values))} to ${format(Math.max(...values))}${tail}.`;
  }
  return [lab, releaseGap(hidden, shown)].filter((line): line is string => line !== null);
}

/* Name the dot: first the lab and its names, then three names. */
export const NAME_HINTS = 2;
export const SHORTLIST_SIZE = 3;
/**
 * The names a hint puts on the table. Level 1 is every model from the mystery's lab. Level 2 cuts
 * to three, lab-mates first, topped up with the dots nearest the mystery. Guessed names are left out.
 */
export function nameShortlist<T extends GameCandidate>(pool: T[], mystery: T, level: number, seed: string, exclude: Iterable<string> = []): T[] {
  if (level < 1) return [];
  const skip = new Set(exclude);
  const open = pool.filter((item) => !skip.has(item.key));
  const labmates = open.filter((item) => item.provider === mystery.provider).sort((a, b) => a.family.localeCompare(b.family));
  if (level === 1) return labmates;
  const order = (a: T, b: T) => hashString(`${seed}:${a.key}`) - hashString(`${seed}:${b.key}`);
  const others = labmates.filter((item) => item.key !== mystery.key).sort(order).slice(0, SHORTLIST_SIZE - 1);
  const near = open.filter((item) => item.provider !== mystery.provider).sort((a, b) => dotDistance(a, mystery) - dotDistance(b, mystery));
  const filled = [...others, ...near].slice(0, SHORTLIST_SIZE - 1);
  return [...filled, mystery].sort(order);
}

/** Place the release: the same lab's models that were already out, strongest first. */
export function earlierFromLab<T extends GameCandidate>(pool: T[], target: T): T[] {
  const date = target.release;
  if (!date) return [];
  return pool.filter((item) => item.key !== target.key && item.provider === target.provider && item.release !== null && item.release < date)
    .sort((a, b) => b.index - a.index);
}
