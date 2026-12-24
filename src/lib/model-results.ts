/**
 * Which model page a benchmark run belongs to, and every result of one model with its place on each benchmark.
 * Pure; model-results-data.ts loads it. A run reaches a model only through a match somebody reviewed: Artificial
 * Analysis's own record, a registry association, or a line in task-identities.ts. No name is ever guessed.
 */
import { formatGap, formatResult } from './benchmark-leaders';
import { benchmarkCategory, type BenchmarkCategory } from './benchmark-category';
import type { BenchmarkCohort, BenchmarkPage, LeaderRow } from './benchmark-pages';
import type { VerifiedBindings } from './catalog-bindings';
import { modelDisplayFacets } from './compare-catalog';
import { modelNameParts, modelTitle, type ModelNameParts } from './model-name-parts';
import type { PublisherSnapshot } from './publisher-evidence';
import { TASK_IDENTITIES, type TaskIdentity } from './task-identities';
import { IDENTITY_FIELD, publisherIdentity, splitAaName, type TaskSourceKey } from './task-sources';

type Metric = { key: string; label: string; value: number | null };
export type ResultRecord = { id: string; slug: string; name: string; path: string; provider: string; indexes: Metric[]; benchmarks: Metric[] };

const effortText = (value: unknown): string | null => typeof value === 'string' && value.trim()
  ? value.trim().replace(/^(?:extra|x)[ -]?high$/i, 'xhigh') : null;
/** The level a run was made at, worded as model names word it. Null when the publisher states none. */
const statedLevel = (effort: unknown): ModelNameParts | null => {
  const text = effortText(effort), parts = text && modelNameParts(`Model (${text})`);
  return parts && parts.effort ? parts : null;
};
const indexOf = (record: ResultRecord) => record.indexes.find(({ key }) => key === 'aa_intelligence_index')?.value ?? -1;

/** The name a run is recorded under to its model page, for the names with a reviewed match. A level with no page of its own goes to the model's best one. */
export function reviewedRunPaths(
  records: ResultRecord[], snapshots: Pick<PublisherSnapshot, 'sourceKey' | 'records'>[],
  bindings: VerifiedBindings, identities: TaskIdentity[] = TASK_IDENTITIES,
): Map<string, string> {
  const paths = new Map<string, string>();
  const sources = new Set(['epoch-ai', ...snapshots.map(({ sourceKey }) => sourceKey)]);
  for (const record of records) for (const [source, name] of Object.entries(bindings[record.id] ?? {}))
    if (name && sources.has(source)) paths.set(name, record.path);

  const byName = new Map<string, ResultRecord[]>();
  for (const record of records) {
    const { name } = splitAaName(record.name);
    byName.set(name, [...(byName.get(name) ?? []), record]);
  }
  for (const { sourceKey, records: rows } of snapshots) {
    const field = IDENTITY_FIELD[sourceKey as TaskSourceKey];
    if (!field || field === 'aa') continue;
    const reviewed = new Map(identities.flatMap((identity) => identity.aa && identity[field] ? [[identity[field], identity.aa] as const] : []));
    for (const row of rows) {
      const levels = byName.get(reviewed.get(publisherIdentity(sourceKey, row)) ?? '');
      if (!levels) continue;
      const effort = statedLevel(row.conditions.reasoningEffort)?.effort ?? null;
      const own = levels.find((record) => modelNameParts(record.name).effort === effort);
      paths.set(row.systemId, (own ?? levels.reduce((best, record) => indexOf(record) > indexOf(best) ? record : best)).path);
    }
  }
  return paths;
}

export type ModelResult = {
  slug: string; path: string; name: string;
  /** The benchmark's full name, where the row shortens it. */
  fullName: string | null;
  category: BenchmarkCategory | null;
  experimental: boolean; lowerIsBetter: boolean;
  score: string;
  /** The effort level of this run. Null when the publisher states none. */
  level: ModelNameParts | null;
  /** The run is at the level the page is about, and not at another level of the same model. */
  sameLevel: boolean;
  /** The agent that drove the model, where the benchmark ranks agents. */
  agent: string | null;
  /** Place among every entry of the benchmark, one entry per model and level. Null when the score is no longer listed there. */
  place: number | null; of: number;
  /** The place on a line from last (0) to first (100). Null with nothing to compare. */
  standing: number | null;
  /** Distance to first, or first's lead over the next model. */
  gap: { kind: 'behind' | 'ahead' | 'tied'; text: string | null; rival: ModelNameParts; rivalPath: string | null } | null;
};

const familyKey = (record: Pick<ResultRecord, 'name' | 'provider'>) => JSON.stringify([record.provider, modelDisplayFacets(record.name).family]);
const AA_PREFIX = /^Artificial Analysis /, AA_SUFFIX = / \(Artificial Analysis\)$/;
const heading = (page: Pick<BenchmarkPage, 'name' | 'source'>) => page.source === 'artificial-analysis'
  ? { name: `AA ${page.name.replace(AA_PREFIX, '').replace(AA_SUFFIX, '')}`, fullName: page.name } : { name: page.name, fullName: null };
const levelOf = (page: Pick<BenchmarkPage, 'source'>, run: LeaderRow): ModelNameParts | null => {
  const stated = page.source === 'artificial-analysis' ? null : statedLevel(run.conditions?.reasoningEffort);
  const parts = stated ?? modelNameParts(run.modelName);
  return parts.effort ? parts : null;
};

function gapOf(cohort: BenchmarkCohort, run: LeaderRow, place: number, family: Set<string>, names: ReadonlyMap<string, string>): ModelResult['gap'] {
  // First place is measured against the next model. Another level of the same model is not a rival.
  const rival = place > 1 ? cohort.leaderboard[0] : cohort.leaderboard.find((row) => row.id !== run.id && !(row.modelPath && family.has(row.modelPath)));
  if (!rival) return null;
  const gap = Math.abs(run.value - rival.value);
  const text = formatGap({ leader: rival, second: run, gap, parts: modelNameParts(rival.modelName), lab: null, released: null });
  return {
    kind: gap === 0 ? 'tied' : place > 1 ? 'behind' : 'ahead', text: gap === 0 ? null : text?.replace(/^\+/, '') ?? null,
    rival: rivalParts(rival, names), rivalPath: rival.modelPath,
  };
}
/** A matched run takes its model's own name, since publishers write "gpt-6.2-sol". The level stays the run's. */
const rivalParts = (run: LeaderRow, names: ReadonlyMap<string, string>): ModelNameParts => {
  const recorded = modelNameParts(run.modelName), known = names.get(run.modelPath ?? '');
  const { effort, effortStep } = recorded.effort ? recorded : statedLevel(run.conditions?.reasoningEffort) ?? recorded;
  return { ...(known ? modelNameParts(known) : recorded), effort, effortStep };
};

/** Every benchmark each model has a result on, best place first. A model with none gets no entry. */
export function buildModelResults(records: ResultRecord[], pages: BenchmarkPage[]): Map<string, ModelResult[]> {
  const families = new Map<string, ResultRecord[]>(), familyOfPath = new Map<string, string>();
  for (const record of records) {
    const key = familyKey(record);
    families.set(key, [...(families.get(key) ?? []), record]);
    familyOfPath.set(record.path, key);
  }
  const names = new Map(records.map(({ path, name }) => [path, name]));
  const results = new Map<string, ModelResult[]>();
  const add = (record: ResultRecord, result: ModelResult) => { const list = results.get(record.slug); if (list) list.push(result); else results.set(record.slug, [result]); };
  const listed = new Set<string>();

  for (const page of pages) {
    const shared = { slug: page.slug, path: page.path, ...heading(page), category: benchmarkCategory(page.name), experimental: page.experimental };
    for (const cohort of page.cohorts) {
      const runs = new Map<string, LeaderRow[]>();
      for (const run of cohort.leaderboard) {
        const family = run.modelPath && familyOfPath.get(run.modelPath);
        if (family) runs.set(family, [...(runs.get(family) ?? []), run]);
      }
      for (const [family, own] of runs) {
        const members = families.get(family)!, paths = new Set(members.map(({ path }) => path));
        for (const record of members) {
          const effort = modelNameParts(record.name).effort;
          // Best first already, so each search finds the best run that fits.
          const atLevel = own.find((run) => run.modelPath === record.path && (levelOf(page, run)?.effort ?? null) === effort);
          const run = atLevel ?? own.find((row) => row.modelPath === record.path) ?? own[0];
          const ahead = cohort.leaderboard.filter((row) => cohort.higherIsBetter ? row.value > run.value : row.value < run.value).length;
          const place = ahead + 1, of = cohort.leaderboard.length;
          const agent = run.conditions?.agent;
          listed.add(`${record.slug} ${page.slug}`);
          add(record, {
            ...shared, lowerIsBetter: !cohort.higherIsBetter, score: formatResult(run.value, run.unit),
            level: levelOf(page, run), sameLevel: atLevel !== undefined, agent: typeof agent === 'string' ? agent : null,
            place, of, standing: of > 1 ? (of - place) / (of - 1) * 100 : null, gap: gapOf(cohort, run, place, paths, names),
          });
        }
      }
    }
  }
  // Artificial Analysis stops ranking a model it retires, and the score it recorded stays true.
  const aaPages = new Map(pages.filter((page) => page.source === 'artificial-analysis').map((page) => [page.slug, page]));
  for (const record of records) for (const metric of [...record.indexes, ...record.benchmarks]) {
    const page = aaPages.get(metric.key);
    if (metric.value === null || !page || listed.has(`${record.slug} ${metric.key}`)) continue;
    const unit = page.cohorts[0].unit, parts = modelNameParts(record.name);
    add(record, {
      slug: page.slug, path: page.path, ...heading(page), category: benchmarkCategory(page.name), experimental: page.experimental, lowerIsBetter: false,
      score: formatResult(unit === 'percent' && metric.value <= 1 ? metric.value * 100 : metric.value, unit),
      level: parts.effort ? parts : null, sameLevel: true, agent: null, place: null, of: 0, standing: null, gap: null,
    });
  }
  for (const list of results.values()) list.sort((a, b) => (b.standing ?? -1) - (a.standing ?? -1) || (a.place ?? Infinity) - (b.place ?? Infinity) || a.name.localeCompare(b.name, 'en', { numeric: true }));
  return results;
}

/** The rival as one line of text, for a title or a screen reader. */
export const rivalName = (parts: ModelNameParts): string => [modelTitle(parts), parts.effort].filter(Boolean).join(' ');
