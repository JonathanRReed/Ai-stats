import type { ModelSearchEntry } from './model-search-index';
import { isNoise } from './model-name-parts';
import { modelDisplayFacets, qualifierParts, reasoningRank, sharedQualifiers } from './model-name';

export type FamilyVariant = {
  entry: ModelSearchEntry;
  /** What tells this record apart inside its family, e.g. "Extra high". Empty when the family has one record. */
  tag: string;
};
export type ModelFamily = {
  key: string;
  family: string;
  lab: string;
  /** Named only for records from a source with no model page. */
  source: string | null;
  /** Qualifier every variant carries, said once for the family, e.g. "Preview". */
  shared: string;
  /** Best first: highest AA Index, a tie going to the lower level. With no Index, highest reasoning effort first. */
  variants: FamilyVariant[];
  best: number | null;
};

const labOf = (entry: ModelSearchEntry) => entry.p.split(' · ')[0];
const sourceOf = (entry: ModelSearchEntry) => entry.p.split(' · ').slice(1).join(' · ') || null;
export const hasModelPage = (entry: ModelSearchEntry) => entry.u.startsWith('/models/');

/** "Xhigh" is a setting's name, not a word. */
const readable = (part: string) => part.replace(/^xhigh\b/i, 'Extra high');

function build(key: string, entries: ModelSearchEntry[]): ModelFamily {
  const [first] = entries;
  const { family } = modelDisplayFacets(first.n);
  const sorted = [...entries].sort((a, b) =>
    (b.i ?? -1) - (a.i ?? -1) ||
    (a.i === null ? reasoningRankOrLast(b.n) - reasoningRankOrLast(a.n) : reasoningRank(modelDisplayFacets(a.n).reasoning) - reasoningRank(modelDisplayFacets(b.n).reasoning)) ||
    a.n.localeCompare(b.n, 'en', { numeric: true }));
  const parts = sorted.map((entry) => (entry.n === family ? [] : qualifierParts(entry.n)));
  const shared = sharedQualifiers(sorted.map((entry) => (entry.n === family ? family : entry.n)));
  return {
    key,
    family,
    lab: labOf(first),
    source: hasModelPage(first) ? null : sourceOf(first),
    shared: shared.filter((part) => !isNoise(part)).join(', '),
    variants: sorted.map((entry, index) => ({
      entry,
      tag: sorted.length === 1
        ? (entry.n === family ? '' : qualifierParts(entry.n).map(readable).join(', '))
        : parts[index].filter((part) => !shared.includes(part)).map(readable).join(', ') || 'Standard',
    })),
    best: sorted[0].i,
  };
}
/** An unrecorded level ranks below every recorded one when picking the best variant. */
function reasoningRankOrLast(name: string): number {
  const { reasoning } = modelDisplayFacets(name);
  return reasoning === 'unknown' ? -1 : reasoningRank(reasoning);
}

/**
 * One group per model family, in the order the matches arrived, split into families with a model
 * page and records from other sources, which open in Compare.
 */
export function groupFamilies(entries: ModelSearchEntry[]): { pages: ModelFamily[]; records: ModelFamily[] } {
  const groups = new Map<string, ModelSearchEntry[]>();
  for (const entry of entries) {
    const key = JSON.stringify([
      hasModelPage(entry) ? 'page' : sourceOf(entry),
      labOf(entry).toLowerCase(),
      modelDisplayFacets(entry.n).family.toLowerCase(),
    ]);
    const group = groups.get(key);
    if (group) group.push(entry); else groups.set(key, [entry]);
  }
  const pages: ModelFamily[] = [], records: ModelFamily[] = [];
  for (const [key, group] of groups) (hasModelPage(group[0]) ? pages : records).push(build(key, group));
  return { pages, records };
}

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
