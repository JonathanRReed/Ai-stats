/** The other models of a lab worth a link from one model's page: its current ones, and the version this one replaced. Pure. */
import { modelDisplayFacets } from './compare-catalog';
import { modelLine } from './family-color';
import { modelNameParts } from './model-name-parts';
import { standsFirst, type Level } from './standing-level';

export type SiblingRecord = {
  slug: string; name: string; path: string; provider: string; current: boolean;
  index: number | null; releaseDate: string | null;
  /** Cost of one Index task, which settles a tied Index. */
  cost?: number | null;
};
export type SiblingLink = { name: string; path: string; previous: boolean };
type Family = { name: string; lead: SiblingRecord; current: boolean; released: string; line: string; version: number[] };

/** "405B" and "A3B" are sizes. They tell two models apart and say nothing about which came first. */
const SIZE = /\b[A-Z]?\d+(?:\.\d+)?[BM]\b/gi;
const compareVersions = (a: number[], b: number[]): number => {
  for (let at = 0; at < Math.max(a.length, b.length); at += 1) {
    const step = (a[at] ?? 0) - (b[at] ?? 0);
    if (step) return step;
  }
  return 0;
};

const levelOf = (record: SiblingRecord): Level => ({ score: record.index, cost: record.cost, level: modelDisplayFacets(record.name).reasoning });
/** One entry per model. Its link opens the level that stands for it by Index, or the most effort when none has one. */
function families(records: SiblingRecord[]): Map<string, Family> {
  const groups = new Map<string, SiblingRecord[]>();
  for (const record of records) {
    const name = modelDisplayFacets(record.name).family;
    groups.set(name, [...(groups.get(name) ?? []), record]);
  }
  return new Map([...groups].map(([name, levels]) => {
    const [lead] = [...levels].sort((a, b) => Number(b.current) - Number(a.current) || (a.index === null && b.index === null ? 0 : standsFirst(levelOf(a), levelOf(b)))
      || (modelNameParts(b.name).effortStep ?? -1) - (modelNameParts(a.name).effortStep ?? -1) || a.slug.localeCompare(b.slug));
    const bare = name.replace(SIZE, ' ');
    return [name, {
      name, lead, current: levels.some((record) => record.current),
      released: levels.map((record) => record.releaseDate ?? '').sort().at(-1) ?? '',
      line: [modelLine(bare), ...(name.match(SIZE) ?? [])].join(' ').toLowerCase(),
      version: (bare.match(/\d+/g) ?? []).map(Number),
    }];
  }));
}

/** The next version down of the same line, never one released later. */
function predecessor(own: Family, all: Family[]): Family | null {
  if (!own.version.length) return null;
  return all.filter((other) => other !== own && other.line === own.line && other.version.length && compareVersions(other.version, own.version) < 0
    && !(other.released && own.released && other.released > own.released))
    .sort((a, b) => compareVersions(b.version, a.version))[0] ?? null;
}

export function buildModelSiblingLinks(records: SiblingRecord[]): Map<string, SiblingLink[]> {
  const byProvider = new Map<string, SiblingRecord[]>();
  for (const record of records) byProvider.set(record.provider, [...(byProvider.get(record.provider) ?? []), record]);

  const links = new Map<string, SiblingLink[]>();
  for (const group of byProvider.values()) {
    const byName = families(group);
    const all = [...byName.values()].sort((a, b) => (b.lead.index ?? -1) - (a.lead.index ?? -1) || b.released.localeCompare(a.released) || a.name.localeCompare(b.name));
    for (const record of group) {
      const own = byName.get(modelDisplayFacets(record.name).family)!, before = predecessor(own, all);
      const shown = all.filter((family) => family !== own && family.current && family !== before);
      links.set(record.slug, [...(before ? [before] : []), ...shown].map((family) => ({ name: family.name, path: family.lead.path, previous: family === before })));
    }
  }
  return links;
}
