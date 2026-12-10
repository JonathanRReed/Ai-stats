/**
 * Practice rounds at /play: unlimited extra puzzles after the daily one. Pure and seeded.
 * Nothing played here counts toward the daily stats or streak.
 */
import { hashString, type GameCandidate } from './daily-game';

/** Guesses allowed when a practice round offers four names instead of a search box. */
export const CHOICE_TRIES = 2;

const bySeed = <T extends { key: string }>(items: T[], salt: string): T[] =>
  [...items].sort((a, b) => hashString(`${salt}:${a.key}`) - hashString(`${salt}:${b.key}`) || a.key.localeCompare(b.key));

/** A random target, avoiding the keys in `avoid` unless that would leave nothing. */
export function practiceTarget<T extends { key: string }>(pool: T[], seed: number, avoid: Iterable<string> = []): T | null {
  const skip = new Set(avoid);
  const open = pool.filter((item) => !skip.has(item.key));
  return bySeed(open.length ? open : pool, `${seed}:target`)[0] ?? null;
}

/** How far apart two dots look on the chart. 1 is clearly two different places. */
export function dotDistance(a: Pick<GameCandidate, 'index' | 'cost'>, b: Pick<GameCandidate, 'index' | 'cost'>): number {
  return Math.hypot((a.index - b.index) / 8, Math.log2(a.cost / b.cost) / 1.5);
}

/**
 * The target plus three other names, shuffled. The others are picked so their dots sit apart
 * from the target and from each other, which lets the chart do some of the work.
 */
export function choiceSet<T extends GameCandidate>(pool: T[], target: T, seed: number, size = 4): T[] {
  const others = bySeed(pool.filter((item) => item.key !== target.key), `${seed}:choices`);
  const chosen: T[] = [target];
  for (const spacing of [1, 0.5, 0]) {
    for (const item of others) {
      if (chosen.length >= size) break;
      if (!chosen.includes(item) && chosen.every((other) => dotDistance(item, other) >= spacing)) chosen.push(item);
    }
  }
  return bySeed(chosen, `${seed}:order`);
}
