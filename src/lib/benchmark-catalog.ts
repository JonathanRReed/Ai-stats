import type { EpochBenchmark, EpochBenchmarkRun } from './supabase';

export type BenchmarkAttribution = {
  sourceName: string;
  sourceUrl: string;
  viaName?: string;
  viaUrl?: string;
  license?: string;
  licenseUrl?: string;
};

export const VALUABLE_FREE_BENCHMARK_SLUGS = [
  'gpqa_diamond',
  'frontiermath',
  'frontiermath_tier_4',
  'swe_bench_verified',
  'terminalbench_external',
  'aider_polyglot_external',
  'hle_external',
  'simplebench_external',
  'simpleqa_verified',
  'mmlu_external',
  'math_level_5',
  'otis_mock_aime_2024_2025',
  'arc_agi_2_external',
  'arc_agi_external',
  'live_bench_external',
  'webdev_arena_external',
  'cybench_external',
  'os_world_external',
  'gdpval_external',
  'video_mme_external',
  'metr_time_horizons_external',
  'apex_agents_external',
  'the_agent_company_external',
  'balrog_external',
  'deepresearchbench_external',
  'weirdml_external',
] as const;

export const VALUABLE_FREE_BENCHMARK_SET = new Set<string>(
  VALUABLE_FREE_BENCHMARK_SLUGS,
);

const FEATURED_MAX_MODEL_AGE_DAYS = 180;
const DAY_MS = 24 * 60 * 60 * 1000;

export function getFeaturedEpochBenchmarkSlugs(
  benchmarks: EpochBenchmark[],
  runs: EpochBenchmarkRun[],
  fetchedAt: string | null,
): string[] {
  const candidates = new Map(benchmarks.map((row) => [row.slug, row]));
  const cutoff = (Math.floor(Date.parse(fetchedAt ?? '') / DAY_MS) - FEATURED_MAX_MODEL_AGE_DAYS) * DAY_MS;
  const latestRelease = new Map<string, number>();
  for (const run of runs) {
    const release = Date.parse(run.release_date ?? '');
    if (run.score === null || !Number.isFinite(release)) continue;
    const slug = run.benchmark_slug ?? run.benchmark_id;
    latestRelease.set(slug, Math.max(release, latestRelease.get(slug) ?? 0));
  }
  return VALUABLE_FREE_BENCHMARK_SLUGS.filter((slug) => {
    const benchmark = candidates.get(slug);
    return benchmark && !benchmark.metadata?.superseded_by &&
      (!Number.isFinite(cutoff) || (latestRelease.get(slug) ?? Infinity) >= cutoff);
  });
}

export const getEpochBenchmarksWithRuns = (
  benchmarks: EpochBenchmark[],
  runs: EpochBenchmarkRun[],
  preferredSlugs?: readonly string[],
): EpochBenchmark[] => {
  const slugsWithRuns = new Set(
    runs
      .filter((run) => run.benchmark_slug && run.score !== null)
      .map((run) => String(run.benchmark_slug)),
  );

  return sortEpochBenchmarksByValue(
    benchmarks.filter((benchmark) => slugsWithRuns.has(benchmark.slug)),
    preferredSlugs,
  );
};

export const sortEpochBenchmarksByValue = (
  benchmarks: EpochBenchmark[],
  preferredSlugs: readonly string[] = VALUABLE_FREE_BENCHMARK_SLUGS,
): EpochBenchmark[] => {
  const rank = new Map<string, number>(
    preferredSlugs.map((slug, index) => [slug, index]),
  );

  return [...benchmarks].sort((a, b) => {
    const aRank = rank.get(a.slug) ?? Number.POSITIVE_INFINITY;
    const bRank = rank.get(b.slug) ?? Number.POSITIVE_INFINITY;
    if (aRank !== bRank) return aRank - bRank;
    return a.name.localeCompare(b.name);
  });
};

export const EPOCH_BENCHMARK_LABELS: Record<string, string> = {
  adversarial_nli_external: 'Adversarial NLI',
  aider_polyglot_external: 'Aider Polyglot',
  apex_agents_external: 'APEX-Agents',
  arc_agi_2_external: 'ARC-AGI-2',
  arc_agi_external: 'ARC-AGI',
  arc_ai2_external: 'ARC-AI2',
  balrog_external: 'BALROG',
  bbh_external: 'Big-Bench Hard',
  bool_q_external: 'BoolQ',
  cad_eval_external: 'CAD Eval',
  chess_puzzles: 'Chess Puzzles',
  common_sense_qa_2_external: 'CommonsenseQA 2',
  cybench_external: 'CyBench',
  deepresearchbench_external: 'DeepResearchBench',
  fictionlivebench_external: 'FictionLiveBench',
  frontiermath: 'FrontierMath',
  frontiermath_tier_4: 'FrontierMath Tier 4',
  gdpval_external: 'GDPval',
  geobench_external: 'GeoBench',
  gpqa_diamond: 'GPQA Diamond',
  gsm8k_external: 'GSM8K',
  gso_external: 'GSO',
  hella_swag_external: 'HellaSwag',
  hle_external: 'HLE',
  lambada_external: 'LAMBADA',
  lech_mazur_writing_external: 'Lech Mazur Writing',
  live_bench_external: 'LiveBench',
  math_level_5: 'MATH Level 5',
  metr_time_horizons_external: 'METR Time Horizons',
  mmlu_external: 'MMLU',
  open_book_qa_external: 'OpenBookQA',
  os_world_external: 'OSWorld',
  otis_mock_aime_2024_2025: 'OTIS Mock AIME 2024-2025',
  piqa_external: 'PIQA',
  posttrainbench_external: 'PostTrainBench',
  science_qa_external: 'ScienceQA',
  simplebench_external: 'SimpleBench',
  simpleqa_verified: 'SimpleQA Verified',
  superglue_external: 'SuperGLUE',
  swe_bench_bash: 'SWE-bench Bash',
  swe_bench_verified: 'SWE-bench Verified',
  terminalbench_external: 'TerminalBench',
  the_agent_company_external: 'The Agent Company',
  trivia_qa_external: 'TriviaQA',
  video_mme_external: 'Video-MME',
  vpct_external: 'VPCT',
  webdev_arena_external: 'WebDev Arena',
  weirdml_external: 'WeirdML',
  wino_grande_external: 'WinoGrande',
};

export const getEpochBenchmarkLabel = (benchmark: EpochBenchmark): string =>
  EPOCH_BENCHMARK_LABELS[benchmark.slug] ?? benchmark.name;

export const AA_BENCHMARK_ATTRIBUTION: BenchmarkAttribution = {
  sourceName: 'Artificial Analysis',
  sourceUrl: 'https://artificialanalysis.ai/',
};

export const EPOCH_BENCHMARK_ATTRIBUTION: BenchmarkAttribution = {
  sourceName: 'Epoch AI Benchmarking Hub',
  sourceUrl: 'https://epoch.ai/benchmarks',
  license: 'CC BY, with Apache 2.0 for Aider Polyglot and Terminal-Bench subsets',
};

const EPOCH_SOURCE_FALLBACKS: Record<string, BenchmarkAttribution> = {
  aider_polyglot_external: {
    sourceName: 'Aider LLM Leaderboards',
    sourceUrl: 'https://aider.chat/docs/leaderboards/#polyglot-leaderboard',
    viaName: 'Epoch AI Benchmarking Hub',
    viaUrl: 'https://epoch.ai/benchmarks',
    license: 'Apache 2.0 subset via Epoch export',
    licenseUrl: 'https://www.apache.org/licenses/LICENSE-2.0',
  },
  arc_agi_2_external: {
    sourceName: 'ARC Prize, ARC-AGI-2',
    sourceUrl: 'https://arcprize.org/leaderboard',
    viaName: 'Epoch AI Benchmarking Hub',
    viaUrl: 'https://epoch.ai/benchmarks',
  },
  arc_agi_external: {
    sourceName: 'ARC Prize, ARC-AGI',
    sourceUrl: 'https://arcprize.org/leaderboard',
    viaName: 'Epoch AI Benchmarking Hub',
    viaUrl: 'https://epoch.ai/benchmarks',
  },
  frontiermath: {
    sourceName: 'Epoch AI FrontierMath',
    sourceUrl: 'https://epoch.ai/benchmarks/frontiermath',
    viaName: 'Epoch AI Benchmarking Hub',
    viaUrl: 'https://epoch.ai/benchmarks',
  },
  frontiermath_tier_4: {
    sourceName: 'Epoch AI FrontierMath',
    sourceUrl: 'https://epoch.ai/benchmarks/frontiermath',
    viaName: 'Epoch AI Benchmarking Hub',
    viaUrl: 'https://epoch.ai/benchmarks',
  },
  hle_external: {
    sourceName: "Humanity's Last Exam",
    sourceUrl: 'https://labs.scale.com/leaderboard/humanitys_last_exam',
    viaName: 'Epoch AI Benchmarking Hub',
    viaUrl: 'https://epoch.ai/benchmarks',
  },
  simplebench_external: {
    sourceName: 'SimpleBench Leaderboard',
    sourceUrl: 'https://simple-bench.com/',
    viaName: 'Epoch AI Benchmarking Hub',
    viaUrl: 'https://epoch.ai/benchmarks',
  },
  swe_bench_verified: {
    sourceName: 'SWE-bench Verified',
    sourceUrl: 'https://www.swebench.com/verified.html',
    viaName: 'Epoch AI Benchmarking Hub',
    viaUrl: 'https://epoch.ai/benchmarks',
  },
  terminalbench_external: {
    sourceName: 'Terminal-Bench Leaderboard',
    sourceUrl: 'https://www.tbench.ai/leaderboard/terminal-bench/2.0',
    viaName: 'Epoch AI Benchmarking Hub',
    viaUrl: 'https://epoch.ai/benchmarks',
    license: 'Apache 2.0 subset via Epoch export',
    licenseUrl: 'https://www.apache.org/licenses/LICENSE-2.0',
  },
  webdev_arena_external: {
    sourceName: 'WebDev Arena Leaderboard',
    sourceUrl: 'https://web.lmarena.ai/leaderboard',
    viaName: 'Epoch AI Benchmarking Hub',
    viaUrl: 'https://epoch.ai/benchmarks',
  },
};

const cleanSourceName = (value: string | null | undefined): string | null => {
  if (!value) return null;
  const text = value.trim();
  if (!text || /^https?:\/\//u.test(text)) return null;
  return text;
};

const cleanSourceUrl = (value: string | null | undefined): string | null => {
  if (!value) return null;
  const text = value.trim();
  return /^https?:\/\//u.test(text) ? text : null;
};

type RetiredEpochSource = {
  sourceName?: string;
  sourceUrl: string | null;
};

const RETIRED_EPOCH_SOURCE_LINKS = new Map<string, RetiredEpochSource>([
  // The creator's leaderboard domain no longer resolves; Epoch still publishes these VPCT runs.
  ['https://cbrower.dev/vpct', { sourceName: 'Epoch AI VPCT benchmark', sourceUrl: 'https://epoch.ai/benchmarks/vpct' }],
  // Inflection removed the blog post (HTTP 404); keep the citation name without a dead link.
  ['https://inflection.ai/blog/inflection-1', { sourceUrl: null }],
]);

const normalizedEpochSourceKey = (value: string | null): string | null => {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    url.hash = '';
    url.pathname = url.pathname.replace(/\/+$/, '');
    return url.toString();
  } catch {
    return null;
  }
};

export const resolveEpochRunSource = (
  rawSourceName: string | null | undefined,
  rawSourceLink: string | null | undefined,
): { sourceName: string | null; sourceUrl: string | null } => {
  const sourceName = cleanSourceName(rawSourceName);
  const sourceUrl = cleanSourceUrl(rawSourceLink) ?? cleanSourceUrl(rawSourceName);
  const key = normalizedEpochSourceKey(sourceUrl);
  const retired = key ? RETIRED_EPOCH_SOURCE_LINKS.get(key) : undefined;
  if (!retired) return { sourceName, sourceUrl };
  return {
    sourceName: retired.sourceName ?? sourceName,
    sourceUrl: retired.sourceUrl,
  };
};

export const getEpochBenchmarkAttribution = (
  benchmark: EpochBenchmark,
  runs: EpochBenchmarkRun[],
): BenchmarkAttribution => {
  if(benchmark.metadata?.source_key&&benchmark.metadata.source_url){
    const sourceKey = benchmark.metadata.source_key;
    const licenseUrl = ['livebench', 'livebench-v2', 'lmarena-text', 'lmarena-vision'].includes(sourceKey)
      ? 'https://creativecommons.org/licenses/by/4.0/'
      : undefined;
    return {sourceName:benchmark.source??benchmark.name,sourceUrl:benchmark.metadata.source_url,...(licenseUrl ? {licenseUrl} : {})};
  }
  const fallback = EPOCH_SOURCE_FALLBACKS[benchmark.slug];
  const sourceCounts = new Map<
    string,
    { sourceName: string | null; sourceUrl: string | null; count: number }
  >();

  runs
    .filter((run) => run.benchmark_slug === benchmark.slug)
    .forEach((run) => {
      const { sourceName, sourceUrl } = resolveEpochRunSource(
        run.source_name,
        run.source_link,
      );
      if (!sourceUrl && !sourceName) return;
      const key = `${sourceName ?? ''}|${sourceUrl ?? ''}`;
      const current = sourceCounts.get(key) ?? {
        sourceName,
        sourceUrl,
        count: 0,
      };
      current.count += 1;
      sourceCounts.set(key, current);
    });

  const rowSource = [...sourceCounts.values()]
    .filter((source) => source.sourceUrl || source.sourceName)
    .sort((a, b) => {
      if (Boolean(b.sourceUrl) !== Boolean(a.sourceUrl)) {
        return Number(Boolean(b.sourceUrl)) - Number(Boolean(a.sourceUrl));
      }
      return b.count - a.count;
    })[0];

  const label = getEpochBenchmarkLabel(benchmark);
  const sourceName =
    fallback?.sourceName ?? rowSource?.sourceName ?? `${label} source`;
  const sourceUrl =
    fallback?.sourceUrl ?? rowSource?.sourceUrl ?? EPOCH_BENCHMARK_ATTRIBUTION.sourceUrl;

  return {
    sourceName,
    sourceUrl,
    viaName: fallback?.viaName ?? EPOCH_BENCHMARK_ATTRIBUTION.sourceName,
    viaUrl: fallback?.viaUrl ?? EPOCH_BENCHMARK_ATTRIBUTION.sourceUrl,
    license: fallback?.license ?? EPOCH_BENCHMARK_ATTRIBUTION.license,
    ...(fallback?.licenseUrl ? { licenseUrl: fallback.licenseUrl } : {}),
  };
};

export const ORIGINAL_PUBLISHER_REPLACEMENTS:Record<string,string>={
 terminalbench_external:'terminal-bench',live_bench_external:'livebench',posttrainbench_external:'posttrainbench',
 weirdml_v3_external:'weirdml',osworld_2_external:'osworld',proofbench_external:'proofbench',
 blueprint_bench_2_external:'blueprint-bench',apex_agents_external:'apex-agents',gdp_pdf_external:'gdp-pdf',deepswe_external:'deepswe'
};
/** Keep the default Stats menu current; source archives remain available in Compare. */
export function preferPublisherBenchmarks(benchmarks:EpochBenchmark[]):EpochBenchmark[]{
 const publishers=new Set(benchmarks.map(row=>row.metadata?.source_key).filter(Boolean));
 const names=new Set(benchmarks.map(row=>row.metadata?.benchmark).filter(Boolean));
 return benchmarks.filter(row=>!publishers.has(ORIGINAL_PUBLISHER_REPLACEMENTS[row.slug])&&
  !(row.metadata?.superseded_by&&names.has(row.metadata.superseded_by)));
}

export const getCompareBenchmarkLabel=(benchmark:EpochBenchmark):string=>getEpochBenchmarkLabel(benchmark)+(Object.hasOwn(ORIGINAL_PUBLISHER_REPLACEMENTS,benchmark.slug)||benchmark.metadata?.superseded_by?' (Epoch archive)':'');
