export type RunMeasurements = {
  uncertainty?: { kind: 'ci95' | 'stderr' | 'sd'; low?: number; high?: number; halfWidth?: number };
  samples?: { count: number; unit: string };
  costUsdPerTask?: number;
  costUsdTotal?: number;
  extras?: Record<string, number>;
};

export type PublisherRunDates = {
  firstGameAt?: string;
  submittedAt?: string;
  publisherUpdatedDate?: string;
};

export function runMeasurements({ uncertainty, samples, costUsdPerTask, costUsdTotal, extras }: RunMeasurements): RunMeasurements {
  return {
    ...(uncertainty !== undefined ? { uncertainty } : {}),
    ...(samples !== undefined ? { samples } : {}),
    ...(costUsdPerTask !== undefined ? { costUsdPerTask } : {}),
    ...(costUsdTotal !== undefined ? { costUsdTotal } : {}),
    ...(extras !== undefined ? { extras } : {}),
  };
}

export function publisherRunDates({ firstGameAt, submittedAt, publisherUpdatedDate }: PublisherRunDates): PublisherRunDates {
  return {
    ...(firstGameAt !== undefined ? { firstGameAt } : {}),
    ...(submittedAt !== undefined ? { submittedAt } : {}),
    ...(publisherUpdatedDate !== undefined ? { publisherUpdatedDate } : {}),
  };
}

export type EpochObservation = RunMeasurements & PublisherRunDates & {
  sourceName?: string;
  sourceKey?: string;
  higherIsBetter?: boolean;
  benchmarkVersion?: string | null;
  id: string;
  modelVersion: string;
  benchmarkSlug: string;
  metricKey: string | null;
  unit: 'native' | 'percent' | 'fraction';
  value: number | null;
  conditions: Record<string, string | number | boolean> | null;
  evaluationDate: string | null;
  releaseDate?: string | null;
  sourceUrl: string | null;
  fetchedAt: string | null;
  snapshotId: string | null;
  /** Standard error of the score in the score's own unit, when the publisher records one. */
  stderr?: number | null;
};
export const benchmarkHigherIsBetter = (run?: Pick<EpochObservation, 'higherIsBetter' | 'benchmarkSlug'>) =>
  run?.higherIsBetter ?? run?.benchmarkSlug !== 'btf3_external';

export type EpochSelection = {
  modelVersion: string;
  benchmarkSlug: string;
  metricKey?: string;
  conditionKey?: string;
};

const RESULT_KEYS: Record<string, string[]> = {
  gobench: ['ci95Low', 'ci95High', 'games', 'costUsdPerMove'],
  'llm-chess': ['ci95Low', 'ci95High', 'games'],
  bullshitbench: ['greenRate', 'answered'],
  'terminal-bench': ['trials'],
  'apex-agents': ['samples'],
};

export function publisherSettings<T>(conditions: Record<string, T> | null, source: string): Record<string, T> | null {
  if (conditions === null || !Object.hasOwn(RESULT_KEYS, source)) return conditions;
  const entries = Object.entries(conditions).filter(([key]) => !RESULT_KEYS[source].includes(key));
  return entries.length ? Object.fromEntries(entries) : null;
}

// These publishers rank every row on one board. A row's own settings say what was ranked,
// so they stay on the row and out of the key that decides which rows compare.
const ONE_BOARD_SOURCES = new Set(['livebench', 'livebench-v2', 'posttrainbench', 'lmarena-text', 'lmarena-vision',
  'vals-vibe-code', 'vals-finance-agent', 'deepswe', 'matharena-arxivmath', 'matharena-brokenarxiv',
  'gobench', 'bullshitbench', 'llm-chess']);
const ROW_SETTINGS = new Set(['reasoningEffort', 'agent', 'fallback', 'harness', 'temperature', 'maxOutputTokens', 'possibleContamination']);

export const epochConditionKey = (conditions: EpochObservation['conditions'], sourceKey?: string): string => {
  // Older Compare assets can still contain publisher measurements in conditions.
  const settings = sourceKey ? publisherSettings(conditions, sourceKey) : conditions;
  const entries = Object.entries(settings ?? {}).sort(([a], [b]) => a.localeCompare(b));
  if (sourceKey && ONE_BOARD_SOURCES.has(sourceKey)) return JSON.stringify(entries.filter(([key]) => !ROW_SETTINGS.has(key)));
  return settings === null ? 'unknown' : JSON.stringify(entries);
};

/** A link saved before measurements and row settings left the key still names the same board. */
export function currentConditionKey(key: string, sourceKey?: string): string {
  try {
    const entries: unknown = JSON.parse(key);
    return Array.isArray(entries) ? epochConditionKey(Object.fromEntries(entries), sourceKey) : key;
  } catch {
    return key;
  }
}

export function selectComparableEpoch(
  observations: EpochObservation[],
  selection: EpochSelection,
): {
  observations: EpochObservation[];
  excluded: Array<{ id: string; reason: string }>;
  requiresChoice: boolean;
  hasUnknownConditions: boolean;
} {
  const selected: EpochObservation[] = [];
  const excluded: Array<{ id: string; reason: string }> = [];
  for (const observation of observations) {
    let reason: string | null = null;
    if (observation.modelVersion !== selection.modelVersion) reason = 'model';
    else if (observation.benchmarkSlug !== selection.benchmarkSlug) reason = 'benchmark';
    else if (selection.metricKey !== undefined && observation.metricKey !== selection.metricKey) reason = 'metric';
    else if (selection.conditionKey !== undefined &&
      epochConditionKey(observation.conditions, observation.sourceKey) !== selection.conditionKey) reason = 'conditions';
    else if (observation.value === null || !Number.isFinite(observation.value)) reason = 'score';
    if (reason) excluded.push({ id: observation.id, reason });
    else selected.push(observation);
  }
  selected.sort((a, b) => a.id.localeCompare(b.id));
  excluded.sort((a, b) => a.id.localeCompare(b.id) || a.reason.localeCompare(b.reason));
  return {
    observations: selected,
    excluded,
    requiresChoice: selected.length > 1,
    hasUnknownConditions: selected.some(row => row.conditions === null),
  };
}
