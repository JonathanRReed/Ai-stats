/**
 * Cost, time and tokens per task from five publishers, and a merged view of them. Safe in the browser.
 *
 * Each publisher runs different tasks, so their dollars and seconds are never averaged or put on one
 * axis. The merge works on ratios: on a log scale, a value is the model's own effect plus its source's
 * effect, fitted together on the models the sources share. A source that only ran cheap models is
 * therefore not mistaken for a cheap source. The result reads "2× a typical model".
 */
import { TASK_IDENTITIES, type TaskIdentity } from './task-identities';

export type TaskSourceKey = 'artificial-analysis' | 'terminal-bench' | 'deepswe' | 'vals-finance-agent' | 'vals-vibe-code';
/** Output tokens and total tokens count different things, so they are separate measures. */
export type TaskMetric = 'cost' | 'seconds' | 'outputTokens' | 'totalTokens';
export const TASK_METRICS: TaskMetric[] = ['cost', 'seconds', 'outputTokens', 'totalTokens'];

/**
 * How far the sources agree, which decides how a merged measure may be shown. Checked on 2026-12-23 by hiding
 * one source and asking the others for its order: cost 0.75 to 1.00, seconds 0.40 to 0.60, total tokens 0.41
 * to 0.74 (rank correlation). Only two sources report output tokens, and they share one model.
 */
export const TASK_MERGE: Record<TaskMetric, 'ranked' | 'rough' | 'none'> = { cost: 'ranked', seconds: 'rough', totalTokens: 'rough', outputTokens: 'none' };

export type TaskSource = { key: TaskSourceKey; label: string; url: string; task: string; metrics: TaskMetric[];
  /** Set when the seconds are worked out by the publisher and not clocked. Show it wherever they appear. */
  secondsNote?: string };
export const TASK_SOURCES: TaskSource[] = [
  { key: 'artificial-analysis', label: 'Artificial Analysis', url: 'https://artificialanalysis.ai/leaderboards/models', task: 'Intelligence Index', metrics: ['cost', 'seconds', 'outputTokens'], secondsNote: 'Output tokens divided by end-to-end output speed' },
  { key: 'terminal-bench', label: 'Terminal-Bench', url: 'https://www.tbench.ai/leaderboard', task: 'terminal tasks', metrics: ['cost', 'totalTokens'] },
  { key: 'deepswe', label: 'DeepSWE', url: 'https://deepswe.datacurve.ai/', task: 'software engineering', metrics: ['cost', 'seconds', 'outputTokens'] },
  { key: 'vals-finance-agent', label: 'Vals Finance Agent', url: 'https://www.vals.ai/benchmarks/fabv2-1', task: 'financial analysis', metrics: ['cost', 'seconds', 'totalTokens'] },
  { key: 'vals-vibe-code', label: 'Vals Vibe Code', url: 'https://www.vals.ai/benchmarks/vibe-code-v1-1-1', task: 'building web apps', metrics: ['cost', 'seconds', 'totalTokens'] },
];

export type TaskValues = Partial<Record<TaskMetric, number>>;
/** One model at one reasoning level. `level` is null when the publisher states none. */
export type TaskEntry = { key: string; name: string; level: string | null; values: Partial<Record<TaskSourceKey, TaskValues>> };

export type AaTaskRow = { name: string; cost: number | null; seconds: number | null; outputTokens: number | null };
export type PublisherTaskRow = {
  modelId?: string; label: string; costUsdPerTask?: number | null; totalCostUsd?: number | null; totalTokens?: number | null;
  conditions: { reasoningEffort?: string | null; trials?: number | null };
  extras?: { meanDurationSeconds?: number | null; meanOutputTokens?: number | null; durationSecondsPerTask?: number | null; tokensPerTask?: number | null };
};
export type PublisherTaskRows = Partial<Record<Exclude<TaskSourceKey, 'artificial-analysis'>, PublisherTaskRow[]>>;

const LEVELS = ['minimal', 'low', 'medium', 'high', 'xhigh', 'max', 'persistent'];
/** "Claude Opus 5.5 (Max, Default Fallback)" is Claude Opus 5.5 at max. Other brackets stay in the name. */
export function splitAaName(full: string): { name: string; level: string | null } {
  const match = /^(.*\S)\s*\(([^)]*)\)$/.exec(full.trim());
  const first = match?.[2].split(',')[0].trim().toLowerCase() ?? '';
  const level = first === 'non-reasoning' ? 'none' : LEVELS.includes(first) ? first : null;
  return level ? { name: match![1], level } : { name: full.trim(), level: null };
}

/** The column of task-identities.ts each source's names are reviewed in. */
export const IDENTITY_FIELD: Record<TaskSourceKey, keyof Omit<TaskIdentity, 'name'>> = {
  'artificial-analysis': 'aa', 'terminal-bench': 'terminalBench', deepswe: 'deepswe', 'vals-finance-agent': 'vals', 'vals-vibe-code': 'vals',
};
const usable = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value > 0;
const keep = (values: Record<TaskMetric, unknown>): TaskValues =>
  Object.fromEntries(Object.entries(values).filter(([, value]) => usable(value))) as TaskValues;

/** The name a publisher's row is reviewed under. */
export const publisherIdentity = (source: string, row: { modelId?: string; label: string }): string =>
  source.startsWith('vals-') ? row.modelId ?? row.label : row.label;

type SourceRow = { source: TaskSourceKey; id: string; label: string; level: string | null; values: TaskValues };
function sourceRows(aa: AaTaskRow[], publishers: PublisherTaskRows): SourceRow[] {
  const rows: SourceRow[] = aa.map((row) => {
    const { name, level } = splitAaName(row.name);
    return { source: 'artificial-analysis', id: name, label: name, level, values: keep({ cost: row.cost, seconds: row.seconds, outputTokens: row.outputTokens, totalTokens: null }) };
  });
  for (const [key, records] of Object.entries(publishers) as Array<[Exclude<TaskSourceKey, 'artificial-analysis'>, PublisherTaskRow[]]>) {
    for (const row of records) {
      const runs = row.conditions.trials;
      const perRun = (total: number | null | undefined) => usable(total) && usable(runs) ? total / runs : null;
      rows.push({
        source: key, id: publisherIdentity(key, row), label: row.label,
        level: row.conditions.reasoningEffort?.toLowerCase() ?? null,
        values: keep({
          cost: row.costUsdPerTask ?? perRun(row.totalCostUsd),
          seconds: row.extras?.meanDurationSeconds ?? row.extras?.durationSecondsPerTask,
          outputTokens: row.extras?.meanOutputTokens,
          totalTokens: row.extras?.tokensPerTask ?? perRun(row.totalTokens),
        }),
      });
    }
  }
  return rows.filter((row) => Object.keys(row.values).length > 0);
}

/** Every model and level any source measured, joined only through the reviewed list. */
export function buildTaskEntries(aa: AaTaskRow[], publishers: PublisherTaskRows, identities = TASK_IDENTITIES): TaskEntry[] {
  const known = new Map<string, string>();
  for (const identity of identities) for (const field of ['aa', 'terminalBench', 'deepswe', 'vals'] as const)
    if (identity[field]) known.set(field + ':' + identity[field], identity.name);
  const entries = new Map<string, TaskEntry>();
  for (const row of sourceRows(aa, publishers)) {
    const field = IDENTITY_FIELD[row.source];
    const name = known.get(field + ':' + row.id);
    const key = (name ?? field + ':' + row.id) + '|' + (row.level ?? '');
    const entry = entries.get(key) ?? { key, name: name ?? row.label, level: row.level, values: {} };
    // Two rows for one model and level in one source would need a choice nobody has made, so neither counts.
    entry.values[row.source] = entry.values[row.source] ? {} : row.values;
    entries.set(key, entry);
  }
  return [...entries.values()].filter((entry) => Object.values(entry.values).some((values) => Object.keys(values).length));
}

/** Names two sources spell alike that nobody has reviewed. The build warns, so new models don't sit apart unnoticed. */
export function unreviewedLookalikes(aa: AaTaskRow[], publishers: PublisherTaskRows, identities = TASK_IDENTITIES): string[] {
  const known = new Set(identities.flatMap((identity) => (['aa', 'terminalBench', 'deepswe', 'vals'] as const).map((field) => field + ':' + identity[field])));
  const groups = new Map<string, Map<string, { label: string; known: boolean }>>();
  for (const row of sourceRows(aa, publishers)) {
    const field = IDENTITY_FIELD[row.source];
    const plain = row.label.toLowerCase().replace(/^(claude|amazon|tencent)[ -]/, '').replace(/[^a-z0-9]/g, '');
    const group = groups.get(plain) ?? new Map();
    group.set(field, { label: row.label, known: known.has(field + ':' + row.id) });
    groups.set(plain, group);
  }
  return [...groups.values()].filter((group) => group.size > 1 && [...group.values()].some((item) => !item.known))
    .map((group) => [...group].map(([field, item]) => `${field}: ${item.label}`).join(', '));
}

export type MergedTaskRow = {
  key: string; name: string; level: string | null;
  /** 1 is the middle model among those with two or more sources; 2 costs, takes or writes twice as much. */
  ratio: number;
  /** Lowest and highest ratio among the sources, each after its own adjustment. Equal when there is one source. */
  low: number; high: number;
  sources: Array<{ key: TaskSourceKey; value: number; ratio: number }>;
};
export type MergedTasks = {
  /** Two or more sources, lowest first. */
  ranked: MergedTaskRow[];
  /** One source only: placed with that source's adjustment, and never ranked. */
  single: MergedTaskRow[];
  /** The selected sources that share enough models to be compared. */
  sources: TaskSourceKey[];
};

/** A source joins the merge when it shares at least this many models with the sources already in it. */
export const MIN_SHARED_MODELS = 5;
const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b), middle = sorted.length >> 1;
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};
const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;

export function mergeTaskMetric(entries: TaskEntry[], selected: TaskSourceKey[], metric: TaskMetric): MergedTasks {
  const read = (entry: TaskEntry, source: TaskSourceKey) => entry.values[source]?.[metric];
  const covers = (source: TaskSourceKey) => new Set(entries.filter((entry) => read(entry, source) !== undefined).map((entry) => entry.key));
  const waiting = TASK_SOURCES.map((source) => source.key).filter((key) => selected.includes(key))
    .map((key) => ({ key, models: covers(key) })).filter((source) => source.models.size > 0)
    .sort((a, b) => b.models.size - a.models.size);
  const joined = waiting.splice(0, 1), reached = new Set(joined[0]?.models);
  for (let next = 0; next >= 0;) {
    next = waiting.findIndex((source) => [...source.models].filter((key) => reached.has(key)).length >= MIN_SHARED_MODELS);
    if (next >= 0) { const [source] = waiting.splice(next, 1); joined.push(source); source.models.forEach((key) => reached.add(key)); }
  }
  if (joined.length < 2) return { ranked: [], single: [], sources: [] };
  const sources = joined.map((source) => source.key);
  const rows = entries.map((entry) => ({
    entry, points: sources.flatMap((key) => { const value = read(entry, key); return value === undefined ? [] : [{ key, value, log: Math.log(value) }]; }),
  })).filter((row) => row.points.length);
  const shared = rows.filter((row) => row.points.length > 1);

  // Least squares by turns: settle the models given the sources, then the sources given the models.
  const offset = new Map<TaskSourceKey, number>(sources.map((key) => [key, 0]));
  const effect = (row: (typeof rows)[number]) => mean(row.points.map((point) => point.log - offset.get(point.key)!));
  for (let turn = 0, moved = 1; turn < 2000 && moved > 1e-10; turn += 1) {
    const effects = shared.map((row) => ({ row, value: effect(row) }));
    moved = 0;
    for (const key of sources) {
      const gaps = effects.flatMap(({ row, value }) => row.points.filter((point) => point.key === key).map((point) => point.log - value));
      const next = mean(gaps);
      moved = Math.max(moved, Math.abs(next - offset.get(key)!));
      offset.set(key, next);
    }
  }
  const typical = median(shared.map(effect));
  const finish = (row: (typeof rows)[number]): MergedTaskRow => {
    const parts = row.points.map((point) => ({ key: point.key, value: point.value, ratio: Math.exp(point.log - offset.get(point.key)! - typical) }));
    return {
      key: row.entry.key, name: row.entry.name, level: row.entry.level, ratio: Math.exp(effect(row) - typical),
      low: Math.min(...parts.map((part) => part.ratio)), high: Math.max(...parts.map((part) => part.ratio)), sources: parts,
    };
  };
  const order = (a: MergedTaskRow, b: MergedTaskRow) => a.ratio - b.ratio || a.key.localeCompare(b.key);
  return {
    ranked: shared.map(finish).sort(order),
    single: rows.filter((row) => row.points.length === 1).map(finish).sort(order),
    sources: TASK_SOURCES.map((source) => source.key).filter((key) => sources.includes(key)),
  };
}
