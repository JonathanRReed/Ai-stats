import { normalizeEpochConditions, normalizeEpochEvaluationDate, normalizeEpochScoreUnit } from '../../scripts/epoch-records.mjs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { benchmarkName } from './benchmark-names';
import { hydrateEpochModelsFromRuns } from './data-integrity';
import type { EpochBenchmark, EpochBenchmarkRun, EpochModel } from './supabase';

type PublicEpochSnapshot = {
  fetched_at?: string;
  benchmarks?: Array<Record<string, unknown>>;
  models?: Array<Record<string, unknown>>;
  runs?: Array<Record<string, unknown>>;
};

const toStringOrEmpty = (value: unknown): string => {
  if (value === null || value === undefined) return '';
  return String(value);
};

const toStringOrNull = (value: unknown): string | null => {
  if (value === null || value === undefined) return null;
  const text = String(value).trim();
  return text.length ? text : null;
};

const toNumberOrNull = (value: unknown): number | null => {
  if (value === null || value === undefined) return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
};

const normalizeBenchmark = (row: Record<string, unknown>): EpochBenchmark => ({
  id: toStringOrEmpty(row.id || row.slug),
  slug: toStringOrEmpty(row.slug),
  name: benchmarkName(toStringOrEmpty(row.slug), (row.metadata as { benchmark?: unknown } | null | undefined)?.benchmark, toStringOrEmpty(row.name || row.slug)),
  description: toStringOrNull(row.description),
  source: toStringOrNull(row.source),
  metadata: row.metadata && typeof row.metadata === 'object' && !Array.isArray(row.metadata) ? row.metadata as Record<string, string | null> : null,
});

const normalizeModel = (row: Record<string, unknown>): EpochModel => ({
  id: toStringOrEmpty(row.id || row.model_version),
  model_version: toStringOrEmpty(row.model_version),
  model_name: toStringOrNull(row.model_name),
  display_name: toStringOrNull(row.display_name),
  organization: toStringOrNull(row.organization),
  country: toStringOrNull(row.country),
  model_accessibility: toStringOrNull(row.model_accessibility),
  release_date: toStringOrNull(row.release_date),
  eci_score: toNumberOrNull(row.eci_score),
  training_compute_flop: toNumberOrNull(row.training_compute_flop),
  training_compute_confidence: toStringOrNull(row.training_compute_confidence),
  description: toStringOrNull(row.description),
});

const normalizeRun = (
  row: Record<string, unknown>,
  benchmarkMap: Map<string, EpochBenchmark>,
): EpochBenchmarkRun => {
  const benchmarkSlug = toStringOrEmpty(row.benchmark_slug || row.benchmark_id);
  const benchmark = benchmarkMap.get(benchmarkSlug);

  return {
    id: toStringOrEmpty(row.id),
    model_version: toStringOrEmpty(row.model_version),
    benchmark_id: benchmark?.id ?? benchmarkSlug,
    score: toNumberOrNull(row.score),
    release_date: toStringOrNull(row.release_date),
    organization: toStringOrNull(row.organization),
    country: toStringOrNull(row.country),
    stderr: toNumberOrNull(row.stderr),
    score_metric: toStringOrNull(row.score_metric),
    source_name: toStringOrNull(row.source_name),
    source_link: toStringOrNull(row.source_link),
    conditions: normalizeEpochConditions(row.conditions),
    evaluation_date: normalizeEpochEvaluationDate(row.evaluation_date),
    score_unit: normalizeEpochScoreUnit(row.score_unit),
    benchmark_version: toStringOrNull(row.benchmark_version),
    benchmark_name: benchmark?.name ?? toStringOrNull(row.benchmark_name) ?? undefined,
    benchmark_slug: benchmark?.slug ?? benchmarkSlug,
  };
};

export async function getPublicEpochSnapshot(providedSnapshot?: PublicEpochSnapshot): Promise<{
  sourceContract?: number;
  fetchedAt: string | null;
  epochBenchmarks: EpochBenchmark[];
  epochModels: EpochModel[];
  epochRuns: EpochBenchmarkRun[];
} | null> {
  try {
    const filePath = path.join(
      process.cwd(),
      'public/data/epoch-benchmark-snapshot.json',
    );
    const snapshot = providedSnapshot ?? JSON.parse(await readFile(filePath, 'utf8')) as PublicEpochSnapshot;
    const epochBenchmarks = (snapshot.benchmarks ?? []).map(normalizeBenchmark);
    const benchmarkMap = new Map(
      epochBenchmarks.map((benchmark) => [benchmark.slug, benchmark]),
    );
    const epochRuns = (snapshot.runs ?? []).map((row) =>
      normalizeRun(row, benchmarkMap),
    );
    const epochModels = hydrateEpochModelsFromRuns(
      (snapshot.models ?? []).map(normalizeModel),
      epochRuns,
    );

    if (!epochBenchmarks.length || !epochRuns.length) return null;
    const fetchedAt = snapshot.fetched_at && Number.isFinite(Date.parse(snapshot.fetched_at)) ? snapshot.fetched_at : null;
    const sourceContract = (snapshot.runs ?? []).every(row => Object.hasOwn(row,'benchmark_version')) && epochBenchmarks.some(row => typeof row.metadata?.score_column === 'string') ? 2 : 1;
    return { sourceContract, fetchedAt, epochBenchmarks, epochModels, epochRuns };
  } catch {
    return null;
  }
}
