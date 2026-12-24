/** Which model names look most like a search that found nothing. */
import type { ModelFamily } from './model-search-families';

const bigrams = (value: string): string[] => {
  const text = value.toLowerCase().replace(/[^a-z0-9]+/g, '');
  const result: string[] = [];
  for (let i = 0; i < text.length - 1; i++) result.push(text.slice(i, i + 2));
  return result;
};
/** Dice coefficient over letter pairs: 1 for the same letters, 0 for nothing shared. */
function similarity(query: string[], name: string): number {
  const other = bigrams(name);
  if (!query.length || !other.length) return 0;
  const left = new Map<string, number>();
  for (const pair of other) left.set(pair, (left.get(pair) ?? 0) + 1);
  let shared = 0;
  for (const pair of query) {
    const count = left.get(pair) ?? 0;
    if (count) { shared++; left.set(pair, count - 1); }
  }
  return (2 * shared) / (query.length + other.length);
}

/** For a search that matched nothing: the model families whose names look most like it. */
export function closestFamilies<T extends Pick<ModelFamily, 'family' | 'lab' | 'best'>>(families: T[], query: string, limit = 3): T[] {
  const pairs = bigrams(query);
  const scored = families
    .map((item) => ({ item, score: Math.max(similarity(pairs, item.family), similarity(pairs, `${item.lab} ${item.family}`)) }))
    .filter(({ score }) => score >= 0.4);
  // Names about as close as the closest one are ranked by score on the AA Index, so a version
  // number's two extra letters don't bury the model people most likely meant.
  const top = Math.max(0, ...scored.map(({ score }) => score));
  const rank = (score: number) => (score >= top - 0.05 ? top : score);
  return scored
    .sort((a, b) => rank(b.score) - rank(a.score) || (b.item.best ?? -1) - (a.item.best ?? -1))
    .slice(0, limit)
    .map(({ item }) => item);
}
