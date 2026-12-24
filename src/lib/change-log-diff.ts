/**
 * Build-time differ over dated snapshot versions of one source.
 *
 * Publisher runs use source, version and system ID. Epoch has re-keyed rows between
 * exports, so its runs use benchmark, model, version, metric, unit and conditions.
 * A score revision is reported only
 * when that identity is unique in two consecutive versions and the stored score
 * changed; both values and both retrieval dates are kept. "First recorded" uses the coarser
 * benchmark and model pair, so a field the pipeline started exporting later does not turn
 * every existing result into a new one.
 */

export type HistoryRun = {
  modelLabel?: string;
  publisherIdentity?: [source: string, version: string, systemId: string];
  benchmarkSlug: string;
  benchmarkName: string;
  model: string;
  score: number | null;
  unit: string | null;
  version: string | null;
  metric: string | null;
  conditions: Record<string, unknown> | null;
  /** The agent, harness or effort this row was run with, when its name does not already say so. */
  detail?: string | null;
  /** False where a smaller score is a better one. */
  higherIsBetter?: boolean;
};

export type HistoryVersion = {
  /** Stable source key, for example "epoch-ai" or "livebench". */
  source: string;
  /** The snapshot's own retrieval timestamp, not the commit time. */
  fetchedAt: string;
  runs: HistoryRun[];
};

export type ScoreRevision = {
  source: string; benchmarkSlug: string; benchmarkName: string; model: string; detail: string | null;
  unit: string | null; metric: string | null;
  before: number; after: number; beforeFetchedAt: string; afterFetchedAt: string;
};

export type NewResult = {model: string; detail: string | null; score: number; unit: string | null; /** Place among the models on the same board in the snapshot that first held it; ties share the better place. */ rank: number; of: number};

export type FirstRecorded = {
  source: string; benchmarkSlug: string; benchmarkName: string; fetchedAt: string;
  /** The source had no results for this benchmark before, so everything on it is new at once. */
  newBenchmark: boolean;
  /** Best place first. */
  results: NewResult[];
};

export type HistoryDiff = {
  revisions: ScoreRevision[];
  firstRecorded: FirstRecorded[];
  /** Every distinct retrieval in the window, including the baseline. */
  refreshes: {source: string; fetchedAt: string}[];
  /** The earliest version, used only as the comparison base. */
  baseline: string | null;
  versions: number;
};

const stable = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => [key, stable(item)]));
  return value;
};

export const runKey = (run: HistoryRun): string =>
  JSON.stringify(run.publisherIdentity ?? [run.benchmarkSlug, run.model, run.version, run.metric, run.unit, stable(run.conditions ?? null)]);

/** A model's results on one benchmark, used for "first recorded": schema fields added later never make an old result look new. */
export const pairKey = (run: Pick<HistoryRun, 'benchmarkSlug' | 'model'>): string => JSON.stringify([run.benchmarkSlug, run.model]);

/** Equal within binary floating-point noise only; any stored change beyond that is a revision. */
export const sameScore = (a: number, b: number): boolean => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));

const modelOnBoard = (run: HistoryRun) => run.publisherIdentity?.[2] ?? run.model;
const scored = (run: HistoryRun): run is HistoryRun & {score: number} => run.score !== null && Number.isFinite(run.score);
const boardOf = (run: HistoryRun) => JSON.stringify([run.benchmarkSlug, run.metric, run.unit, run.version, run.higherIsBetter !== false]);

/**
 * Every scored run's place on its board, the way a benchmark's own page ranks it: one best score per
 * model, among runs that share a metric, unit, version and direction.
 */
export function boardPlaces(runs: HistoryRun[]): (run: HistoryRun & {score: number}) => {rank: number; of: number} {
  const boards = new Map<string, Map<string, number>>();
  const better = (run: HistoryRun, a: number, b: number) => run.higherIsBetter === false ? a < b : a > b;
  for (const run of runs) {
    if (!scored(run)) continue;
    const board = boards.get(boardOf(run)) ?? new Map<string, number>(), key = modelOnBoard(run), held = board.get(key);
    if (held === undefined || better(run, run.score, held)) board.set(key, run.score);
    boards.set(boardOf(run), board);
  }
  return (run) => {
    const board = boards.get(boardOf(run)) ?? new Map<string, number>(), own = board.get(modelOnBoard(run)) ?? run.score;
    return {rank: 1 + [...board.values()].filter((score) => better(run, score, own)).length, of: board.size};
  };
}

type Indexed = {runs: Map<string, HistoryRun>; ambiguous: Set<string>};
const index = (version: HistoryVersion): Indexed => {
  const runs = new Map<string, HistoryRun>(), ambiguous = new Set<string>();
  for (const run of version.runs) {
    const key = runKey(run);
    if (runs.has(key)) ambiguous.add(key); else runs.set(key, run);
  }
  return {runs, ambiguous};
};

/**
 * Diff the versions of one source in retrieval order. Versions sharing a fetchedAt are one
 * retrieval (the file was rewritten without a new fetch) and only the last copy is used.
 */
export function diffHistory(input: HistoryVersion[]): HistoryDiff {
  const byFetch = new Map<string, HistoryVersion>();
  for (const version of input) if (Number.isFinite(Date.parse(version.fetchedAt))) byFetch.set(version.fetchedAt, version);
  const versions = [...byFetch.values()].sort((a, b) => Date.parse(a.fetchedAt) - Date.parse(b.fetchedAt));
  const revisions: ScoreRevision[] = [], firstRecorded: FirstRecorded[] = [];
  const seenPairs = new Set<string>(), seenBenchmarks = new Set<string>();
  let previous: (Indexed & {version: HistoryVersion}) | null = null;
  for (const version of versions) {
    const current = {...index(version), version};
    if (previous) {
      // One result per model and benchmark: the best placed of its new runs.
      const fresh = new Map<string, NewResult & {run: HistoryRun}>();
      const place = boardPlaces(version.runs);
      for (const run of version.runs) {
        const pair = pairKey(run);
        if (!scored(run) || seenPairs.has(pair) || (run.publisherIdentity && seenPairs.has(runKey(run)))) continue;
        const result = {model: run.modelLabel ?? run.model, detail: run.detail ?? null, score: run.score, unit: run.unit, ...place(run), run};
        const held = fresh.get(pair);
        if (!held || result.rank < held.rank) fresh.set(pair, result);
      }
      const groups = new Map<string, FirstRecorded>();
      for (const {run, ...result} of fresh.values()) {
        const group = groups.get(run.benchmarkSlug) ?? {source: version.source, benchmarkSlug: run.benchmarkSlug, benchmarkName: run.benchmarkName,
          fetchedAt: version.fetchedAt, newBenchmark: !seenBenchmarks.has(run.benchmarkSlug), results: []};
        group.results.push(result);
        groups.set(run.benchmarkSlug, group);
      }
      for (const [key, run] of current.runs) {
        const before = previous.runs.get(key);
        if (!before || previous.ambiguous.has(key) || current.ambiguous.has(key)) continue;
        if (!scored(before) || !scored(run)) continue;
        if (sameScore(before.score, run.score)) continue;
        revisions.push({source: version.source, benchmarkSlug: run.benchmarkSlug, benchmarkName: run.benchmarkName, model: run.modelLabel ?? run.model, detail: run.detail ?? null,
          unit: run.unit, metric: run.metric,
          before: before.score, after: run.score, beforeFetchedAt: previous.version.fetchedAt, afterFetchedAt: version.fetchedAt});
      }
      for (const group of groups.values()) group.results.sort((a, b) => a.rank - b.rank || a.model.localeCompare(b.model));
      firstRecorded.push(...[...groups.values()].sort((a, b) => a.benchmarkName.localeCompare(b.benchmarkName)));
    }
    for (const run of version.runs) {
      // A row without a score is not a result yet, so its first score still counts as new.
      if (!scored(run)) continue;
      seenBenchmarks.add(run.benchmarkSlug);
      seenPairs.add(pairKey(run));
      if (run.publisherIdentity) seenPairs.add(runKey(run));
    }
    previous = current;
  }
  return {
    revisions, firstRecorded,
    refreshes: versions.map((version) => ({source: version.source, fetchedAt: version.fetchedAt})),
    baseline: versions[0]?.fetchedAt ?? null,
    versions: versions.length,
  };
}
