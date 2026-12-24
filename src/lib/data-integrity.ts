import {parseFiniteMetricValue} from './metric-values';
import type { AaModel, EpochBenchmarkRun, EpochModel } from './supabase';
import { normalizeAaEvidence } from './aa-evidence';
import {
  findComparableCoverageLeader,
  type ModelEvidence,
} from './model-intelligence';

export const AA_AVERAGE_LEADER_METRIC_KEYS = [
  'mmlu_pro',
  'gpqa',
  'hle',
  'aime',
  'scicode',
  'math_500',
  'livecodebench',
  'aa_math_index',
  'aa_coding_index',
  'aa_intelligence_index',
] as const;

export const AA_AVERAGE_LEADER_MINIMUM_COVERAGE = 2;

const toTime = (value: string | null | undefined): number => {
  if (!value) return 0;
  const time = Date.parse(value);
  return Number.isFinite(time) ? time : 0;
};

const toScore = (value: number | null | undefined): number => {
  const score = Number(value);
  return Number.isFinite(score) ? score : -Infinity;
};

const toPositiveMetric = (
  value: number | null | undefined,
): number | null => {
  const metric = Number(value);
  return Number.isFinite(metric) && metric > 0 ? metric : null;
};

const toNonnegativePrice=(value:unknown):number|null=>{
 const metric=parseFiniteMetricValue(value);return metric!==null&&metric>=0?metric:null;
};

/** Artificial Analysis sends $0 for models it has no price for, paid ones such as Grok 3 mini included. */
const listsZeroPrice = (model: AaModel): boolean => {
  const prices = [model.price_1m_input_tokens, model.price_1m_output_tokens, model.price_1m_blended_3_to_1].map(toNonnegativePrice);
  return prices.includes(0) && !prices.some((price) => price !== null && price > 0);
};

export const normalizeAaOperationalMetrics = (row: AaModel): AaModel => {
  const model: AaModel = listsZeroPrice(row)
    ? { ...row, price_1m_input_tokens: null, price_1m_output_tokens: null, price_1m_blended_3_to_1: null, price_listed_as_zero: true }
    : row;
  const inputPrice = toNonnegativePrice(model.price_1m_input_tokens);
  const outputPrice = toNonnegativePrice(model.price_1m_output_tokens);
  const nativeBlendedPrice = toNonnegativePrice(
    model.price_1m_blended_3_to_1,
  );
  const derivedBlendedPrice =
    inputPrice !== null && outputPrice !== null
      ? Math.round(((inputPrice * 3 + outputPrice) / 4) * 1_000_000_000) /
        1_000_000_000
      : null;

  return {
    ...normalizeAaEvidence(model),
    price_1m_input_tokens: inputPrice,
    price_1m_output_tokens: outputPrice,
    price_1m_blended_3_to_1:
      nativeBlendedPrice ?? derivedBlendedPrice,
    median_output_tokens_per_second: toPositiveMetric(
      model.median_output_tokens_per_second,
    ),
    median_time_to_first_token_seconds: toPositiveMetric(
      model.median_time_to_first_token_seconds,
    ),
    median_time_to_first_answer_token: toPositiveMetric(
      model.median_time_to_first_answer_token,
    ),
  };
};

const toPercentScore = (value: number | null | undefined): number | null => {
  if (value === null || value === undefined) return null;
  const score = Number(value);
  if (!Number.isFinite(score)) return null;
  return score <= 1 ? score * 100 : score;
};

const toAaAverageEvidence = (model: AaModel): ModelEvidence => ({
  id: model.id,
  label: model.name,
  metrics: Object.fromEntries(
    AA_AVERAGE_LEADER_METRIC_KEYS.map((key) => [
      key,
      toPercentScore(model[key]),
    ]),
  ),
});

export type AaComparableCoverageLeader = {
  model: AaModel;
  avgScore: number;
};

export const findAaComparableCoverageLeader = (
  models: AaModel[],
): AaComparableCoverageLeader | null => {
  const modelsById = new Map(models.map((model) => [model.id, model]));
  const leader = findComparableCoverageLeader(
    models.map(toAaAverageEvidence),
    [...AA_AVERAGE_LEADER_METRIC_KEYS],
    AA_AVERAGE_LEADER_MINIMUM_COVERAGE,
  );
  const model = leader ? modelsById.get(leader.model.id) : null;

  return model && leader ? { model, avgScore: leader.score } : null;
};

const compareAaFreshness = (a: AaModel, b: AaModel): number => {
  const lastSeenDiff = toTime(a.last_seen) - toTime(b.last_seen);
  if (lastSeenDiff !== 0) return lastSeenDiff;

  const firstSeenDiff = toTime(a.first_seen) - toTime(b.first_seen);
  if (firstSeenDiff !== 0) return firstSeenDiff;

  return toScore(a.aa_intelligence_index) - toScore(b.aa_intelligence_index);
};

export const sortAaModelsByIntelligence = (models: AaModel[]): AaModel[] =>
  [...models].sort((a, b) => {
    const scoreDiff =
      toScore(b.aa_intelligence_index) - toScore(a.aa_intelligence_index);
    if (scoreDiff !== 0) return scoreDiff;
    return toTime(b.last_seen) - toTime(a.last_seen);
  });

export const dedupeAaModelsBySlug = (models: AaModel[]): AaModel[] => {
  const byKey = new Map<string, AaModel>();
  const passthrough: AaModel[] = [];

  models.forEach((model) => {
    const slug = model.slug?.trim();
    if (!slug) {
      passthrough.push(model);
      return;
    }

    const existing = byKey.get(slug);
    if (!existing || compareAaFreshness(model, existing) > 0) {
      byKey.set(slug, model);
    }
  });

  return sortAaModelsByIntelligence([...byKey.values(), ...passthrough]);
};

const humanizeEpochVersion = (value: string): string => {
  const effort = value.match(/_(high|medium|low|none)$/i)?.[1];
  const base = value
    .replace(/^(chutes|openrouter)\//i, '')
    .replace(/_(high|medium|low|none)$/i, '')
    .replace(/-\d{4}-\d{2}-\d{2}$/i, '')
    .replace(/-\d{4}$/i, '')
    .replace(/-/g, ' ')
    .replace(/\bgpt\b/gi, 'GPT')
    .replace(/\bo\b/gi, 'o')
    .replace(/\br1\b/gi, 'R1')
    .replace(/\bv3\b/gi, 'V3')
    .replace(/\s+/g, ' ')
    .trim();

  if (!base) return value;
  return effort ? `${base} (${effort.toLowerCase()})` : base;
};

export const hydrateEpochModelsFromRuns = (
  models: EpochModel[],
  runs: EpochBenchmarkRun[],
): EpochModel[] => {
  const byVersion = new Map<string, EpochModel>();

  models.forEach((model) => {
    if (!model.model_version) return;
    byVersion.set(model.model_version, model);
  });

  runs.forEach((run) => {
    const version = run.model_version?.trim();
    if (!version || byVersion.has(version)) return;

    const displayName = humanizeEpochVersion(version);
    byVersion.set(version, {
      id: `run:${version}`,
      model_version: version,
      model_name: displayName.replace(/\s+\((high|medium|low|none)\)$/i, ''),
      display_name: displayName,
      organization: run.organization,
      country: run.country,
      model_accessibility: null,
      release_date: run.release_date,
      eci_score: null,
      training_compute_flop: null,
      training_compute_confidence: null,
      description: 'Backfilled from Epoch benchmark runs.',
    });
  });

  return [...byVersion.values()].sort((a, b) => {
    const eciDiff = toScore(b.eci_score) - toScore(a.eci_score);
    if (eciDiff !== 0) return eciDiff;
    return String(a.display_name || a.model_version).localeCompare(
      String(b.display_name || b.model_version),
    );
  });
};
