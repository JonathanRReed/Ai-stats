/**
 * Display columns for the benchmark runs table. Every column here is built from fields the
 * data layer already carries, and a column exists only when some row in the table has a value.
 * A missing value stays missing: nothing here substitutes zero.
 */
import { formatScore, formatStderr, type BenchmarkRun } from './benchmark-pages';
import { conditionParts, formatCount, formatDuration, formatTokens, formatUsd, number, reportedCost } from './measure-format';
import { LEVEL_KEYS, levelIsNamed } from './model-name-parts';

export { conditionParts, conditionText } from './measure-format';

export type RunCell = { text: string; sort: number | string; title?: string; basis?: string };

export type RunColumn = {
  key: string;
  label: string;
  /** Hover text that defines the column. */
  title?: string;
  numeric: boolean;
  /** Secondary columns (time, tokens, parameters) that the table hides until asked. */
  more?: boolean;
  cell: (run: BenchmarkRun) => RunCell | null;
};

// Uncertainty ---------------------------------------------------------------------------------

type Kind = 'ci95' | 'stderr' | 'sd';
const KIND_LABEL: Record<Kind, string> = { ci95: '95% CI', stderr: 'Std. error', sd: 'Std. dev.' };
const KIND_SHORT: Record<Kind, string> = { ci95: '95% CI', stderr: 'SE', sd: 'SD' };
const KIND_DEFINITION: Record<Kind, string> = {
  ci95: '95% confidence interval, as the source publishes it',
  stderr: 'Standard error of the score, as the source publishes it',
  sd: 'Standard deviation across the runs the source ran',
};

/** The kind of spread a run records. A run's own standard error wins, as it does for the bar whiskers. */
const spreadKind = (run: BenchmarkRun): Kind | null => (run.stderr !== null ? 'stderr' : run.uncertainty?.kind ?? null);

const halfWidthOf = (run: BenchmarkRun): number | null => {
  if (run.stderr !== null) return run.stderr;
  const { low, high, halfWidth } = run.uncertainty ?? {};
  if (halfWidth !== undefined) return halfWidth;
  return low !== undefined && high !== undefined ? (high - low) / 2 : null;
};

function spreadCell(run: BenchmarkRun, mixed: boolean): RunCell | null {
  const kind = spreadKind(run);
  if (!kind) return null;
  const suffix = mixed ? ` (${KIND_SHORT[kind]})` : '';
  const sort = halfWidthOf(run) ?? '';
  if (run.stderr !== null) return { text: formatStderr(run.stderr, run.unit) + suffix, sort };
  const { low, high, halfWidth } = run.uncertainty ?? {};
  if (low !== undefined && high !== undefined) {
    const lowText = formatScore(low, run.unit).replace(/%$/, '');
    return { text: `${lowText} to ${formatScore(high, run.unit)}${suffix}`, sort };
  }
  if (halfWidth !== undefined) return { text: formatStderr(halfWidth, run.unit) + suffix, sort };
  // A one-sided bound is not a spread. It is shown, and sorted last.
  if (low !== undefined) return { text: `at least ${formatScore(low, run.unit)}${suffix}`, sort: '' };
  if (high !== undefined) return { text: `at most ${formatScore(high, run.unit)}${suffix}`, sort: '' };
  return null;
}

export type RunInterval = { low: number; high: number; kind: Kind };

/** The span a bar whisker draws: the recorded interval, or the score plus and minus the recorded half-width. */
export function runInterval(run: BenchmarkRun): RunInterval | null {
  const kind = spreadKind(run);
  if (!kind) return null;
  const { low, high } = run.uncertainty ?? {};
  if (run.stderr === null && low !== undefined && high !== undefined) return { low, high, kind };
  const half = halfWidthOf(run);
  return half === null ? null : { low: run.value - half, high: run.value + half, kind };
}

/** The text under a bar's score: the recorded spread, with its kind named when the rows differ. */
export const spreadText = (run: BenchmarkRun, named: boolean): string | null => spreadCell(run, named)?.text ?? null;

/** What the whiskers show, in one clause, or null when no run records a spread. */
export function spreadSummary(runs: BenchmarkRun[]): { kinds: Kind[]; label: string; definition: string; count: number } | null {
  const kinds = [...new Set(runs.flatMap((run) => spreadKind(run) ?? []))];
  const count = runs.filter((run) => spreadKind(run) !== null).length;
  if (!kinds.length) return null;
  return kinds.length === 1
    ? { kinds, label: KIND_LABEL[kinds[0]], definition: KIND_DEFINITION[kinds[0]], count }
    : { kinds, label: 'Mixed', definition: 'Each run shows its own kind of spread', count };
}

// Test conditions -----------------------------------------------------------------------------

/** A run's settings, without the level when it already stands beside the model's name. */
export function conditionsBesideName(run: BenchmarkRun): BenchmarkRun['conditions'] {
  if (!run.conditions || !levelIsNamed(run)) return run.conditions;
  return Object.fromEntries(Object.entries(run.conditions).filter(([key]) => !LEVEL_KEYS.includes(key)));
}

/** The settings every run in a list shares, said once, and what is left to say on each row. */
export function splitConditions(runs: BenchmarkRun[]): { shared: string | null; own: (run: BenchmarkRun) => string | null } {
  const first = runs[0]?.conditions ?? {};
  const same = new Set(runs.length > 1 ? Object.keys(first).filter((key) => runs.every((run) => run.conditions?.[key] === first[key])) : []);
  const text = (conditions: BenchmarkRun['conditions'], keep: (key: string) => boolean) => {
    const { shown } = conditionParts(Object.fromEntries(Object.entries(conditions ?? {}).filter(([key]) => keep(key))));
    return shown.map(({ label, value }) => `${label} ${value}`).join(', ') || null;
  };
  return {
    shared: same.size ? text(runs[0].conditions, (key) => same.has(key)) : null,
    own: (run) => text(conditionsBesideName(run), (key) => !same.has(key)),
  };
}

// Samples -------------------------------------------------------------------------------------

const unitName = (unit: string) => unit.charAt(0).toUpperCase() + unit.slice(1);

// Extras --------------------------------------------------------------------------------------

type ExtraSpec = { label: string; title?: string; more?: boolean; cost?: boolean; format: (value: number) => string };
const percent = (value: number) => formatScore(value, 'percent');
const fraction = (value: number) => formatScore(value * 100, 'percent');

/**
 * The extras worth a column, in display order. Anything not listed here (rating variance, retry
 * bookkeeping, task counts) stays out of the table instead of printing its raw key.
 */
const EXTRAS: Record<string, ExtraSpec> = {
  passAt4Percent: { label: 'Pass@4', title: 'Share of tasks solved in at least one of four runs', format: percent },
  answerRatePercent: { label: 'Answer rate', title: 'Share of prompts the model answered', format: percent },
  factualConsistencyRatePercent: { label: 'Factual consistency', title: 'Share of summaries judged consistent with the source text', format: percent },
  averageSummaryLengthWords: { label: 'Summary length', title: 'Average summary length, in words', format: (value) => `${number(1).format(value)} words` },
  clearPushbackShareOfAttempts: { label: 'Clear pushback', title: 'Share of attempts where the model clearly pushed back', format: fraction },
  costUsdPerMove: { label: 'Cost per move', cost: true, format: formatUsd },
  meanApiCostUsdPerRun: { label: 'Cost per run', title: 'Mean API cost of one run', cost: true, format: formatUsd },
  totalTokens: { label: 'Total tokens', more: true, format: formatTokens },
  tokensPerTask: { label: 'Tokens per task', title: 'Computed from the token totals and task count the source publishes', more: true, format: formatTokens },
  meanOutputTokens: { label: 'Output tokens', title: 'Mean output tokens per attempt', more: true, format: formatTokens },
  averageOutputTokens: { label: 'Output tokens', title: 'Average output tokens per problem', more: true, format: formatTokens },
  averageInputTokens: { label: 'Input tokens', title: 'Average input tokens per problem', more: true, format: formatTokens },
  meanAgentSteps: { label: 'Agent steps', title: 'Mean agent steps per attempt', more: true, format: (value) => number(1).format(value) },
  averageRetries: { label: 'Retries', title: 'Average retries per problem', more: true, format: (value) => number(2).format(value) },
  durationSecondsPerTask: { label: 'Time per task', more: true, format: formatDuration },
  averageTimeSeconds: { label: 'Time per task', title: 'Average time per problem', more: true, format: formatDuration },
  meanDurationSeconds: { label: 'Time per task', title: 'Mean time per attempt', more: true, format: formatDuration },
  parametersBillions: { label: 'Parameters', title: 'Parameters, in billions', more: true, format: (value) => `${number(value % 1 ? 1 : 0).format(value)}B` },
  activeParametersBillions: { label: 'Active parameters', title: 'Parameters active per token, in billions', more: true, format: (value) => `${number(value % 1 ? 1 : 0).format(value)}B` },
};

// Dates ---------------------------------------------------------------------------------------

const RUN_DATES = [
  { field: 'evaluationDate', label: 'Evaluated', title: 'Date the source evaluated the model' },
  { field: 'submittedAt', label: 'Submitted', title: 'Date the result was submitted to the source' },
  { field: 'firstGameAt', label: 'First game', title: 'Date of the first recorded game' },
  { field: 'publisherUpdatedDate', label: 'Updated', title: 'Date the source last updated its leaderboard' },
] as const;

const day = (value: string | null | undefined) => (value ? value.slice(0, 10) : null);

/** The one date that says when a run was measured, with the others kept for the hover text. */
export function runDate(run: BenchmarkRun): { value: string; basis: (typeof RUN_DATES)[number]; others: string[] } | null {
  const dates = RUN_DATES.flatMap((basis) => {
    const value = day(run[basis.field]);
    return value ? [{ value, basis }] : [];
  });
  const [first, ...rest] = dates;
  return first ? { ...first, others: rest.map((date) => `${date.basis.label.toLowerCase()} ${date.value}`) } : null;
}

// Columns -------------------------------------------------------------------------------------

/** The measurement and date columns this table has data for, in reading order. */
export function buildRunColumns(runs: BenchmarkRun[]): RunColumn[] {
  const columns: RunColumn[] = [];
  const has = (test: (run: BenchmarkRun) => number | undefined) => runs.some((run) => test(run) !== undefined);

  const kinds = new Set(runs.flatMap((run) => spreadKind(run) ?? []));
  if (kinds.size) {
    const single = kinds.size === 1 ? [...kinds][0] : null;
    columns.push({
      key: 'spread',
      label: single ? KIND_LABEL[single] : 'Uncertainty',
      title: single ? KIND_DEFINITION[single] : 'Spread around the score. Each cell names its kind: 95% confidence interval, standard error or standard deviation.',
      numeric: true,
      cell: (run) => spreadCell(run, single === null),
    });
  }

  const units = new Set(runs.flatMap((run) => run.samples?.unit ?? []));
  if (units.size) {
    const single = units.size === 1 ? [...units][0] : null;
    columns.push({
      key: 'samples',
      label: single ? unitName(single) : 'Samples',
      title: single ? `Number of ${single} behind the score` : 'Number behind the score, in the unit shown',
      numeric: true,
      cell: ({ samples }) => samples ? { text: single ? formatCount(samples.count) : `${formatCount(samples.count)} ${samples.unit}`, sort: samples.count } : null,
    });
  }

  if (has((run) => reportedCost(run.costUsdPerTask))) {
    columns.push({ key: 'costTask', label: 'Cost per task', title: 'Average cost in US dollars to run one task', numeric: true,
      cell: (run) => { const cost = reportedCost(run.costUsdPerTask); return cost === undefined ? null : { text: formatUsd(cost), sort: cost }; } });
  }
  if (has((run) => reportedCost(run.costUsdTotal))) {
    columns.push({ key: 'costTotal', label: 'Total cost', title: 'Cost in US dollars of the whole evaluation', numeric: true,
      cell: (run) => { const cost = reportedCost(run.costUsdTotal); return cost === undefined ? null : { text: formatUsd(cost), sort: cost }; } });
  }

  // One column per label, so two keys that mean the same thing in different sources never double up.
  const seen = new Set<string>();
  for (const [key, spec] of Object.entries(EXTRAS)) {
    const present = (value: number | undefined) => Number.isFinite(value) && (!spec.cost || reportedCost(value) !== undefined);
    if (seen.has(spec.label) || !runs.some((run) => present(run.extras?.[key]))) continue;
    seen.add(spec.label);
    const keys = Object.entries(EXTRAS).filter(([, other]) => other.label === spec.label).map(([name]) => name);
    columns.push({
      key: `x-${key}`, label: spec.label, title: spec.title, numeric: true, more: spec.more,
      cell: ({ extras }) => {
        const own = keys.find((name) => Number.isFinite(extras?.[name]) && (!spec.cost || reportedCost(extras?.[name]) !== undefined));
        return own === undefined ? null : { text: spec.format(extras![own]), sort: extras![own] };
      },
    });
  }
  // Primary columns come before the hidden ones whatever the registry order.
  columns.sort((a, b) => Number(a.more ?? false) - Number(b.more ?? false));
  return columns;
}

/** Date columns go after the conditions: when the model came out, then when the run was measured. */
export function buildDateColumns(runs: BenchmarkRun[]): RunColumn[] {
  const columns: RunColumn[] = [];
  if (runs.some((run) => run.releaseDate)) {
    columns.push({ key: 'released', label: 'Released', title: 'Release date of the model', numeric: false,
      cell: (run) => { const value = day(run.releaseDate); return value ? { text: value, sort: value } : null; } });
  }
  const bases = new Set(runs.flatMap((run) => runDate(run)?.basis.label ?? []));
  if (bases.size) {
    const single = RUN_DATES.find((basis) => bases.size === 1 && basis.label === [...bases][0]);
    columns.push({
      key: 'measured', label: single?.label ?? 'Run date', title: single?.title ?? 'Date the run was measured. Each cell names which date it is.', numeric: false,
      cell: (run) => {
        const date = runDate(run);
        if (!date) return null;
        return { text: date.value, sort: date.value, basis: single ? undefined : date.basis.label.toLowerCase(), title: date.others.length ? `Also ${date.others.join(', ')}` : undefined };
      },
    });
  }
  return columns;
}
