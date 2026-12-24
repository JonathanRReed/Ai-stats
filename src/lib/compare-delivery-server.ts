import {measurementRevision} from '../../scripts/release-json.mjs';
import {getModelCatalogData} from './model-catalog-data';
import type {ExplorerModel} from './compare-series';
import {compactCatalog,expandCatalog,measurementBucket} from './compare-delivery';
import {expandSelectionToFamilies} from './compare-family-lines';
import {defaultExplorerSelection} from './compare-catalog';
import {availableCompareCharts,availableAaMetrics,buildComparePresets,selectTokenPriceModels} from './compare-presets';
import {catalogLevel,hiddenMax} from './max-reasoning';
import {allLevels,chooseModels,measuredBy,packLevelPool} from './level-view';
import {automaticFrontier,AUTOMATIC_SELECTION_POLICY} from './automatic-selection';
import {leadingLines} from './leading-lines';
import {buildBrowseRanks} from './compare-browse-rank';
import {recordedSeconds,TASK_TIME,type TaskTimePart,type TimeSelection} from './compare-task-time';
/** The charts whose choices a release carries. Time per task travels in its own part (compare-task-time.ts). */
const CHARTS=['task-cost','cost-intelligence','speed-intelligence','total-cost'] as const;
const secondsOf=(model:ExplorerModel)=>recordedSeconds(model.aaTaskSeconds);
let cached:ReturnType<typeof load>|undefined;
async function load(){
 const data=await getModelCatalogData(),records=data.records;
 const revision=measurementRevision(records);
 const price=selectTokenPriceModels(records);
 /** What each chart opens on, from the records it may use. */
 const selections=(rowsFor:(measure:string)=>typeof records)=>{const chosen=chooseModels(CHARTS,rowsFor);return {...chosen,suggestedModelIds:{...chosen.suggestedModelIds,price}};};
 const withMax=selections(()=>records);
 // The Max records each chart and benchmark leaves out until "Max reasoning" is on.
 const hidden=new Map([...CHARTS,...Object.keys(withMax.aaBenchmarkSelections),TASK_TIME].map(measure=>[measure as string,hiddenMax(records,catalogLevel(measuredBy(measure)))]));
 const without=selections(measure=>records.filter(model=>!hidden.get(measure)?.has(model)));
 const maxRecords=records.filter(model=>[...hidden.values()].some(set=>set.has(model)));
 const withoutMax={...without,presets:buildComparePresets(records,measure=>records.filter(model=>!hidden.get(measure)?.has(model))),records:maxRecords.map(model=>model.id),
  hidden:Object.fromEntries([...hidden].map(([measure,set])=>[measure,maxRecords.flatMap((model,index)=>set.has(model)?[index]:[])]))};
 const catalog=compactCatalog(records);
 const rowOf=new Map(records.map((model,index)=>[model.id,index]));
 const timeSelection=(rows:typeof records):TimeSelection=>{const frontier=automaticFrontier(rows,secondsOf);
  return {suggested:frontier.modelIds.map(id=>rowOf.get(id)!),leading:leadingLines(rows,secondsOf).map(id=>rowOf.get(id)!),total:frontier.totalFrontierModels};};
 const taskTime:TaskTimePart={readAt:data.aaPagesReadAt,
  seconds:records.flatMap((model,index)=>{const seconds=secondsOf(model);return model.source==='aa'&&model.current===true&&seconds!==null?[[index,seconds] as [number,number]]:[];}),
  rank:buildBrowseRanks(records,[TASK_TIME]).ranks[TASK_TIME]??null,
  withMax:timeSelection(records),withoutMax:timeSelection(records.filter(model=>!hidden.get(TASK_TIME)?.has(model)))};
 // Seed the page with the same family lines the explorer selects on load, so nothing reflows after hydration.
 const opening=[...without.suggestedModelIds['task-cost'],...without.leadingModelIds['task-cost']],hiddenOnOpening=new Set([...hidden.get('task-cost')!].map(model=>model.id));
 const defaultModelIds=opening.length?expandSelectionToFamilies(expandCatalog(catalog).filter(model=>!hiddenOnOpening.has(model.id)),opening):defaultExplorerSelection(records);
 // What the same page opens on for a visitor who keeps Max reasoning on.
 const openingWithMax=[...withMax.suggestedModelIds['task-cost'],...withMax.leadingModelIds['task-cost']];
 const maxModelIds=openingWithMax.length?expandSelectionToFamilies(expandCatalog(catalog),openingWithMax):defaultModelIds;
 const chunks=new Map<string,typeof records>();
 for(const model of records){const bucket=measurementBucket(model.id);const rows=chunks.get(bucket)??[];rows.push(model);chunks.set(bucket,rows);}
 const delivery={automaticSelectionPolicy:AUTOMATIC_SELECTION_POLICY,frontierPolicy:'compatible-cohort-frontier.v1' as const,revision,catalog,presets:buildComparePresets(records),charts:availableCompareCharts(records),aaMetrics:availableAaMetrics(records),...withMax,withoutMax,taskTime};
 return {data,delivery,defaultModelIds,initialModels:records.filter(model=>defaultModelIds.includes(model.id)),
  maxModelIds,maxModels:records.filter(model=>maxModelIds.includes(model.id)),chunks,
  levelPool:packLevelPool(records,revision),levels:allLevels(records)};
}
export const getCompareDelivery=()=>cached??=load().catch(error=>{cached=undefined;throw error;});
