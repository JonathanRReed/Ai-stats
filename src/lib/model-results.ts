/**
 * Which model page a benchmark run belongs to, and every result of one model with its place on each benchmark.
 * Pure; model-results-data.ts loads it. A run reaches a model only through a match somebody reviewed: Artificial
 * Analysis's own record, a registry association, or a line in task-identities.ts or run-identities.ts. No name
 * is ever guessed.
 */
import { formatGap, formatResult } from './benchmark-leaders';
import { benchmarkCategory, type BenchmarkCategory } from './benchmark-category';
import type { BenchmarkCohort, BenchmarkPage, LeaderRow } from './benchmark-pages';
import type { VerifiedBindings } from './catalog-bindings';
import { modelDisplayFacets } from './compare-catalog';
import type { ExplorerModel } from './compare-series';
import { buildRunColumns, runDate } from './benchmark-run-columns';
import { formatUsd, reportedCost } from './measure-format';
import { levelName, modelNameParts, modelTitle, statedLevel, type ModelNameParts } from './model-name-parts';
import type { PublisherSnapshot } from './publisher-evidence';
import { SITE_ORIGIN, type ModelPageRecord } from './model-pages';
import { RUN_IDENTITIES } from './run-identities';
import { standsFirst } from './standing-level';
import { TASK_IDENTITIES, type TaskIdentity } from './task-identities';
import { IDENTITY_FIELD, publisherIdentity, splitAaName, type TaskSourceKey } from './task-sources';

type Metric = { key: string; label: string; value: number | null };
export type ResultRecord = { id: string; slug: string; name: string; path: string; provider: string; indexes: Metric[]; benchmarks: Metric[] };

const indexOf = (record: ResultRecord) => record.indexes.find(({ key }) => key === 'aa_intelligence_index')?.value ?? -1;

/** What one Index task cost at each level, for the levels with a recorded cost. A zero sits beside real token use, so it is unreported and not free. */
export const indexTaskCosts = (records: readonly ExplorerModel[]): Map<string, number> =>
  new Map(records.flatMap((model) => model.source === 'aa' && model.aaTaskCost ? [[model.id, model.aaTaskCost] as const] : []));

export type NamedRuns = { sourceKey: string; records: Pick<PublisherSnapshot['records'][number], 'systemId' | 'modelId' | 'label' | 'conditions'>[] };
const EPOCH_LEVEL = /_(none|minimal|low|medium|high|xhigh|max|unknown)$/;
/** Epoch AI writes the level at the end of the name: "claude-opus-5-6_high". */
export const epochNamedRuns = (names: Iterable<string>): NamedRuns => ({
  sourceKey: 'epoch-ai',
  records: [...new Set(names)].map((name) => ({ systemId: name, modelId: name.replace(EPOCH_LEVEL, ''), label: name, conditions: { reasoningEffort: name.match(EPOCH_LEVEL)?.[1] ?? null } })),
});

/** LMArena and GDP.pdf put the level in brackets after the name, and it changes with the run. */
export const nameOf = ({ modelId, conditions }: NamedRuns['records'][number]): string => {
  const level = conditions.reasoningEffort ?? conditions.configuration, end = ` (${String(level).toLowerCase()})`;
  return modelId.toLowerCase().endsWith(end) ? modelId.slice(0, -end.length) : modelId;
};

/** The name a run is recorded under to its model page, for the names with a reviewed match. A level with no page of its own goes to the one that stands for the model; `indexCosts` settles a tied Index. */
export function reviewedRunPaths(
  records: ResultRecord[], sources: NamedRuns[], bindings: VerifiedBindings,
  identities: TaskIdentity[] = TASK_IDENTITIES, runIdentities: typeof RUN_IDENTITIES = RUN_IDENTITIES,
  indexCosts: ReadonlyMap<string, number> = new Map(),
): Map<string, string> {
  const paths = new Map<string, string>();
  const keys = new Set(sources.map(({ sourceKey }) => sourceKey));
  for (const record of records) for (const [source, name] of Object.entries(bindings[record.id] ?? {}))
    if (name && keys.has(source)) paths.set(name, record.path);

  const byName = new Map<string, ResultRecord[]>();
  for (const record of records) {
    const { name } = splitAaName(record.name);
    byName.set(name, [...(byName.get(name) ?? []), record]);
  }
  const levelOf = (record: ResultRecord) => ({ score: indexOf(record), cost: indexCosts.get(record.id), level: modelDisplayFacets(record.name).reasoning });
  for (const { sourceKey, records: rows } of sources) {
    const field = IDENTITY_FIELD[sourceKey as TaskSourceKey];
    const perTask = field && field !== 'aa';
    const reviewed = new Map(perTask ? identities.flatMap((identity) => identity.aa && identity[field] ? [[identity[field], identity.aa] as const] : [])
      : Object.entries(runIdentities).flatMap(([name, listed]) => (listed[sourceKey] ?? []).map((id) => [id, name] as const)));
    for (const row of rows) {
      const levels = byName.get(reviewed.get(perTask ? publisherIdentity(sourceKey, row) : nameOf(row)) ?? '');
      // A registry association names the record itself, so it stands.
      if (!levels || paths.has(row.systemId)) continue;
      const effort = statedLevel(row.conditions)?.effort ?? null;
      const own = levels.find((record) => modelNameParts(record.name).effort === effort);
      paths.set(row.systemId, (own ?? levels.reduce((best, record) => indexOf(record) >= 0 && standsFirst(levelOf(record), levelOf(best)) < 0 ? record : best)).path);
    }
  }
  return paths;
}

/** A cost in dollars and what it paid for. Benchmarks price different things, so the figure is never handed out alone. */
type Paid = { usd: number; for: string };

/** Where a figure can be checked, and the day it was measured, or read when the publisher gives no day. */
export type RunSource = { host: string; url: string; date: { verb: string; day: string; at?: string } | null };

export type ModelResult = {
  slug: string; path: string; name: string;
  /** Artificial Analysis's own indexes, apart from every other publisher's benchmarks. */
  fromAa: boolean;
  /** The benchmark's full name, where the row shortens it. */
  fullName: string | null;
  category: BenchmarkCategory | null;
  experimental: boolean; lowerIsBetter: boolean;
  score: string;
  /** The score as a number, in `unit`. */
  value: number; unit: LeaderRow['unit'];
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
  /** The score on this benchmark's own line, from its worst entry (0) to its best (100). Null with nothing to compare. */
  position: number | null;
  /** Every entry on that line, as one SVG path 100 wide. */
  ticks: string;
  /** "$2.87 per task". Null when the publisher gives none. */
  cost: string | null;
  /** The same cost as a number, with what it paid for. */
  paid: Paid | null; source: RunSource | null;
  /** Distance to first, or first's lead over the next model. */
  gap: { kind: 'behind' | 'ahead' | 'tied'; text: string | null; rival: ModelNameParts; rivalPath: string | null } | null;
};

const familyKey = (record: Pick<ResultRecord, 'name' | 'provider'>) => JSON.stringify([record.provider, modelDisplayFacets(record.name).family]);
const AA_PREFIX = /^Artificial Analysis /, AA_SUFFIX = / \(Artificial Analysis\)$/;
const heading = (page: Pick<BenchmarkPage, 'name' | 'source'>) => page.source === 'artificial-analysis'
  ? { fromAa: true, name: `AA ${page.name.replace(AA_PREFIX, '').replace(AA_SUFFIX, '')}`, fullName: page.name } : { fromAa: false, name: page.name, fullName: null };
const levelOf = (page: Pick<BenchmarkPage, 'source'>, run: LeaderRow): ModelNameParts | null => {
  const stated = page.source === 'artificial-analysis' ? null : statedLevel(run.conditions);
  const parts = stated ?? modelNameParts(run.modelName);
  return parts.effort ? parts : null;
};

function gapOf(cohort: BenchmarkCohort, run: LeaderRow, place: number, family: Set<string>, names: ReadonlyMap<string, string>): ModelResult['gap'] {
  // First place is measured against the next model. Another level of the same model is not a rival.
  const rival = place > 1 ? cohort.leaderboard[0] : cohort.leaderboard.find((row) => row.id !== run.id && !(row.modelPath && family.has(row.modelPath)));
  if (!rival) return null;
  const gap = Math.abs(run.value - rival.value);
  const text = formatGap({ leader: rival, second: run, gap, parts: modelNameParts(rival.modelName), lab: null, released: null })
    ?.replace(/^\+/, '').replace(/^1 pp$/, '1 point').replace(' pp', ' points') ?? null;
  return {
    kind: gap === 0 ? 'tied' : place > 1 ? 'behind' : 'ahead', text: gap === 0 ? null : text,
    rival: rivalParts(rival, names), rivalPath: rival.modelPath,
  };
}
/** A matched run takes its model's own name, since publishers write "gpt-6.2-sol". The level stays the run's. */
const rivalParts = (run: LeaderRow, names: ReadonlyMap<string, string>): ModelNameParts => {
  const recorded = modelNameParts(run.modelName), known = names.get(run.modelPath ?? '');
  const { effort, effortStep } = recorded.effort ? recorded : statedLevel(run.conditions) ?? recorded;
  return { ...(known ? modelNameParts(known) : recorded), effort, effortStep };
};

const COSTS: [what: string, of: (run: LeaderRow) => number | undefined][] = [
  ['per task', (run) => run.costUsdPerTask], ['for the whole run', (run) => run.costUsdTotal],
  ['per move', (run) => run.extras?.costUsdPerMove], ['per run', (run) => run.extras?.meanApiCostUsdPerRun],
];
function costOf(page: BenchmarkPage, run: LeaderRow, indexCosts: ReadonlyMap<string, number>): Paid | null {
  const index = page.slug === 'aa_intelligence_index' ? reportedCost(indexCosts.get(run.modelKey)) : undefined;
  if (index !== undefined) return { usd: index, for: 'per Index task' };
  for (const [what, of] of COSTS) {
    const cost = reportedCost(of(run));
    if (cost !== undefined) return { usd: cost, for: what };
  }
  return null;
}
function sourceOf(page: BenchmarkPage, run: LeaderRow | null): RunSource | null {
  const url = page.source === 'artificial-analysis' ? page.attribution.sourceUrl : run?.sourceUrl ?? page.attribution.sourceUrl;
  if (!url) return null;
  const measured = run && runDate(run), read = page.fetchedAt;
  return { host: new URL(url).hostname.replace(/^www\./, ''), url,
    date: measured ? { verb: measured.basis.label.toLowerCase(), day: measured.value } : read ? { verb: 'read', day: read.slice(0, 10), at: read } : null };
}
/** One benchmark's own line, worst entry to best. Every entry is a tick on it. */
function lineOf(cohort: BenchmarkCohort): { at: (value: number) => number | null; ticks: string } {
  const best = cohort.leaderboard[0]?.value ?? 0, worst = cohort.leaderboard.at(-1)?.value ?? 0;
  const at = (value: number) => best === worst ? null : (value - worst) / (best - worst) * 100;
  const spots = new Set(cohort.leaderboard.flatMap(({ value }) => at(value) === null ? [] : [Math.round(at(value)! * 2) / 2]));
  return { at, ticks: [...spots].map((spot) => `M${spot} 0v10`).join('') };
}
const placeOf = (cohort: BenchmarkCohort, run: LeaderRow) => 1 + cohort.leaderboard.filter((row) => cohort.higherIsBetter ? row.value > run.value : row.value < run.value).length;

type FamilyRuns = { page: BenchmarkPage; cohort: BenchmarkCohort; line: ReturnType<typeof lineOf>; members: ResultRecord[]; own: LeaderRow[] };
/** Each benchmark's runs of each model, best first. */
function* runsByModel(records: ResultRecord[], pages: BenchmarkPage[]): Generator<FamilyRuns> {
  const families = new Map<string, ResultRecord[]>(), familyOfPath = new Map<string, string>();
  for (const record of records) {
    const key = familyKey(record);
    families.set(key, [...(families.get(key) ?? []), record]);
    familyOfPath.set(record.path, key);
  }
  // The archived copy of a benchmark its publisher now lists is the same benchmark twice.
  for (const page of pages) if (!page.archived) for (const cohort of page.cohorts) {
    const runs = new Map<string, LeaderRow[]>();
    for (const run of cohort.leaderboard) {
      const family = run.modelPath && familyOfPath.get(run.modelPath);
      if (family) runs.set(family, [...(runs.get(family) ?? []), run]);
    }
    if (!runs.size) continue;
    const line = lineOf(cohort);
    for (const [family, own] of runs) yield { page, cohort, line, members: families.get(family)!, own };
  }
}

/** Every benchmark each model has a result on, best place first. A model with none gets no entry. `indexCosts` holds each record's cost of one Index task. */
export function buildModelResults(records: ResultRecord[], pages: BenchmarkPage[], indexCosts: ReadonlyMap<string, number> = new Map()): Map<string, ModelResult[]> {
  const names = new Map(records.map(({ path, name }) => [path, name]));
  const results = new Map<string, ModelResult[]>();
  const add = (record: ResultRecord, result: ModelResult) => { const list = results.get(record.slug); if (list) list.push(result); else results.set(record.slug, [result]); };
  const listed = new Set<string>();

  for (const { page, cohort, line, members, own } of runsByModel(records, pages)) {
    const paths = new Set(members.map(({ path }) => path));
    for (const record of members) {
      const effort = modelNameParts(record.name).effort;
      // Best first already, so each search finds the best run that fits.
      const atLevel = own.find((run) => run.modelPath === record.path && (levelOf(page, run)?.effort ?? null) === effort);
      const run = atLevel ?? own.find((row) => row.modelPath === record.path) ?? own[0];
      const place = placeOf(cohort, run), of = cohort.leaderboard.length;
      const agent = run.conditions?.agent, paid = costOf(page, run, indexCosts);
      listed.add(`${record.slug} ${page.slug}`);
      add(record, {
        slug: page.slug, path: page.path, ...heading(page), category: benchmarkCategory(page.name), experimental: page.experimental,
        lowerIsBetter: !cohort.higherIsBetter, score: formatResult(run.value, run.unit), value: run.value, unit: run.unit,
        level: levelOf(page, run), sameLevel: atLevel !== undefined, agent: typeof agent === 'string' ? agent : null,
        place, of, standing: of > 1 ? (of - place) / (of - 1) * 100 : null, position: line.at(run.value), ticks: line.ticks,
        cost: paid && `${formatUsd(paid.usd)} ${paid.for}`, paid, source: sourceOf(page, run), gap: gapOf(cohort, run, place, paths, names),
      });
    }
  }
  // Artificial Analysis stops ranking a model it retires, and the score it recorded stays true.
  const aaPages = new Map(pages.filter((page) => page.source === 'artificial-analysis').map((page) => [page.slug, page]));
  for (const record of records) for (const metric of [...record.indexes, ...record.benchmarks]) {
    const page = aaPages.get(metric.key);
    if (metric.value === null || !page || listed.has(`${record.slug} ${metric.key}`)) continue;
    const unit = page.cohorts[0].unit, parts = modelNameParts(record.name);
    const value = unit === 'percent' && metric.value <= 1 ? metric.value * 100 : metric.value;
    add(record, {
      slug: page.slug, path: page.path, ...heading(page), category: benchmarkCategory(page.name), experimental: page.experimental, lowerIsBetter: false,
      score: formatResult(value, unit), value, unit,
      level: parts.effort ? parts : null, sameLevel: true, agent: null, place: null, of: 0, standing: null, position: null, ticks: '', cost: null, paid: null, source: sourceOf(page, null), gap: null,
    });
  }
  const lead = (result: ModelResult) => Number(result.slug === 'aa_intelligence_index');
  for (const list of results.values()) list.sort((a, b) => (b.standing ?? -1) - (a.standing ?? -1) || (a.place ?? Infinity) - (b.place ?? Infinity) || lead(b) - lead(a) || a.name.localeCompare(b.name, 'en', { numeric: true }));
  return results;
}

/** What a model's page shows beside its record. The page, its JSON file, its Dataset markup and llms-full.txt all read this. */
export type ShownFacts = { results: ModelResult[]; taskCostUsd: number | null; releaseDate: string | null };

/** One result as the JSON file gives it, in plain values. Null is a value the source doesn't give. */
const resultRow = (result: ModelResult) => ({
  benchmark: result.fullName ?? result.name, url: `${SITE_ORIGIN}${result.path}`, experimental: result.experimental,
  score: result.value, unit: result.unit, lowerIsBetter: result.lowerIsBetter,
  level: result.level && levelName(result.level), agent: result.agent, rank: result.place, rankOf: result.place === null ? null : result.of,
  costUsd: result.paid?.usd ?? null, costPaidFor: result.paid?.for ?? null,
  source: result.source?.host ?? null, sourceUrl: result.source?.url ?? null, date: result.source?.date?.day ?? null, dateMeans: result.source?.date?.verb ?? null,
});

/** The JSON file of a model page: its record, and everything else the page shows. */
export function modelFile(record: ModelPageRecord, { results, taskCostUsd, releaseDate }: ShownFacts) {
  const spent = (key: string) => record.speed.find((metric) => metric.key === key)?.value ?? null;
  return {
    ...record, releaseDate,
    perIndexTask: { costUsd: taskCostUsd, seconds: spent('aa_task_seconds'), outputTokens: spent('aa_task_output_tokens'), inputTokens: spent('aa_task_input_tokens'), source: 'Artificial Analysis' },
    benchmarkResults: results.map(resultRow),
  };
}

/** Each benchmark's line is drawn once, in the results, and used again for every level. */
export const ticksId = ({ slug }: Pick<ModelResult, 'slug'>): string => `ticks-${slug}`;

/** The rival as one line of text, for a title or a screen reader. */
export const rivalName = (parts: ModelNameParts): string => [modelTitle(parts), parts.effort].filter(Boolean).join(' ');

export type LevelRow = {
  /** Null when the publisher doesn't say which level it ran. */
  level: ModelNameParts | null;
  /** The page about this level, where one exists. */
  path: string | null;
  agent: string | null; score: string; position: number | null; place: number;
  cells: (string | null)[];
};
/** One benchmark's results for one model, a row per level the publisher ran and none for a level it didn't. */
export type LevelPanel = {
  slug: string; path: string; name: string;
  /** The name without its version, where that still tells it apart. */
  tab: string; fullName: string | null; fromAa: boolean; lowerIsBetter: boolean; of: number;
  source: RunSource | null; columns: { label: string; title?: string }[]; rows: LevelRow[];
};
const shortTab = (name: string) => name.replace(/ Index$/, '').replace(/ v?\d[\w.-]*$/, '');
const SPENT = /cost|tokens|^Time per task$/i;
const spentOrder = (label: string) => /cost/i.test(label) ? 0 : /^Time/.test(label) ? 1 : 2;

/** Whether a benchmark compares the model's levels, or only ran one. */
export const comparesLevels = ({ rows }: Pick<LevelPanel, 'rows'>): boolean => new Set(rows.flatMap(({ level }) => level ? [level.effort] : [])).size > 1;

/** Every benchmark a model can be read by, level by level, for each of its pages. The ones that ran several levels come first, and other publishers before Artificial Analysis. */
export function buildLevelPanels(records: ResultRecord[], pages: BenchmarkPage[]): Map<string, LevelPanel[]> {
  const panels = new Map<string, LevelPanel[]>();
  for (const { page, cohort, line, members, own } of runsByModel(records, pages)) {
    const columns = buildRunColumns(own).filter(({ label }) => SPENT.test(label)).sort((a, b) => spentOrder(a.label) - spentOrder(b.label));
    const rows = own.map((run): LevelRow => {
      const level = levelOf(page, run), effort = level?.effort ?? null, agent = run.conditions?.agent;
      return {
        level, path: members.find((record) => record.path === run.modelPath && modelNameParts(record.name).effort === effort)?.path ?? null,
        agent: typeof agent === 'string' ? agent : null, score: formatResult(run.value, run.unit), position: line.at(run.value), place: placeOf(cohort, run),
        cells: columns.map((column) => column.cell(run)?.text ?? null),
      };
    })
      // Max and Persistent draw the same full scale, and Persistent goes last.
      .sort((a, b) => (a.level?.effortStep ?? -1) - (b.level?.effortStep ?? -1) || (a.level?.effort ?? '').localeCompare(b.level?.effort ?? ''));
    const panel: LevelPanel = {
      slug: page.slug, path: page.path, ...heading(page), tab: shortTab(heading(page).name), lowerIsBetter: !cohort.higherIsBetter, of: cohort.leaderboard.length,
      source: sourceOf(page, own[0]), columns: columns.map(({ label, title }) => ({ label, title })), rows,
    };
    for (const { slug } of members) panels.set(slug, [...(panels.get(slug) ?? []), panel]);
  }
  for (const [slug, list] of panels) panels.set(slug, list.map((panel) => list.some((other) => other !== panel && other.tab === panel.tab) ? { ...panel, tab: panel.name } : panel));
  for (const list of panels.values()) list.sort((a, b) => Number(comparesLevels(b)) - Number(comparesLevels(a)) || Number(a.fromAa) - Number(b.fromAa) || a.name.localeCompare(b.name, 'en', { numeric: true }));
  return panels;
}
