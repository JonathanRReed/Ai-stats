import {createMeasurementLoader,expandCatalog} from './compare-delivery';
import type {ReleaseCandidate} from './compare-release-client';
import {validateBenchmarkAsset} from './compare-benchmark-asset';
import {SCATTER_CHARTS} from './compare-series';
import {benchmarkStartingSelection,parseCompareState,usesSuggestedCompareSelection,type CompareChart} from './compare-state';
import {choosesByCost,lineOutside,modelsFrom,openingModels} from './compare-same-models';
import {withTaskTime} from './compare-task-time';
import {parseViewOptions} from './compare-view-options';
import {epochConditionKey,currentConditionKey} from './epoch-observations';
import {benchmarkOpening,levelView,readLevelPool,type LevelPool} from './level-view';
import type {LevelsOff} from './levels';
import {isOwnChoice} from './max-reasoning-setting';
import {fetchPageJson} from './page-fetch';

/**
 * Loads and checks every file CompareExplorer asks for when it draws this address at these levels, and throws when one
 * is missing. New data is only offered after that. Drawing it out of sight would do the same, but takes a slow phone
 * half a second in which it answers nothing.
 */
export async function loadView({manifest,levelsUrl,taskSourcesUrl,read}:ReleaseCandidate,search:string,off:LevelsOff):Promise<void>{
 const release=withTaskTime(manifest.delivery),models=expandCatalog(release.catalog),params=new URLSearchParams(search),auto=usesSuggestedCompareSelection(params);
 const pool=isOwnChoice(off)&&levelsUrl?readLevelPool(await fetchPageJson<LevelPool>(levelsUrl,undefined,{fetchImpl:read}),models,release.revision):null;
 const view=levelView(release,off,pool);
 if(!view)throw new Error('Levels unavailable');
 if(params.get('auto')==='1'){params.delete('m');params.delete('models');}
 const defaultChart=release.charts.some(chart=>chart.id==='task-cost')?'task-cost':'cost-intelligence',chart=params.get('chart') as CompareChart|null??defaultChart;
 const opening=!auto?undefined:chart==='benchmark'?benchmarkOpening(view.delivery,release,params.get('metric')??'aa_intelligence_index',params.get('history')==='1'):openingModels(chart,view,models);
 const state=parseCompareState(params,models,opening??manifest.defaultModelIds,defaultChart);
 let ids=state.modelIds;
 if(state.chart==='task-sources'&&taskSourcesUrl)await fetchPageJson(taskSourcesUrl,undefined,{fetchImpl:read});
 const slug=state.chart==='benchmark'&&state.metricId.startsWith('epoch_')?state.metricId.slice(6):null;
 if(slug&&manifest.benchmarks.some(benchmark=>benchmark.slug===slug)){
  const runs=validateBenchmarkAsset(await fetchPageJson('/api/compare-benchmarks/'+manifest.datasetRevision+'/'+encodeURIComponent(slug)+'.json',undefined,{fetchImpl:read}),slug);
  const saved=state.conditionKey&&currentConditionKey(state.conditionKey,runs[0]?.sourceKey);
  if(auto)ids=benchmarkStartingSelection(models,runs.filter(row=>!saved||epochConditionKey(row.conditions,row.sourceKey)===saved),state.scoreMetricKey,off).modelIds;
 }
 if(SCATTER_CHARTS.includes(state.chart)){
  const line=view.delivery?.suggestedModelIds?.[state.chart]??[];
  ids=[...ids,...auto?lineOutside(line,ids):line];
  if(parseViewOptions(params).asOf!==null){
   const hidden=view.hidden(modelsFrom(state.chart,choosesByCost(view.delivery))),here=view.hidden(state.chart);
   ids=[...ids,...models.filter(model=>model.source==='aa'&&model.current===true&&!hidden.has(model.id)&&!here.has(model.id)).map(model=>model.id)];
  }
 }
 const here=new Set(manifest.models.map(model=>model.id)),needed=new Set(ids);
 await createMeasurementLoader(release.revision,models,read).load(models.filter(model=>needed.has(model.id)&&!here.has(model.id)&&model.detailAvailable).map(model=>model.id));
}
