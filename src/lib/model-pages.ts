import { contextReadings } from './context-length';
import { formatPoints } from './format-utils';
import { taskCost, taskTime, taskTokens, tokenPrice } from './task-format';
import { publisherRunDates, runMeasurements, type PublisherRunDates, type RunMeasurements } from './epoch-observations';
import type {BoundSource,VerifiedBindings} from './catalog-bindings';
/**
 * Build-time model pages: one static URL per Artificial Analysis row.
 *
 * Everything here is pure so the page, the per-model JSON endpoint, the
 * sitemap, and llms-full.txt all derive from the same record and can be
 * unit-tested without a database. src/lib/model-pages-data.ts does the
 * loading.
 */
import type { AaModel, EpochBenchmark, EpochBenchmarkRun } from './supabase';
import type { PublicPoliBenchModel, PublicPoliBenchSnapshot } from './polibench-snapshot';
import { buildPassportRoutes, type ModelPassport, type ModelPassportAlias } from './model-passport';
import { AUTHOR_REF } from './author';
import { formatUsd, reportedCost } from './measure-format';
import { aaEvidenceNote } from './aa-evidence';
import { AA_ADDITIONAL_METRIC_IDS, AA_ADDITIONAL_METRICS, isAaAdditionalMetric } from './aa-metrics';
import { isCurrentMeasuredModel } from './model-spotlight';
import { displayName, levelName } from './model-name-parts';
import type { ShownFacts } from './model-results';
import { EXPERIMENTAL_SOURCES } from './publisher-evidence';
import { datasetMetadata } from './dataset-metadata';
import { fitDescription, META_DESCRIPTION_MAX } from './meta-description';
import { resolveEpochRunSource } from './benchmark-catalog';

export const SITE_ORIGIN = 'https://aistats.jonathanrreed.com';
export const MODEL_PAGE_SCHEMA = 'ai-stats-model-page.v1' as const;

export const slugify = (value: string): string =>
  value
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

/** AA slugs are unique after dedupe; the fallbacks only cover missing rows. */
export const modelPageSlug = (model: Pick<AaModel, 'slug' | 'name' | 'id'>): string =>
  slugify(model.slug ?? '') || slugify(model.name ?? '') || slugify(model.id) || 'model';

export const modelPagePath = (slug: string): string => `/models/${slug}`;

export type ModelPageMetric = {
  key: string;
  label: string;
  value: number | null;
  /** Human-readable unit for the receipt and the JSON-LD PropertyValue. */
  unit: string;
  source: 'Artificial Analysis' | 'OpenRouter' | 'LiteLLM';
};

export type ModelPageEpochRun = {
  benchmarkSlug: string;
  benchmark: string;
  score: number | null;
  scoreUnit: 'native' | 'percent' | 'fraction' | null;
  benchmarkVersion: string | null;
  conditions: Record<string, string | number | boolean> | null;
  stderr: number | null;
  scoreMetric: string | null;
  sourceName: string | null;
  sourceLink: string | null;
  releaseDate: string | null;
};

export type ModelPageExperimentalRun = RunMeasurements & PublisherRunDates & {
  evaluationDate?: string | null;
  releaseDate?: string | null;
  benchmark: string;
  benchmarkSlug: string;
  setting: string | null;
  metric: string | null;
  score: number;
  unit: NonNullable<EpochBenchmarkRun['score_unit']>;
  low: number | null;
  high: number | null;
  games: number | null;
  sourceLink: string | null;
};

export type ModelPagePoliBench = {
  slug: string;
  label: string;
  status: string;
  evidenceLabel: string;
  completionRate: number;
  robustness: number;
  lastRunFinishedAt: string | null;
  url: string;
};

export type ModelPageRecord = {
  schema: typeof MODEL_PAGE_SCHEMA;
  id: string;
  slug: string;
  path: string;
  url: string;
  name: string;
  provider: string;
  aaSlug: string | null;
  /** Artificial Analysis lists $0, which it also uses where it has no price, so no price is shown. */
  priceListedAsZero: boolean;
  aaEvidenceNote: string;
  firstSeen: string | null;
  lastSeen: string | null;
  /** YYYY-MM-DD form of lastSeen for sitemap lastmod and dateModified. */
  lastSeenDate: string | null;
  /** Passes the dashboard's current-measured filter: recent, priced, and benchmarked. */
  current: boolean;
  pricing: ModelPageMetric[];
  speed: ModelPageMetric[];
  context: ModelPageMetric[];
  benchmarks: ModelPageMetric[];
  indexes: ModelPageMetric[];
  epochRuns: ModelPageEpochRun[];
  experimentalRuns: ModelPageExperimentalRun[];
  catalog: {
    openRouterId: string | null;
    openRouterName: string | null;
    openRouterUrl: string | null;
    inputModalities: string[];
    outputModalities: string[];
    supportedParameters: string[];
    isFree: boolean;
    usageRank: number | null;
    usageTokens: number | null;
    endpointProviderCount: number | null;
    endpointProviders: string[];
    quantizations: string[];
    huggingFaceId: string | null;
    huggingFaceUrl: string | null;
    huggingFaceDownloads: number | null;
    huggingFaceLikes: number | null;
    huggingFaceLastModified: string | null;
    liteLlmId: string | null;
    liteLlmProvider: string | null;
    liteLlmMode: string | null;
    capabilities: string[];
  };
  poliBench: ModelPagePoliBench | null;
  aliases: ModelPassportAlias[];
  routes: ModelPassport['routes'];
};

export type ModelPageContext = {
  epochBenchmarks?: EpochBenchmark[];
  epochRuns?: EpochBenchmarkRun[];
  publisherRuns?: EpochBenchmarkRun[];
  poliBench?: PublicPoliBenchSnapshot | null;
  verifiedBindings?:VerifiedBindings;
};

const preciseNumber=(value:number):string=>new Intl.NumberFormat('en-US',{maximumSignificantDigits:12,useGrouping:false}).format(value);
const num = (value: unknown): number | null => typeof value === 'number' && Number.isFinite(value) ? value : null;
const rounded = (value: number): string => Math.round(value).toLocaleString('en-US');
export const formatExperimentalScore = (run: ModelPageExperimentalRun): string =>
  run.unit === 'native'
    ? run.metric === 'Elo' ? `${rounded(run.score)} Elo` : run.score.toFixed(2)
    : formatEpochScore(run.score, run.unit);
/** A bound or half-width on the run's own scale: Elo and other native scores round to whole numbers, shares keep one decimal. */
const experimentalBound = (run: ModelPageExperimentalRun, value: number): string =>
  run.unit === 'fraction' ? `${(value * 100).toFixed(1)}%` : run.unit === 'percent' ? `${value.toFixed(1)}%` :
    run.metric === 'Elo' ? rounded(value) : Math.abs(value) >= 100 ? rounded(value) : value.toFixed(2);
export const formatExperimentalRange = (run: ModelPageExperimentalRun): string | null =>
  run.low !== null && run.high !== null ? `${experimentalBound(run, run.low).replace(/%$/, '')} to ${experimentalBound(run, run.high)}` : null;

const UNCERTAINTY_NAMES = { ci95: '95% CI', stderr: 'SE', sd: 'SD' } as const;
/** The published spread with its kind named, or null when the source records none. */
export const formatExperimentalSpread = (run: ModelPageExperimentalRun): string | null => {
  const spread = run.uncertainty;
  if (!spread) return null;
  const name = UNCERTAINTY_NAMES[spread.kind];
  if (spread.low !== undefined && spread.high !== undefined) {
    return `${name} ${experimentalBound(run, spread.low).replace(/%$/, '')} to ${experimentalBound(run, spread.high)}`;
  }
  return spread.halfWidth !== undefined ? `${name} ± ${experimentalBound(run, spread.halfWidth)}` : null;
};
/** What the score rests on, in the source's own unit: "4 runs", "10,321 votes". */
export const formatExperimentalSamples = (run: ModelPageExperimentalRun): string | null =>
  run.samples ? `${run.samples.count.toLocaleString('en-US')} ${run.samples.unit}` : null;
export const formatExperimentalCost = (run: ModelPageExperimentalRun): string | null =>
  reportedCost(run.costUsdPerTask) !== undefined ? `${formatUsd(run.costUsdPerTask!)} per task` :
    reportedCost(run.costUsdTotal) !== undefined ? `${formatUsd(run.costUsdTotal!)} total` : null;

export function formatEpochScore(value:number|null,unit:'native'|'percent'|'fraction'|null):string{
  if(value===null)return 'Not available';
  if(unit==='fraction')return `${preciseNumber(value*100)}%`;
  if(unit==='percent')return `${preciseNumber(value)}%`;
  return preciseNumber(value);
}

const finite = (value: unknown): number | null => {
  if (typeof value !== 'number' && !(typeof value === 'string' && value.trim() && /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(value.trim()))) return null;
  const num = typeof value === 'number' ? value : Number(value.trim());
  return Number.isFinite(num) ? num : null;
};

const nonnegative = (value: unknown): number | null => {
 const num=finite(value);return num!==null&&num>=0?num:null;
};
const positive = (value: unknown): number | null => {
  const num = finite(value);
  return num !== null && num > 0 ? num : null;
};

const text = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() ? value.trim() : null;

const list = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string' && item.length > 0) : [];

const isoDate = (value: string | null): string | null => {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString().slice(0, 10);
};

/** AA receipts may show Epoch results only through reviewed exact native IDs. */
export const matchEpochRuns = (
  _model: Pick<AaModel, 'name' | 'slug'>,
  runs: EpochBenchmarkRun[],
  benchmarks: EpochBenchmark[],
  verifiedVersions:string[]=[],
): ModelPageEpochRun[] => {
  const versions=new Set(verifiedVersions);
  if(!versions.size)return [];
  const benchmarkById = new Map(benchmarks.map((benchmark) => [benchmark.id, benchmark]));
  return runs.filter(run=>versions.has(run.model_version))
    .map((run) => {
      const benchmark = benchmarkById.get(run.benchmark_id);
      const source = resolveEpochRunSource(run.source_name, run.source_link);
      return {
        benchmarkSlug: run.benchmark_slug ?? benchmark?.slug ?? run.benchmark_id,
        benchmark: run.benchmark_name ?? benchmark?.name ?? run.benchmark_id,
        score: finite(run.score),
        scoreUnit: run.score_unit ?? null,
        benchmarkVersion: text(run.benchmark_version),
        conditions: run.conditions && typeof run.conditions === 'object' ? run.conditions : null,
        stderr: finite(run.stderr),
        scoreMetric: text(run.score_metric),
        sourceName: source.sourceName,
        sourceLink: source.sourceUrl,
        releaseDate: text(run.release_date),
      };
    })
    .sort((a, b) => a.benchmark.localeCompare(b.benchmark));
};

const findPoliBenchModel = (
  verifiedKey:string|undefined,
  snapshot: PublicPoliBenchSnapshot | null | undefined,
): PublicPoliBenchModel | null => {
  const key = text(verifiedKey);
  if (!key || !snapshot) return null;
  return snapshot.models.find((entry) => entry.modelSlug === key) ?? null;
};

const poliBenchModelUrl = (slug: string): string =>
  `https://polibench.jonathanrreed.com/v1/models/${slug.split('/').map(encodeURIComponent).join('/')}/`;

const metric = (
  key: string,
  label: string,
  value: number | null,
  unit: string,
  source: ModelPageMetric['source'],
): ModelPageMetric => ({ key, label, value, unit, source });

export const buildModelPageRecord = (
  model: AaModel,
  slug: string,
  context: ModelPageContext = {},
): ModelPageRecord => {
  const name = text(model.name) ?? text(model.slug) ?? model.id;
  const provider = text(model.company_name) ?? text(model.creator_name) ?? 'Unknown provider';
  const openRouterId = text(model.openrouter_id);
  const huggingFaceId = text(model.hf_model_id);
  const poliBench = findPoliBenchModel(context.verifiedBindings?.[model.id]?.polibench, context.poliBench);
  const now = new Date().toISOString();
  const additional = AA_ADDITIONAL_METRIC_IDS.map(key => {
    const { label, unit } = AA_ADDITIONAL_METRICS[key];
    return unit === 'points'
      ? metric(key, 'Artificial Analysis ' + label, finite(model[key]), 'points', 'Artificial Analysis')
      : metric(key, label, finite(model[key]), 'fraction correct', 'Artificial Analysis');
  });

  const aliases: ModelPassportAlias[] = [
    {
      sourceKey: 'artificial_analysis',
      sourceName: 'Artificial Analysis',
      sourceModelKey: text(model.slug) ?? model.id,
      sourceModelName: name,
      matchMethod: 'source_native',
      confidence: 1,
      provenance: 'aa_models row',
      updatedAt: model.last_seen ?? now,
    },
  ];
  if (openRouterId) {
    aliases.push({
      sourceKey: 'openrouter',
      sourceName: 'OpenRouter',
      sourceModelKey: openRouterId,
      sourceModelName: text(model.openrouter_name),
      matchMethod: 'explicit_cross_source',
      confidence: 1,
      provenance: 'openrouter_models catalog match',
      updatedAt: model.last_seen ?? now,
    });
  }
  if (huggingFaceId) {
    aliases.push({
      sourceKey: 'huggingface',
      sourceName: 'Hugging Face Hub',
      sourceModelKey: huggingFaceId,
      sourceModelName: null,
      matchMethod: 'explicit_cross_source',
      confidence: 1,
      provenance: 'huggingface_models catalog match',
      updatedAt: text(model.hf_last_modified) ?? model.last_seen ?? now,
    });
  }
  if (text(model.litellm_model_id)) {
    aliases.push({
      sourceKey: 'litellm',
      sourceName: 'LiteLLM',
      sourceModelKey: model.litellm_model_id as string,
      sourceModelName: null,
      matchMethod: 'explicit_cross_source',
      confidence: 1,
      provenance: 'litellm catalog match',
      updatedAt: model.last_seen ?? now,
    });
  }
  if (poliBench) {
    aliases.push({
      sourceKey: 'polibench',
      sourceName: 'PoliBench',
      sourceModelKey: poliBench.modelSlug,
      sourceModelName: poliBench.label,
      matchMethod: 'explicit_cross_source',
      confidence: 1,
      provenance: 'polibench public snapshot, OpenRouter slug match',
      updatedAt: poliBench.lastRunFinishedAt
        ? new Date(poliBench.lastRunFinishedAt).toISOString()
        : model.last_seen ?? now,
    });
  }

  const supportedParameters = list(model.openrouter_supported_parameters);
  const inputModalities = list(model.openrouter_input_modalities);
  const outputModalities = list(model.openrouter_output_modalities);
  const capabilities = [
    supportedParameters.includes('tools') || model.litellm_supports_function_calling ? 'Tool calls' : null,
    inputModalities.includes('image') || model.litellm_supports_vision ? 'Image input' : null,
    outputModalities.includes('image') ? 'Image output' : null,
    model.litellm_supports_reasoning ? 'Reasoning' : null,
    model.litellm_supports_prompt_caching ? 'Prompt caching' : null,
    model.litellm_supports_web_search ? 'Web search' : null,
    model.litellm_supports_system_messages ? 'System messages' : null,
  ].filter((value): value is string => value !== null);

  return {
    schema: MODEL_PAGE_SCHEMA,
    id: model.id,
    slug,
    path: modelPagePath(slug),
    url: `${SITE_ORIGIN}${modelPagePath(slug)}`,
    name,
    provider,
    aaSlug: text(model.slug),
    priceListedAsZero: model.price_listed_as_zero === true,
    aaEvidenceNote: aaEvidenceNote(model.source_metadata),
    firstSeen: text(model.first_seen),
    lastSeen: text(model.last_seen),
    lastSeenDate: isoDate(text(model.last_seen)),
    current: isCurrentMeasuredModel(model),
    pricing: [
      metric('price_1m_input_tokens', 'Input price per 1M tokens', nonnegative(model.price_1m_input_tokens), 'USD', 'Artificial Analysis'),
      metric('price_1m_output_tokens', 'Output price per 1M tokens', nonnegative(model.price_1m_output_tokens), 'USD', 'Artificial Analysis'),
      metric('price_1m_blended_3_to_1', 'Blended price per 1M tokens, 3:1 input to output', nonnegative(model.price_1m_blended_3_to_1), 'USD', 'Artificial Analysis'),
      metric('openrouter_prompt_price_1m', 'OpenRouter input price per 1M tokens', nonnegative(model.openrouter_prompt_price_1m), 'USD', 'OpenRouter'),
      metric('openrouter_completion_price_1m', 'OpenRouter output price per 1M tokens', nonnegative(model.openrouter_completion_price_1m), 'USD', 'OpenRouter'),
      metric('openrouter_endpoint_prompt_price_1m', 'Cheapest OpenRouter route, input', nonnegative(model.openrouter_endpoint_prompt_price_1m), 'USD', 'OpenRouter'),
      metric('openrouter_endpoint_completion_price_1m', 'Cheapest OpenRouter route, output', nonnegative(model.openrouter_endpoint_completion_price_1m), 'USD', 'OpenRouter'),
    ],
    speed: [
      metric('median_output_tokens_per_second', 'Output speed', positive(model.median_output_tokens_per_second), 'tokens per second', 'Artificial Analysis'),
      metric('median_time_to_first_token_seconds', 'Time to first token', positive(model.median_time_to_first_token_seconds), 'seconds', 'Artificial Analysis'),
      metric('median_time_to_first_answer_token', 'Time to first answer token', positive(model.median_time_to_first_answer_token), 'seconds', 'Artificial Analysis'),
      metric('aa_task_seconds', 'Time per Index task', positive(model.aa_task_seconds), 'seconds', 'Artificial Analysis'),
      metric('aa_task_output_tokens', 'Output tokens per Index task', positive(model.aa_task_output_tokens), 'tokens', 'Artificial Analysis'),
      metric('aa_task_input_tokens', 'Input tokens per Index task', positive(model.aa_task_input_tokens), 'tokens', 'Artificial Analysis'),
    ],
    context: [
      metric('aa_context_window', 'Context length', positive(model.aa_context_window), 'tokens', 'Artificial Analysis'),
      metric('openrouter_context_length', 'Context length', positive(model.openrouter_context_length), 'tokens', 'OpenRouter'),
      metric('litellm_max_input_tokens', 'Max input tokens', positive(model.litellm_max_input_tokens), 'tokens', 'LiteLLM'),
      metric('litellm_max_output_tokens', 'Max output tokens', positive(model.litellm_max_output_tokens), 'tokens', 'LiteLLM'),
    ],
    benchmarks: [
      metric('mmlu_pro', 'MMLU-Pro', finite(model.mmlu_pro), 'fraction correct', 'Artificial Analysis'),
      metric('gpqa', 'GPQA Diamond', finite(model.gpqa), 'fraction correct', 'Artificial Analysis'),
      metric('hle', "Humanity's Last Exam", finite(model.hle), 'fraction correct', 'Artificial Analysis'),
      metric('aime', 'AIME', finite(model.aime), 'fraction correct', 'Artificial Analysis'),
      metric('livecodebench', 'LiveCodeBench', finite(model.livecodebench), 'fraction correct', 'Artificial Analysis'),
      metric('scicode', 'SciCode', finite(model.scicode), 'fraction correct', 'Artificial Analysis'),
      metric('math_500', 'MATH-500', finite(model.math_500), 'fraction correct', 'Artificial Analysis'),
      ...additional.filter(entry => entry.unit === 'fraction correct'),
    ],
    indexes: [
      metric('aa_intelligence_index', 'Artificial Analysis Intelligence Index', finite(model.aa_intelligence_index), 'points', 'Artificial Analysis'),
      metric('aa_coding_index', 'Artificial Analysis Coding Index', finite(model.aa_coding_index), 'points', 'Artificial Analysis'),
      metric('aa_agentic_index', 'Artificial Analysis Agentic Index', finite(model.aa_agentic_index), 'points', 'Artificial Analysis'),
      metric('aa_math_index', 'Artificial Analysis Math Index', finite(model.aa_math_index), 'points', 'Artificial Analysis'),
      ...additional.filter(entry => entry.unit === 'points'),
    ],
    epochRuns: matchEpochRuns(model, context.epochRuns ?? [], context.epochBenchmarks ?? [],
      context.verifiedBindings?.[model.id]?.['epoch-ai']?[context.verifiedBindings[model.id]['epoch-ai']!]:[]),
    experimentalRuns: (context.publisherRuns ?? []).flatMap((run) => {
      const score = num(run.score);
      if (score === null || !run.source_key || !EXPERIMENTAL_SOURCES.has(run.source_key) ||
        context.verifiedBindings?.[model.id]?.[run.source_key as BoundSource] !== run.model_version) return [];
      return [{
        benchmark: run.source_name ?? run.benchmark_name ?? run.source_key,
        benchmarkSlug: run.benchmark_slug ?? run.benchmark_id,
        setting: typeof run.conditions?.reasoningEffort === 'string' ? run.conditions.reasoningEffort : null,
        metric: run.score_metric ?? null,
        score,
        unit: run.score_unit ?? 'native',
        ...runMeasurements(run),
        ...publisherRunDates(run),
        evaluationDate: run.evaluation_date ?? null,
        releaseDate: run.release_date,
        low: run.uncertainty?.kind === 'ci95' ? run.uncertainty.low ?? null : null,
        high: run.uncertainty?.kind === 'ci95' ? run.uncertainty.high ?? null : null,
        games: run.samples?.unit === 'games' ? run.samples.count : null,
        sourceLink: run.source_link ?? null,
      }];
    }),
    catalog: {
      openRouterId,
      openRouterName: text(model.openrouter_name),
      openRouterUrl: openRouterId ? `https://openrouter.ai/${openRouterId}` : null,
      inputModalities,
      outputModalities,
      supportedParameters,
      isFree: model.openrouter_is_free === true,
      usageRank: positive(model.openrouter_usage_rank),
      usageTokens: positive(model.openrouter_usage_tokens),
      endpointProviderCount: positive(model.openrouter_endpoint_provider_count),
      endpointProviders: list(model.openrouter_endpoint_providers),
      // OpenRouter writes "unknown" where a provider states none, which is a missing value.
      quantizations: list(model.openrouter_endpoint_quantizations).filter((value) => value.toLowerCase() !== 'unknown'),
      huggingFaceId,
      huggingFaceUrl: huggingFaceId ? `https://huggingface.co/${huggingFaceId}` : null,
      huggingFaceDownloads: positive(model.hf_downloads),
      huggingFaceLikes: positive(model.hf_likes),
      huggingFaceLastModified: text(model.hf_last_modified),
      liteLlmId: text(model.litellm_model_id),
      liteLlmProvider: text(model.litellm_provider),
      liteLlmMode: text(model.litellm_mode),
      capabilities,
    },
    poliBench: poliBench
      ? {
          slug: poliBench.modelSlug,
          label: poliBench.label,
          status: poliBench.status,
          evidenceLabel: poliBench.evidenceLabel,
          completionRate: poliBench.completionRate,
          robustness: poliBench.robustness,
          lastRunFinishedAt: poliBench.lastRunFinishedAt
            ? new Date(poliBench.lastRunFinishedAt).toISOString()
            : null,
          url: poliBenchModelUrl(poliBench.modelSlug),
        }
      : null,
    aliases,
    routes: buildPassportRoutes(name, aliases, model.id),
  };
};

/** Slugs are unique by construction; a collision gets a numeric suffix rather than a lost page. */
export const buildModelPageRecords = (
  models: AaModel[],
  context: ModelPageContext = {},
): ModelPageRecord[] => {
  const seen = new Map<string, number>();
  return models.map((model) => {
    const base = modelPageSlug(model);
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    const slug = count === 0 ? base : `${base}-${count + 1}`;
    return buildModelPageRecord(model, slug, context);
  });
};

const SOURCE_URLS = {
  'Artificial Analysis': 'https://artificialanalysis.ai/',
  OpenRouter: 'https://openrouter.ai/',
  LiteLLM: 'https://github.com/BerriAI/litellm',
  'Hugging Face Hub': 'https://huggingface.co/',
  'Epoch AI': 'https://epoch.ai/benchmarks',
  PoliBench: 'https://polibench.jonathanrreed.com/v1/',
} as const;

export const modelPageTitle = (name: string, catalogSlug?: string): string => {
  // Spell out a trailing plus so punctuation-insensitive search keeps variants distinct.
  // The visible model heading retains the original source name.
  const searchName = displayName(name).replace(/\+\s*$/, ' Plus');
  const label = catalogSlug ? `${searchName} (${catalogSlug})` : searchName;
  const detailed = `${label} price, speed, and benchmarks | AI Stats`;
  if (detailed.length <= 70) return detailed;
  const branded = `${label} | AI Stats`;
  return branded.length <= 70 ? branded : label;
};

/** The name, then as many readings as fit, in the order people ask for them. */
export const modelPageDescription = (record: ModelPageRecord): string => {
  const parts: string[] = [];
  const input = record.pricing.find((m) => m.key === 'price_1m_input_tokens')?.value;
  const output = record.pricing.find((m) => m.key === 'price_1m_output_tokens')?.value;
  const speed = record.speed.find((m) => m.key === 'median_output_tokens_per_second')?.value;
  const index = record.indexes.find((m) => m.key === 'aa_intelligence_index')?.value;
  if (input !== null && input !== undefined && output !== null && output !== undefined) {
    parts.push(`${tokenPrice(input)} in and ${tokenPrice(output)} out per 1M tokens`);
  }
  if (index !== null && index !== undefined) parts.push(`AA Index ${formatPoints(index)}`);
  if (speed) parts.push(`${speed.toFixed(0)} tokens per second`);
  const lead = () => `${record.name}: ${parts.join(', ')}.`;
  while (parts.length > 1 && lead().length > META_DESCRIPTION_MAX) parts.pop();
  return parts.length
    ? fitDescription(lead(), [`By ${record.provider}, with sources and dates.`, `By ${record.provider}.`])
    : fitDescription(`${record.name} by ${record.provider}.`, 'Price, speed and benchmark scores, with sources and dates.');
};

const propertyValue = (m: ModelPageMetric) => ({
  '@type': 'PropertyValue',
  name: m.label,
  propertyID: m.key,
  value: m.value,
  unitText: m.unit,
  description: `Source: ${m.source}`,
});

/** Nodes appended to the page graph. The Layout already emits WebSite, WebPage, and the author. */
export const buildModelJsonLd = (record: ModelPageRecord, { results, taskCostUsd }: ShownFacts): Record<string, unknown>[] => {
  const measured = [...record.pricing, ...record.speed, ...record.context, ...record.benchmarks, ...record.indexes]
    .filter((m) => m.value !== null);
  if (taskCostUsd !== null) measured.push({ key: 'aa_task_cost', label: 'Cost per Index task', value: taskCostUsd, unit: 'USD', source: 'Artificial Analysis' });
  // Artificial Analysis's own scores are measured above, under the same key.
  const others = results.filter(({ slug }) => !measured.some(({ key }) => key === slug));
  const sources = new Set<string>([SOURCE_URLS['Artificial Analysis']]);
  if (record.catalog.openRouterId) sources.add(SOURCE_URLS.OpenRouter);
  if (record.catalog.liteLlmId) sources.add(SOURCE_URLS.LiteLLM);
  if (record.catalog.huggingFaceId) sources.add(SOURCE_URLS['Hugging Face Hub']);
  if (record.epochRuns.length) sources.add(SOURCE_URLS['Epoch AI']);
  for (const run of record.experimentalRuns) if (run.sourceLink) sources.add(run.sourceLink);
  for (const { source } of others) if (source) sources.add(source.url);
  if (record.poliBench) sources.add(SOURCE_URLS.PoliBench);
  const sameAs = [record.catalog.openRouterUrl, record.catalog.huggingFaceUrl, record.poliBench?.url ?? null]
    .filter((value): value is string => value !== null);
  const identifiers = record.aliases.map((alias) => ({
    '@type': 'PropertyValue',
    propertyID: alias.sourceKey,
    name: alias.sourceName,
    value: alias.sourceModelKey,
  }));

  return [
    {
      '@type': 'Thing',
      '@id': `${record.url}#model`,
      name: record.name,
      identifier: identifiers,
      ...(sameAs.length ? { sameAs } : {}),
      url: record.url,
    },
    {
      '@type': 'Dataset',
      '@id': `${record.url}#dataset`,
      name: `${record.name} measurements on AI Stats`,
      description: modelPageDescription(record),
      url: record.url,
      about: { '@id': `${record.url}#model` },
      creator: AUTHOR_REF,
      ...datasetMetadata(SITE_ORIGIN),
      isBasedOn: [...sources],
      ...(record.firstSeen && record.lastSeen
        ? { temporalCoverage: `${record.firstSeen.slice(0, 10)}/${record.lastSeen.slice(0, 10)}` }
        : {}),
      ...(record.lastSeenDate ? { dateModified: record.lastSeenDate } : {}),
      distribution: [
        {
          '@type': 'DataDownload',
          encodingFormat: 'application/json',
          contentUrl: `${SITE_ORIGIN}/api/model-pages/${record.slug}.json`,
        },
      ],
      variableMeasured: [...measured.map(propertyValue), ...others.map((result) => ({
        '@type': 'PropertyValue', name: result.fullName ?? result.name, propertyID: result.slug, value: result.value, unitText: result.unit,
        description: [result.level && `Level: ${levelName(result.level)}`, result.source && `Source: ${result.source.host}`].filter(Boolean).join('. '),
      }))],
      inLanguage: 'en-US',
    },
    {
      '@type': 'BreadcrumbList',
      '@id': `${record.url}#breadcrumb`,
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'AI Stats', item: `${SITE_ORIGIN}/` },
        { '@type': 'ListItem', position: 2, name: 'Models', item: `${SITE_ORIGIN}/models` },
        { '@type': 'ListItem', position: 3, name: record.name, item: record.url },
      ],
    },
  ];
};

const money = (value: number | null): string => tokenPrice(value) ?? 'n/a';
const score = (value: number | null): string => {
  if (value === null) return 'n/a';
  return value <= 1 ? `${(value * 100).toFixed(1)}%` : formatPoints(value);
};

/** Compact per-model lines for llms-full.txt. */
export const modelRecordToText = (record: ModelPageRecord, { results, taskCostUsd }: ShownFacts): string => {
  const get = (group: ModelPageMetric[], key: string) => group.find((m) => m.key === key)?.value ?? null;
  const speed = get(record.speed, 'median_output_tokens_per_second');
  const capabilityIndexes = record.indexes.flatMap(m =>
    isAaAdditionalMetric(m.key) && m.value !== null ? [`${AA_ADDITIONAL_METRICS[m.key].label} ${formatPoints(m.value)}`] : []);
  const lines = [
    `### ${record.name} (${record.provider})`,
    `- Page: ${record.url}`,
    `- JSON: ${SITE_ORIGIN}/api/model-pages/${record.slug}.json`,
    `- Price per 1M tokens (Artificial Analysis): input ${money(get(record.pricing, 'price_1m_input_tokens'))}, output ${money(get(record.pricing, 'price_1m_output_tokens'))}, blended 3:1 ${money(get(record.pricing, 'price_1m_blended_3_to_1'))}`,
    `- Speed (Artificial Analysis): ${speed === null ? 'n/a' : formatPoints(speed)} tokens/s, time to first token ${get(record.speed, 'median_time_to_first_token_seconds')?.toFixed(2) ?? 'n/a'} s, time to first answer token ${get(record.speed, 'median_time_to_first_answer_token')?.toFixed(2) ?? 'n/a'} s`,
    `- AA indexes: intelligence ${score(get(record.indexes, 'aa_intelligence_index'))}, coding ${score(get(record.indexes, 'aa_coding_index'))}, math ${score(get(record.indexes, 'aa_math_index'))}${capabilityIndexes.length ? ', ' + capabilityIndexes.join(', ') : ''}`,
    `- Benchmarks (Artificial Analysis): ${record.benchmarks.filter(m => m.value !== null || !isAaAdditionalMetric(m.key)).map(m => `${m.label} ${score(m.value)}`).join(', ')}`,
  ];
  const spent = [taskCost(taskCostUsd), taskTime(get(record.speed, 'aa_task_seconds')), ...(['output', 'input'] as const).map((side) => {
    const tokens = taskTokens(get(record.speed, `aa_task_${side}_tokens`));
    return tokens && `${tokens} ${side} tokens`;
  })].filter(Boolean);
  if (spent.length) lines.push(`- Per Index task (Artificial Analysis): ${spent.join(', ')}`);
  if (results.length) lines.push(`- Benchmark results: ${results.map((result) => {
    const details = [result.level ? levelName(result.level) : 'level not stated', result.agent, result.place && `rank ${result.place} of ${result.of}`, result.experimental && 'experimental'].filter(Boolean);
    return `${result.fullName ?? result.name} ${result.score} (${details.join(', ')})`;
  }).join(', ')}`);
  for (const { value, sources } of contextReadings(record.context)) lines.push(`- Context length (${sources.join(' and ')}): ${value.toLocaleString('en-US')} tokens`);
  if (record.catalog.openRouterId) lines.push(`- OpenRouter id: ${record.catalog.openRouterId}`);
  if (record.catalog.huggingFaceId) lines.push(`- Hugging Face: ${record.catalog.huggingFaceId}`);
  if (record.epochRuns.length) {
    lines.push(`- Epoch AI runs: ${record.epochRuns.map((run) => `${run.benchmark} ${formatEpochScore(run.score,run.scoreUnit)}${run.conditions?` (${Object.entries(run.conditions).map(([key,value])=>`${key}: ${value}`).join(', ')})`:''}`).join(', ')}`);
  }
  if (record.experimentalRuns.length) {
    lines.push(`- Experimental scores, not used in rankings: ${record.experimentalRuns.map((run) => {
      const range = formatExperimentalRange(run);
      const details = [run.setting, range ? `95% range ${range}` : null, run.games !== null ? `${run.games} games` : null].filter(Boolean).join(', ');
      return `${run.benchmark} ${formatExperimentalScore(run)}${details ? ` (${details})` : ''}`;
    }).join(', ')}`);
  }
  if (record.poliBench) lines.push(`- PoliBench V1 profile (legacy): ${record.poliBench.url} (${record.poliBench.evidenceLabel})`);
  if (record.firstSeen || record.lastSeen) {
    lines.push(`- Observed: first ${record.firstSeen?.slice(0, 10) ?? 'n/a'}, last ${record.lastSeen?.slice(0, 10) ?? 'n/a'}`);
  }
  return lines.join('\n');
};
