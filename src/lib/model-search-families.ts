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
  /** Best first: highest AA Index, a tie keeping the order of the search file (catalogIndex). With no Index, highest reasoning effort first. */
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
    (a.i === null ? reasoningRankOrLast(b.n) - reasoningRankOrLast(a.n) || a.n.localeCompare(b.n, 'en', { numeric: true }) : 0));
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
