import {createHash} from 'node:crypto';
import {buildExplorerCatalog,modelDisplayFacets} from './compare-catalog';
import {getCompareDelivery} from './compare-delivery-server';
import {getCompareReleaseManifest} from './compare-release-server';
import {assertInitialEpochLeaderboardBudget,buildInitialEpochLeaderboardData} from './epoch-leaderboard-initial';
import {buildEpochLeaderboardSource} from './epoch-leaderboard-server';
import {AA_BENCHMARK_ATTRIBUTION,getEpochBenchmarkAttribution} from './benchmark-catalog';
import {getModelCatalogData} from './model-catalog-data';
import {isCurrentMeasuredModel} from './model-spotlight';
import {getOpenRouterUsageSnapshot} from './openrouter-usage-server';
import {packUsageSnapshot,usageModels,usageNames,splitUsageHistory} from './openrouter-usage';
import {OPENROUTER_IDS} from './usage-identities';
import {buildOverviewInitial,overviewModel} from './overview-series';
import {enrichModelsWithPublicCatalogData,getPublicCatalogModels,type AaModel} from './supabase';
import {displayName} from './model-name-parts';
import {hiddenMax,recordLevel} from './max-reasoning';
import {memoizeBuildRead} from './build-read';
import {recordedTaskCost} from './standing-level';
import {AA_LEADERBOARD_CONFIGS} from './dashboard-leaderboard';
import {expandCatalog,hiddenMaxIds,leaveOutMax,pickCatalogRows,type CompareDelivery} from './compare-delivery';
import type {CompareReleaseManifest} from './compare-release';
import {parseCompareState} from './compare-state';
import {withTaskTime} from './compare-task-time';
import {getTaskSources} from './task-sources-data';
import type {TaskData} from './task-view';
import {compareCatalogScope,groupCompareFamilies} from './compare-families';
import {browseRankingFor} from './compare-browse-rank';
import {COMPARE_FAMILY_PAGE_SIZE} from './compare-family-pages';

function pageDataAsset(name:string,value:unknown){
 const body=JSON.stringify(value);
 const asset=name+'-'+createHash('sha256').update(body).digest('hex').slice(0,24);
 return {asset,body,url:'/api/page-data/'+asset+'.json'};
}

const TASK_METRICS=['aa_coding_index','livecodebench','aa_intelligence_index','gpqa','hle','median_output_tokens_per_second','price_1m_blended_3_to_1'] as const;
/** The models "Compare by task" ranks. */
function taskModels(models:AaModel[]){
 const hidden=hiddenMax(models,recordLevel(()=>true));
 return models.map(model=>({
  id:model.id,...(hidden.has(model)?{hiddenMax:true as const}:{}),label:displayName(model.name??model.id),
  provider:model.company_name??model.creator_name??'Unknown provider',inputPrice:model.price_1m_input_tokens,outputPrice:model.price_1m_output_tokens,
  metrics:Object.fromEntries(TASK_METRICS.map(key=>[key,model[key]])),
 }));
}
export type TaskModel=ReturnType<typeof taskModels>[number];

/** Only the cost that settles a tied score, in the shape a database row has. */
const leanCost=(cost:number|null)=>cost===null?{}:{source_metadata:{index_cost:{cost_per_task:{total_cost:cost}}}};

export const getDashboardPageData=memoizeBuildRead(async()=>{
 const [catalog,publicCatalogs]=await Promise.all([getModelCatalogData(),getPublicCatalogModels()]);
 const models=enrichModelsWithPublicCatalogData(catalog.currentAaModels,publicCatalogs,catalog.bindings);
 const currentMeasuredModels=models.filter(model=>isCurrentMeasuredModel(model));
 const epoch=buildEpochLeaderboardSource(catalog);
 const benchmarkAttributions=Object.fromEntries(AA_LEADERBOARD_CONFIGS.map(({key})=>[key,AA_BENCHMARK_ATTRIBUTION]));
 for(const benchmark of epoch.benchmarks){
  benchmarkAttributions['epoch_'+benchmark.slug]=getEpochBenchmarkAttribution(benchmark,epoch.runs);
 }
 const topRows=buildInitialEpochLeaderboardData(epoch.benchmarks,epoch.runs,epoch.labels,epoch.modelNames);
 assertInitialEpochLeaderboardBudget(topRows);
 const leaderboardAsset=pageDataAsset('leaderboard',{
  preferredSlugs:epoch.featuredSlugs,
  epoch:topRows,
  revision:epoch.revision,
  fetchedAt:catalog.epoch.fetchedAt??null,
  attributions:benchmarkAttributions,
  models:currentMeasuredModels.map(model=>({
   id:model.id,name:model.name,company_name:model.company_name,creator_name:model.creator_name,
   source:'aa',current_source_member:model.current_source_member,
   ...Object.fromEntries(AA_LEADERBOARD_CONFIGS.map(({key})=>[key,model[key as keyof typeof model]])),
   reasoning:model.name?modelDisplayFacets(model.name).reasoning:'unknown',
   ...leanCost(recordedTaskCost(model)),
  })),
 });

 const tasks=taskModels(currentMeasuredModels),taskModelsAsset=pageDataAsset('tasks',tasks);
 const overviewModels=buildExplorerCatalog(currentMeasuredModels,[]).map(overviewModel);
 const overviewInitial=buildOverviewInitial(overviewModels);
 const sent=new Set(overviewInitial.models.map(model=>model.id));
 const overviewAsset=pageDataAsset('overview',overviewModels.flatMap((model,index)=>sent.has(model.id)?[]:[[index,model]]));
 return {catalog,publicCatalogs,models,currentMeasuredModels,epoch,benchmarkAttributions,leaderboardAsset,overviewInitial,overviewAsset,tasks,taskModelsAsset};
});

/** `props` draws the usage chart. `asset` is the same as a file, for the script that brings the drawing to life. */
export const getUsagePageData=memoizeBuildRead(async()=>{
 const [data,catalogs]=await Promise.all([getOpenRouterUsageSnapshot(),getPublicCatalogModels()]);
 if(!data?.snapshot)return {props:{packed:null},asset:null,history:null};
 const models=usageModels(data.snapshot);
 const {recent,history}=splitUsageHistory(data.snapshot);
 const older=history.length?pageDataAsset('usage',history):null;
 const props={packed:packUsageSnapshot(recent),models,names:usageNames(models,catalogs.openRouterModels,OPENROUTER_IDS),historyUrl:older?.url,receipt:data.receipt};
 return {props,asset:pageDataAsset('usage-recent',props),history:older};
});

/** What Explore's HTML needs to draw one opening view: `opening` holds the selections, `manifest` the models it starts on. */
function compareOpening(manifest:CompareReleaseManifest,opening:CompareDelivery,models:ReturnType<typeof expandCatalog>,maxOut:boolean){
 const {delivery}=manifest,{catalog}=delivery;
 const defaultChart=delivery.charts.some(chart=>chart.id==='task-cost')?'task-cost':'cost-intelligence';
 const state=parseCompareState(new URLSearchParams(),models,manifest.defaultModelIds,defaultChart);
 const selected=new Set(state.modelIds);
 const searchable=compareCatalogScope(models,state.chart,state.metricId,state.modelIds).filter(model=>model.current!==false||selected.has(model.id));
 const ranking=browseRankingFor({models,ranks:catalog.browseRanks,chart:state.chart,metricId:state.metricId});
 const groups=groupCompareFamilies(searchable,state.modelIds,'',opening.suggestedModelIds?.[state.chart],{browseOrder:ranking.keys});
 const browse=groups.filter(group=>!group.selectedIds.length&&!group.suggested);
 const shown=[...groups.filter(group=>group.selectedIds.length||group.suggested),...browse.slice(0,COMPARE_FAMILY_PAGE_SIZE)];
 const shownModels=new Set(shown.flatMap(group=>group.records.map(model=>model.id)));
 const shownFamilies=new Set(shown.map(group=>group.key));

 // Keep the rail's first page, pagination and ranking label identical to the full catalog.
 const picker={
  browseCount:browse.length,
  browseOrder:ranking.keys?.filter(key=>shownFamilies.has(key))??null,
  browseBasis:ranking.basis,
  unverifiedMembership:models.some(model=>model.source==='aa'&&model.current===null),
  leftOut:maxOut?[...hiddenMaxIds(delivery,state.chart)].filter(id=>shownModels.has(id)):[],
 };
 const initial={
  ...manifest,
  benchmarks:[],
  delivery:{
   revision:delivery.revision,charts:withTaskTime(delivery).charts,aaMetrics:[],
   suggestedModelIds:{[state.chart]:opening.suggestedModelIds?.[state.chart]},
   leadingModelIds:{[state.chart]:opening.leadingModelIds?.[state.chart]},
   suggestionFrontierCounts:{[state.chart]:opening.suggestionFrontierCounts?.[state.chart]},
   presets:delivery.presets.map(preset=>({...preset,modelIds:[]})),
   catalog:pickCatalogRows(catalog,id=>selected.has(id)||shownModels.has(id)),
  },
 };
 return {initial,picker};
}

export const getComparePageData=memoizeBuildRead(async()=>{
 const [manifest,tasks,{maxModelIds,maxModels,levelPool,levels}]=await Promise.all([getCompareReleaseManifest(),getTaskSources(),getCompareDelivery()]);
 const {delivery,benchmarks}=manifest,models=expandCatalog(delivery.catalog);
 const {initial,picker}=compareOpening(manifest,leaveOutMax(delivery),models,true);
 // The same view with Max reasoning on, for the drawing a visitor who keeps it on sees first.
 const withMax=compareOpening({...manifest,defaultModelIds:maxModelIds,models:maxModels},delivery,models,false);
 const catalogAsset=pageDataAsset('compare',{delivery,benchmarks,levels});
 // Per task by source opens on the same models as Cost per task, by the names the reviewed list gives them.
 const byId=new Map(models.map(model=>[model.id,model]));
 const leading=new Set([...delivery.suggestedModelIds?.['task-cost']??[],...delivery.leadingModelIds?.['task-cost']??[]].map(id=>byId.get(id)?.family));
 const providers=new Map(models.filter(model=>model.source==='aa').map(model=>[model.family,model.provider??null]));
 const taskData:TaskData={sources:tasks.sources,entries:tasks.entries.map(entry=>({...entry,provider:providers.get(entry.name)??null,lead:leading.has(entry.name)}))};
 return {initial,picker,withMax,catalogAsset,
  // The numbers any other choice of levels is worked out from, and the menu's rows for the chart the page opens on.
  levelAsset:pageDataAsset('levels',levelPool),levels:{'task-cost':levels['task-cost']??[]},
  taskAsset:pageDataAsset('task-sources',taskData)};
});
