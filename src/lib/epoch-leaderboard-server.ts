import {getModelCatalogData} from './model-catalog-data';
import {getEpochBenchmarkLabel,getEpochBenchmarksWithRuns,getFeaturedEpochBenchmarkSlugs,preferPublisherBenchmarks} from './benchmark-catalog';
import {withEpochRankingRevision} from './epoch-ranking-revision';
import {EXPERIMENTAL_SOURCES} from './publisher-evidence';

export function buildEpochLeaderboardSource(catalog:Pick<Awaited<ReturnType<typeof getModelCatalogData>>,'benchmarks'|'publishers'>){
 const {epochBenchmarks,epochRuns,epochModels,fetchedAt}=catalog.benchmarks;
 const benchmarks=epochBenchmarks.filter(benchmark=>!EXPERIMENTAL_SOURCES.has(benchmark.metadata?.source_key??''));
 const runs=epochRuns.filter(run=>!EXPERIMENTAL_SOURCES.has(run.source_key??''));
 const listed=new Set(runs.map(run=>run.model_version));
 const featuredSlugs=getFeaturedEpochBenchmarkSlugs(benchmarks,runs,fetchedAt);
 return withEpochRankingRevision({
  featuredSlugs,
  benchmarks:preferPublisherBenchmarks(getEpochBenchmarksWithRuns(benchmarks,runs,featuredSlugs)),
  runs,
  labels:Object.fromEntries(benchmarks.map(benchmark=>[benchmark.slug,getEpochBenchmarkLabel(benchmark)])),
  modelNames:Object.fromEntries([
   ...epochModels.flatMap(model=>{const name=model.display_name?.trim()||model.model_name?.trim();return name?[[model.model_version,name] as const]:[];}),
   ...catalog.publishers.models.filter(model=>listed.has(model.sourceModelId)).map(model=>[model.sourceModelId,model.family] as const),
  ]),
 });
}

/**
 * One leaderboard source for the rendered top rows and the on-demand full ranking. Its revision
 * fingerprints the ranking content itself (not the compare manifest), so SSR and
 * /api/epoch-ranking/<revision>.json always agree and any ranked change gets a new URL.
 */
export async function getEpochLeaderboardSource(){
 return buildEpochLeaderboardSource(await getModelCatalogData());
}
