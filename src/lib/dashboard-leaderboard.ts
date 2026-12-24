import {buildBenchmarkCohorts,benchmarkRecordHref,benchmarkRunSettings} from './benchmark-leaderboard';
import {resolveEpochLeaderboardRunNames} from './epoch-model-display-name';
import {DEFAULT_OFF,levelCounts,levelPicks,type LevelCount,type LevelsOff} from './levels';
import {levelTags,runResult,withLevels} from './max-reasoning';
import {modelDisplayFacets} from './model-name';
import {rankModelFamilies,type RankedModelFamily} from './model-family-ranking';
import {levelIsNamed} from './model-name-parts';
import type {AaModel,EpochBenchmark,EpochBenchmarkRun} from './supabase';

/**
 * Server-side data for the homepage Benchmarks leaderboard. Moved out of
 * Dashboard.astro unchanged: the first five ranked rows per metric, the total
 * ranked count, and the measured families behind each AA row.
 */

export type LeaderboardConfig = {key:string;label:string;source:'aa'|'epoch'};
/** A ranked row: an AA model record or a resolved Epoch/publisher run. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type LeaderboardRow = any;

// Combined benchmark configs - AA benchmarks first, then Epoch benchmarks
export const AA_LEADERBOARD_CONFIGS: LeaderboardConfig[] = [
  { key: "mmlu_pro", label: "MMLU Pro", source: "aa" },
  { key: "gpqa", label: "GPQA", source: "aa" },
  { key: "hle", label: "HLE", source: "aa" },
  { key: "aime", label: "AIME", source: "aa" },
  { key: "scicode", label: "SciCode", source: "aa" },
  { key: "math_500", label: "Math 500", source: "aa" },
  { key: "livecodebench", label: "LiveCodeBench", source: "aa" },
  { key: "aa_math_index", label: "AA Math Index", source: "aa" },
  { key: "aa_coding_index", label: "AA Coding Index", source: "aa" },
  { key: "aa_agentic_index", label: "AA Agentic Index", source: "aa" },
  {
    key: "aa_intelligence_index",
    label: "AA Intelligence Index",
    source: "aa",
  },
];

export type DashboardLeaderboard = {
  availableBenchmarkConfigs: LeaderboardConfig[];
  defaultBenchmarkKey: string;
  topByBenchmark: Record<string, LeaderboardRow[]>;
  topBenchmarkTotals: Record<string, number>;
  modelFamiliesByBenchmark: Record<string, RankedModelFamily<AaModel>[]>;
  /** The families of the AA panel the page opens on, with every level. Null when the page opens on another source. */
  openingFamilies: RankedModelFamily<AaModel>[]|null;
  /** Each Epoch cohort key mapped to its benchmark's `epoch_<slug>` attribution key. */
  cohortAttributionKeys: Record<string, string>;
};

export function buildDashboardLeaderboard(
  currentMeasuredModels: AaModel[],
  epochBenchmarksWithRuns: EpochBenchmark[],
  epochRuns: EpochBenchmarkRun[],
  benchmarkModelNameRecord: Record<string, string>,
): DashboardLeaderboard {
  const benchmarkConfigs: LeaderboardConfig[] = [
    ...AA_LEADERBOARD_CONFIGS,
    ...epochBenchmarksWithRuns.flatMap(benchmark=>buildBenchmarkCohorts(benchmark,epochRuns).map(cohort=>({
      key:cohort.key,label:cohort.label,source:"epoch" as const,
    }))),
  ];

  const topByBenchmark: Record<string, LeaderboardRow[]> = {};
  const modelFamiliesByBenchmark: Record<string, RankedModelFamily<AaModel>[]> = {};
  const topBenchmarkTotals: Record<string, number> = {};
  const cohortAttributionKeys: Record<string, string> = {};

  // AA benchmarks - from the current measured cohort, with the levels the page opens on
  benchmarkConfigs
    .filter((c) => c.source === "aa")
    .forEach(({ key }) => {
      const families = rankModelFamilies(currentMeasuredModels, key, {off:DEFAULT_OFF});
      const allList = families.map((family) => family.best);
      const list = allList.slice(0,5);
      modelFamiliesByBenchmark[key] = families;
      topBenchmarkTotals[key] = allList.length;
      topByBenchmark[key] = list;
    });

  epochBenchmarksWithRuns.forEach((benchmark) => {
    const slug = benchmark.slug;
    buildBenchmarkCohorts(benchmark,epochRuns).forEach(cohort=>{
      cohortAttributionKeys[cohort.key]=`epoch_${slug}`;
      const allRuns = resolveEpochLeaderboardRunNames(cohort.runs, benchmarkModelNameRecord)
        .map((r) => ({
          name: r.name,
          company_name: r.organization,
          score: r.score,
          score_metric: r.score_metric,
          source_key: r.source_key,
          score_unit: r.score_unit ?? 'native',
          model_version: r.model_version,
          run_id: r.id,
          benchmark_version: r.benchmark_version ?? null,
          conditions: r.conditions ?? null,
          isEpoch: true,
          metric_key:cohort.metricKey,
          higher_is_better:cohort.higherIsBetter,
        }));
      const shown = epochRunsAtLevels(allRuns,DEFAULT_OFF);
      const runs = shown.slice(0,5);
      topBenchmarkTotals[cohort.key] = shown.length;
      topByBenchmark[cohort.key] = runs;
    });
  });

  const availableBenchmarkConfigs = benchmarkConfigs.filter(
    ({key}) => (topByBenchmark[key]?.length ?? 0) > 0,
  );
  const defaultBenchmarkKey = availableBenchmarkConfigs.some(({key}) => key === "aa_intelligence_index")
    ? "aa_intelligence_index" : availableBenchmarkConfigs[0]?.key ?? "";
  const openingFamilies = benchmarkConfigs.some(({key,source}) => key === defaultBenchmarkKey && source === "aa")
    ? rankModelFamilies(currentMeasuredModels, defaultBenchmarkKey) : null;

  return {availableBenchmarkConfigs,defaultBenchmarkKey,topByBenchmark,topBenchmarkTotals,modelFamiliesByBenchmark,openingFamilies,cohortAttributionKeys};
}

/** Epoch and publisher runs with a visitor's levels, best first as they came. A run's level is the one shown beside its name. */
export const epochRunsAtLevels = <T extends {name:string;conditions?:Record<string,unknown>|null}>(runs:readonly T[],off:LevelsOff):T[] =>
  withLevels(runs,({name,conditions}) => runResult({modelName:name,conditions}),off);

type Families = RankedModelFamily<AaModel>[];
export const rowLevel = (model:Pick<AaModel,'name'>):string => modelDisplayFacets(model.name ?? '').reasoning;
const levelsOf = (families:Families):string[] => families.flatMap(({variants}) => variants.map(rowLevel));

/** The Levels menu: every level that any of the metrics has, with how many results the opening one has at it. */
export function leaderboardLevels({modelFamiliesByBenchmark,openingFamilies,defaultBenchmarkKey}:DashboardLeaderboard):LevelCount[] {
  const opening = openingFamilies ?? modelFamiliesByBenchmark[defaultBenchmarkKey] ?? [];
  const counts = new Map(levelCounts(levelsOf(opening)).map(({row,count}) => [row,count]));
  return levelCounts(levelsOf([...Object.values(modelFamiliesByBenchmark).flat(),...opening])).map((level) => ({...level,count:counts.get(level.row) ?? 0}));
}

export type LeveledRow = {model:AaModel;family:RankedModelFamily<AaModel>;tag:string};
/**
 * The opening panel for any choice of levels: every measured level best first, in the order `rankModelFamilies` gives,
 * the few of them that can be in the top `limit`, and the tags each family has, to count the families left.
 */
export function leveledRows(families:Families,metric:string,limit:number):{ordered:LeveledRow[];picks:LeveledRow[];tagSets:[tags:string[],families:number][]} {
  const score = (model:AaModel) => Number((model as unknown as Record<string,unknown>)[metric]);
  const rows = families.flatMap((family) => family.variants.map((model,place) => ({model,family,place})));
  const tags = levelTags(rows,({model,family}) => ({model:family.key,level:rowLevel(model)}));
  const ordered = rows.map((row) => ({...row,tag:tags.get(row)!})).sort((a,b) => score(b.model) - score(a.model)
    || a.family.family.localeCompare(b.family.family) || a.family.provider.localeCompare(b.family.provider) || a.family.source.localeCompare(b.family.source) || a.place - b.place);
  const sets = new Map<string,number>();
  for (const family of families) {
    const key = JSON.stringify([...new Set(ordered.filter((row) => row.family === family).map(({tag}) => tag))].sort());
    sets.set(key,(sets.get(key) ?? 0) + 1);
  }
  return {ordered,picks:levelPicks(ordered,({tag}) => tag,({family}) => family.key,limit),tagSets:[...sets].map(([key,count]) => [JSON.parse(key),count])};
}

export const formatEpochLeaderboardScore = (score: number, unit: string | undefined) => {
  if (unit === 'fraction') return `${(score * 100).toFixed(1)}%`;
  if (unit === 'percent') return `${score.toFixed(1)}%`;
  return score.toLocaleString('en-US', {maximumFractionDigits: 3});
};
export const epochRunHref = (model:LeaderboardRow,metric:string):string=>benchmarkRecordHref(model,model.metric_key??metric);
/** A run's settings, without the level when it already stands beside the name. */
export const epochRunSettings = (row:{name:string;conditions?:Record<string,unknown>|null}):string =>
  benchmarkRunSettings(levelIsNamed({modelName:row.name,conditions:row.conditions})
    ? {conditions:Object.fromEntries(Object.entries(row.conditions ?? {}).filter(([key]) => !/^reasoning ?effort$/i.test(key)))} : row);
