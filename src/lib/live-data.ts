import type {
  AaModel,
  EpochBenchmark,
  EpochBenchmarkRun,
  EpochModel,
} from './supabase';
import { dedupeAaModelsBySlug, hydrateEpochModelsFromRuns } from './data-integrity';
import { benchmarkName } from './benchmark-names';
import { correctAaRecord } from './aa-corrections';
import { readAaAdditionalMetrics } from './aa-evidence';
import type { TaskPreset } from './model-intelligence';
import { preferPublishedEpoch } from './epoch-selection';

type FetchOpts = {
  supabaseUrl?: string;
  supabaseAnonKey?: string;
  includeEpoch?: boolean;
};

export type LiveSnapshot = {
  aaModels: AaModel[];
  epochModels: EpochModel[];
  epochBenchmarks: EpochBenchmark[];
  epochRuns: EpochBenchmarkRun[];
  /** Epoch rows only; publisher evidence is never part of a live snapshot. */
  epochSource: 'epoch';
  /** True only when the Epoch rows are the whole corpus (not cut by the per-table row cap). */
  epochComplete: boolean;
  epochFetchedAt: string | null;
};

export type IntelligenceRefreshSource = {
  fetchedAt?: string | null;
  publishedAt?: string | null;
  snapshotId?: string | null;
  contentHash?: string | null;
  sourceKey: string;
  displayName: string;
  status: 'healthy' | 'stale' | 'partial' | 'failed' | 'unavailable';
  lastObservedAt: string | null;
  lastSuccessfulRunAt: string | null;
  coverageLabel: string | null;
  ageDays: number | null;
  message: string;
};

export type IntelligenceRefreshPayload = {
  schemaVersion: '1.0';
  delivery: {
    mode: 'build-snapshot';
    generatedAt: string;
    refreshRequiresBuild: true;
  };
  freshness: {
    updatedAt: string | null;
    aaLastSeen: string | null;
    epochFetchedAt: string | null;
    sources: IntelligenceRefreshSource[];
    fallback: {
      mode: 'live-view' | 'static-snapshot';
      fallback: boolean;
      reason: string | null;
    };
  };
  taskPresets: TaskPreset[];
  overview: {
    qualityVsPrice: {
      qualityMetricKey: 'aa_intelligence_index';
      priceMetricKey: 'price_1m_blended_3_to_1';
      qualityLabel: string;
      priceLabel: string;
    };
    coverageMetrics: Array<{
      key: string;
      label: string;
      sourceKey: string;
      unit: string;
    }>;
  };
};

const isIntelligenceRefreshPayload = (
  value: unknown,
): value is IntelligenceRefreshPayload => {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as {
    schemaVersion?: unknown;
    delivery?: unknown;
    freshness?: unknown;
    taskPresets?: unknown;
    overview?: unknown;
  };
  return (
    candidate.schemaVersion === '1.0' &&
    isRefreshDelivery(candidate.delivery) &&
    isRefreshFreshness(candidate.freshness) &&
    Array.isArray(candidate.taskPresets) &&
    candidate.taskPresets.every(isTaskPreset) &&
    isRefreshOverview(candidate.overview)
  );
};

const isObject = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === 'object';

const isRefreshDelivery = (
  value: unknown,
): value is IntelligenceRefreshPayload['delivery'] => {
  if (!isObject(value)) return false;
  return (
    value.mode === 'build-snapshot' &&
    typeof value.generatedAt === 'string' &&
    !Number.isNaN(Date.parse(value.generatedAt)) &&
    value.refreshRequiresBuild === true
  );
};

const isStringOrNull = (value: unknown): value is string | null =>
  typeof value === 'string' || value === null;

const isNumberOrNull = (value: unknown): value is number | null =>
  value === null || (typeof value === 'number' && Number.isFinite(value));

const isSourceStatus = (
  value: unknown,
): value is IntelligenceRefreshSource['status'] =>
  value === 'healthy' ||
  value === 'stale' ||
  value === 'partial' ||
  value === 'failed' ||
  value === 'unavailable';

const isMetricDirection = (value: unknown): value is 'higher-is-better' | 'lower-is-better' =>
  value === 'higher-is-better' || value === 'lower-is-better';

const isWeightsRecord = (value: unknown): value is Record<string, number> => {
  if (!isObject(value)) return false;
  return Object.values(value).every(
    (entry) => typeof entry === 'number' && Number.isFinite(entry),
  );
};

const isMetricDirectionsRecord = (
  value: unknown,
): value is Record<string, 'higher-is-better' | 'lower-is-better'> => {
  if (value === undefined) return true;
  if (!isObject(value)) return false;
  return Object.values(value).every(isMetricDirection);
};

const isTaskPreset = (value: unknown): value is TaskPreset => {
  if (!isObject(value)) return false;
  return (
    typeof value.id === 'string' &&
    value.id.length > 0 &&
    typeof value.label === 'string' &&
    value.label.length > 0 &&
    typeof value.minimumCoverage === 'number' &&
    Number.isFinite(value.minimumCoverage) &&
    isWeightsRecord(value.weights) &&
    isMetricDirectionsRecord(value.metricDirections) &&
    (value.budget === undefined || isNumberOrNull(value.budget)) &&
    (value.budgetMetricKey === undefined || isStringOrNull(value.budgetMetricKey))
  );
};

const isRefreshSource = (value: unknown): value is IntelligenceRefreshSource => {
  if (!isObject(value)) return false;
  return (
    typeof value.sourceKey === 'string' &&
    value.sourceKey.length > 0 &&
    typeof value.displayName === 'string' &&
    value.displayName.length > 0 &&
    isSourceStatus(value.status) &&
    isStringOrNull(value.lastObservedAt) &&
    isStringOrNull(value.lastSuccessfulRunAt) &&
    isStringOrNull(value.coverageLabel) &&
    isNumberOrNull(value.ageDays) &&
    typeof value.message === 'string'
  );
};

const isFallbackMetadata = (
  value: unknown,
): value is IntelligenceRefreshPayload['freshness']['fallback'] => {
  if (!isObject(value)) return false;
  const validMode =
    value.mode === 'live-view' || value.mode === 'static-snapshot';
  return (
    validMode &&
    typeof value.fallback === 'boolean' &&
    isStringOrNull(value.reason)
  );
};

const isRefreshFreshness = (
  value: unknown,
): value is IntelligenceRefreshPayload['freshness'] => {
  if (!isObject(value)) return false;
  return (
    isStringOrNull(value.updatedAt) &&
    isStringOrNull(value.aaLastSeen) &&
    isStringOrNull(value.epochFetchedAt) &&
    Array.isArray(value.sources) &&
    value.sources.every(isRefreshSource) &&
    isFallbackMetadata(value.fallback)
  );
};

const isCoverageMetric = (
  value: unknown,
): value is IntelligenceRefreshPayload['overview']['coverageMetrics'][number] => {
  if (!isObject(value)) return false;
  return (
    typeof value.key === 'string' &&
    value.key.length > 0 &&
    typeof value.label === 'string' &&
    value.label.length > 0 &&
    typeof value.sourceKey === 'string' &&
    value.sourceKey.length > 0 &&
    typeof value.unit === 'string' &&
    value.unit.length > 0
  );
};

const isRefreshOverview = (
  value: unknown,
): value is IntelligenceRefreshPayload['overview'] => {
  if (!isObject(value) || !isObject(value.qualityVsPrice)) return false;
  return (
    value.qualityVsPrice.qualityMetricKey === 'aa_intelligence_index' &&
    value.qualityVsPrice.priceMetricKey === 'price_1m_blended_3_to_1' &&
    typeof value.qualityVsPrice.qualityLabel === 'string' &&
    value.qualityVsPrice.qualityLabel.length > 0 &&
    typeof value.qualityVsPrice.priceLabel === 'string' &&
    value.qualityVsPrice.priceLabel.length > 0 &&
    Array.isArray(value.coverageMetrics) &&
    value.coverageMetrics.every(isCoverageMetric)
  );
};

/**
 * Reads the lightweight intelligence metadata snapshot from the current static
 * deployment. `cache: no-store` avoids reusing a browser-cached older deploy;
 * it does not turn the prerendered endpoint into a runtime data source.
 */
export const fetchIntelligenceRefresh = async (): Promise<IntelligenceRefreshPayload | null> => {
  try {
    const response = await fetch('/api/intelligence.json', { cache: 'no-store' });
    if (!response.ok) return null;
    const payload: unknown = await response.json();
    return isIntelligenceRefreshPayload(payload) ? payload : null;
  } catch (error) {
    console.warn('[live-data] Failed to fetch intelligence refresh metadata.', error);
    return null;
  }
};

type PublicEpochSnapshot = {
  fetched_at?: string;
  models?: Record<string, unknown>[];
  benchmarks?: Record<string, unknown>[];
  runs?: Record<string, unknown>[];
};

const CLIENT_AA_MODEL_SELECT_COLUMNS = [
  'evaluations',
  'source_metadata',
  'id',
  'name',
  'slug',
  'creator_id',
  'creator_name',
  'creator_slug',
  'aa_intelligence_index',
  'aa_coding_index',
  'aa_math_index',
  'mmlu_pro',
  'gpqa',
  'hle',
  'livecodebench',
  'scicode',
  'math_500',
  'aime',
  'price_1m_blended_3_to_1',
  'price_1m_input_tokens',
  'price_1m_output_tokens',
  'median_output_tokens_per_second',
  'median_time_to_first_token_seconds',
  'median_time_to_first_answer_token',
  'first_seen',
  'last_seen',
] as const;

const SUPABASE_PAGE_SIZE = 250;
const SUPABASE_MAX_ROWS_PER_TABLE = 250;

const toNumberOrNull = (value: unknown): number | null => {
  if (value === null || value === undefined) return null;
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
};

const toStringOrNull = (value: unknown): string | null => {
  if (value === null || value === undefined) return null;
  const str = String(value).trim();
  return str.length ? str : null;
};

const toStringOrEmpty = (value: unknown): string => {
  if (value === null || value === undefined) return '';
  return String(value);
};

const normalizeAaModel = (row: Record<string, unknown>): AaModel => ({
  id: toStringOrEmpty(row.id),
  name: toStringOrNull(row.name),
  slug: toStringOrNull(row.slug),
  creator_id: toStringOrNull(row.creator_id),
  creator_name: toStringOrNull(row.creator_name),
  creator_slug: toStringOrNull(row.creator_slug),
  evaluations: (row.evaluations as AaModel['evaluations']) ?? null,
  ...readAaAdditionalMetrics(row.evaluations as AaModel['evaluations']),
  source_metadata: (row.source_metadata as AaModel['source_metadata']) ?? null,
  aa_intelligence_index: toNumberOrNull(row.aa_intelligence_index),
  aa_coding_index: toNumberOrNull(row.aa_coding_index),
  aa_math_index: toNumberOrNull(row.aa_math_index),
  mmlu_pro: toNumberOrNull(row.mmlu_pro),
  gpqa: toNumberOrNull(row.gpqa),
  hle: toNumberOrNull(row.hle),
  livecodebench: toNumberOrNull(row.livecodebench),
  scicode: toNumberOrNull(row.scicode),
  math_500: toNumberOrNull(row.math_500),
  aime: toNumberOrNull(row.aime),
  pricing: (row.pricing as Record<string, unknown> | null) ?? null,
  price_1m_blended_3_to_1: toNumberOrNull(row.price_1m_blended_3_to_1),
  price_1m_input_tokens: toNumberOrNull(row.price_1m_input_tokens),
  price_1m_output_tokens: toNumberOrNull(row.price_1m_output_tokens),
  median_output_tokens_per_second: toNumberOrNull(row.median_output_tokens_per_second),
  median_time_to_first_token_seconds: toNumberOrNull(row.median_time_to_first_token_seconds),
  median_time_to_first_answer_token: toNumberOrNull(row.median_time_to_first_answer_token),
  first_seen: toStringOrEmpty(row.first_seen),
  last_seen: toStringOrEmpty(row.last_seen),
  company_name: toStringOrNull(row.creator_name),
});

const normalizeEpochBenchmark = (row: Record<string, unknown>): EpochBenchmark => ({
  id: toStringOrEmpty(row.id),
  slug: toStringOrEmpty(row.slug),
  name: benchmarkName(toStringOrEmpty(row.slug), null, toStringOrEmpty(row.name)),
  description: toStringOrNull(row.description),
  source: toStringOrNull(row.source),
});

const normalizeEpochModel = (row: Record<string, unknown>): EpochModel => ({
  id: toStringOrEmpty(row.id),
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

const normalizeEpochRun = (
  row: Record<string, unknown>,
  benchmarkMap: Map<string, EpochBenchmark>,
): EpochBenchmarkRun => {
  const benchmarkId = toStringOrEmpty(row.benchmark_id);
  const benchmark = benchmarkMap.get(benchmarkId);

  return {
    id: toStringOrEmpty(row.id),
    model_version: toStringOrEmpty(row.model_version),
    benchmark_id: benchmarkId,
    score: toNumberOrNull(row.score),
    release_date: toStringOrNull(row.release_date),
    organization: toStringOrNull(row.organization),
    country: toStringOrNull(row.country),
    stderr: toNumberOrNull(row.stderr),
    score_metric: toStringOrNull(row.score_metric),
    source_name: toStringOrNull(row.source_name),
    source_link: toStringOrNull(row.source_link),
    benchmark_name: benchmark?.name ?? toStringOrNull(row.benchmark_name) ?? undefined,
    benchmark_slug: benchmark?.slug ?? toStringOrNull(row.benchmark_slug) ?? undefined,
  };
};

type PagedRows = { rows: Record<string, unknown>[]; truncated: boolean };

const fetchPagedJson = async (
  url: URL,
  headers: Record<string, string>,
): Promise<PagedRows> => {
  const rows: Record<string, unknown>[] = [];
  let truncated = false;

  for (
    let offset = 0;
    offset < SUPABASE_MAX_ROWS_PER_TABLE;
    offset += SUPABASE_PAGE_SIZE
  ) {
    const pageUrl = new URL(url.toString());
    const requestLimit = Math.min(
      SUPABASE_PAGE_SIZE,
      SUPABASE_MAX_ROWS_PER_TABLE - offset,
    );
    pageUrl.searchParams.set('limit', String(requestLimit));
    pageUrl.searchParams.set('offset', String(offset));

    const response = await fetch(pageUrl.toString(), { headers, cache: 'no-store' });
    if (!response.ok) {
      throw new Error(`${url.pathname} failed with HTTP ${response.status}`);
    }

    const payload: unknown = await response.json();
    if (!Array.isArray(payload)) {
      throw new Error(`${url.pathname} returned a non-array payload`);
    }
    const page = payload as Record<string, unknown>[];
    rows.push(...page.slice(0, requestLimit));
    if (page.length < requestLimit) break;
    if (rows.length >= SUPABASE_MAX_ROWS_PER_TABLE) {
      // A full page at the cap may hide more rows, so the result cannot claim completeness.
      truncated = true;
      break;
    }
  }

  return { rows, truncated };
};

const fetchPublicEpochSnapshot = async (): Promise<{
  fetchedAt: string | null;
  epochModels: EpochModel[];
  epochBenchmarks: EpochBenchmark[];
  epochRuns: EpochBenchmarkRun[];
} | null> => {
  try {
    const response = await fetch('/data/epoch-benchmark-snapshot.json', {
      cache: 'no-store',
    });
    if (!response.ok) return null;

    const snapshot = (await response.json()) as PublicEpochSnapshot;
    const epochBenchmarks = (snapshot.benchmarks ?? []).map(normalizeEpochBenchmark);
    const benchmarkMap = new Map(epochBenchmarks.map((benchmark) => [benchmark.id, benchmark]));
    const epochRuns = (snapshot.runs ?? []).map((row) => normalizeEpochRun(row, benchmarkMap));
    const epochModels = hydrateEpochModelsFromRuns(
      (snapshot.models ?? []).map(normalizeEpochModel),
      epochRuns,
    );

    if (!epochBenchmarks.length || !epochRuns.length) return null;
    return { fetchedAt: typeof snapshot.fetched_at === 'string' ? snapshot.fetched_at : null, epochModels, epochBenchmarks, epochRuns };
  } catch (error) {
    console.warn('[live-data] Failed to fetch public Epoch benchmark snapshot.', error);
    return null;
  }
};

/** The published Epoch file is the whole Epoch corpus, so it may replace Epoch rows. */
const publicSnapshotFields = (snapshot: NonNullable<Awaited<ReturnType<typeof fetchPublicEpochSnapshot>>>) => ({
  epochModels: snapshot.epochModels,
  epochBenchmarks: snapshot.epochBenchmarks,
  epochRuns: snapshot.epochRuns,
  epochSource: 'epoch' as const,
  epochComplete: true,
  epochFetchedAt: snapshot.fetchedAt,
});

export async function fetchLiveSnapshot(opts: FetchOpts = {}): Promise<LiveSnapshot | null> {
  const supabaseUrl = opts.supabaseUrl ?? import.meta.env.PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = opts.supabaseAnonKey ?? import.meta.env.PUBLIC_SUPABASE_ANON_KEY;
  const includeEpoch = opts.includeEpoch ?? true;

  if (!supabaseUrl || !supabaseAnonKey) {
    console.warn('[live-data] Missing PUBLIC_SUPABASE_URL or PUBLIC_SUPABASE_ANON_KEY; skipping live refresh.');
    return null;
  }

  const headers = {
    apikey: supabaseAnonKey,
    Authorization: `Bearer ${supabaseAnonKey}`,
    Accept: 'application/json',
  };

  const aaModelsUrl = new URL('/rest/v1/aa_models', supabaseUrl);
  aaModelsUrl.searchParams.set('select', CLIENT_AA_MODEL_SELECT_COLUMNS.join(','));
  aaModelsUrl.searchParams.set('order', 'aa_intelligence_index.desc.nullslast');

  const epochBenchmarksUrl = new URL('/rest/v1/epoch_benchmarks', supabaseUrl);
  epochBenchmarksUrl.searchParams.set('select', 'id,slug,name,description,source');
  epochBenchmarksUrl.searchParams.set('order', 'name.asc');

  const epochModelsUrl = new URL('/rest/v1/epoch_models', supabaseUrl);
  epochModelsUrl.searchParams.set(
    'select',
    'id,model_version,model_name,display_name,organization,country,model_accessibility,release_date,eci_score,training_compute_flop,training_compute_confidence,description',
  );
  epochModelsUrl.searchParams.set('order', 'eci_score.desc.nullslast');

  const epochRunsUrl = new URL('/rest/v1/epoch_benchmark_runs', supabaseUrl);
  epochRunsUrl.searchParams.set(
    'select',
    'id,model_version,benchmark_id,score,release_date,organization,country,stderr,score_metric,source_name,source_link',
  );
  epochRunsUrl.searchParams.set('order', 'score.desc.nullslast');
  const epochRunsFallbackUrl = new URL(epochRunsUrl.toString());
  epochRunsFallbackUrl.searchParams.set(
    'select',
    'id,model_version,benchmark_id,score,release_date,organization,country,stderr',
  );

  try {
    const aaModelsRaw = (await fetchPagedJson(aaModelsUrl, headers)).rows;
    const aaModels = dedupeAaModelsBySlug(aaModelsRaw.map((row) => normalizeAaModel(correctAaRecord(row))));
    if (!includeEpoch) {
      return { aaModels, epochModels: [], epochBenchmarks: [], epochRuns: [], epochSource: 'epoch', epochComplete: false, epochFetchedAt: null };
    }

    const epochReceiptUrl = new URL('/rest/v1/epoch_data_files', supabaseUrl);
    epochReceiptUrl.search = 'select=fetched_at&order=fetched_at.desc&limit=1';
    const [publicEpochSnapshot, epochReceipt] = await Promise.all([
      fetchPublicEpochSnapshot(),
      fetch(epochReceiptUrl, { headers }).then(response => response.ok ? response.json() : []).catch(() => []),
    ]);
    const databaseFetchedAt = epochReceipt?.[0]?.fetched_at ?? null;
    if (publicEpochSnapshot && preferPublishedEpoch(publicEpochSnapshot, databaseFetchedAt, databaseFetchedAt ? 1 : 0)) {
      return { aaModels, ...publicSnapshotFields(publicEpochSnapshot) };
    }

    const [epochModelsRaw, epochBenchmarksRaw] = await Promise.all([
      fetchPagedJson(epochModelsUrl, headers),
      fetchPagedJson(epochBenchmarksUrl, headers),
    ]);
    let epochRunsRaw: PagedRows;
    try {
      epochRunsRaw = await fetchPagedJson(epochRunsUrl, headers);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (!message.includes('score_metric') && !message.includes('source_name')) {
        throw error;
      }
      epochRunsRaw = await fetchPagedJson(epochRunsFallbackUrl, headers);
    }
    const epochBenchmarks = epochBenchmarksRaw.rows.map(normalizeEpochBenchmark);
    const benchmarkMap = new Map(epochBenchmarks.map((benchmark) => [benchmark.id, benchmark]));
    const epochRuns = epochRunsRaw.rows.map((row) => normalizeEpochRun(row, benchmarkMap));
    const epochModels = hydrateEpochModelsFromRuns(
      epochModelsRaw.rows.map(normalizeEpochModel),
      epochRuns,
    );

    if (publicEpochSnapshot && preferPublishedEpoch(publicEpochSnapshot, databaseFetchedAt, epochRuns.length)) {
      return { aaModels, ...publicSnapshotFields(publicEpochSnapshot) };
    }

    return {
      aaModels,
      epochModels,
      epochBenchmarks,
      epochRuns,
      epochSource: 'epoch',
      epochComplete: !epochModelsRaw.truncated && !epochBenchmarksRaw.truncated && !epochRunsRaw.truncated,
      epochFetchedAt: databaseFetchedAt,
    };
  } catch (error) {
    console.warn('[live-data] Failed to fetch live snapshot; using server snapshot.', error);
    return null;
  }
}
