import {measurementRevision} from '../../scripts/release-json.mjs';
import {getModelCatalogData} from './model-catalog-data';
import type {ExplorerModel} from './compare-series';
import {compactCatalog,expandCatalog,measurementBucket} from './compare-delivery';
import {expandSelectionToFamilies} from './compare-family-lines';
import {defaultExplorerSelection} from './compare-catalog';
import {availableCompareCharts,availableAaMetrics,buildAaBenchmarkSelections,buildComparePresets,selectTokenPriceModels} from './compare-presets';
import {catalogLevel,hiddenMax} from './max-reasoning';
import {benchmarkValue} from './compare-presets';
import {automaticFrontier,AUTOMATIC_SELECTION_POLICY} from './automatic-selection';
import {leadingLines} from './leading-lines';
import {buildBrowseRanks} from './compare-browse-rank';
import {recordedSeconds,TASK_TIME,type TaskTimePart,type TimeSelection} from './compare-task-time';
const CHART_VALUES={
 'task-cost':(model:ExplorerModel)=>model.aaTaskCost,'cost-intelligence':(model:ExplorerModel)=>model.priceBlended,
 'speed-intelligence':(model:ExplorerModel)=>model.outputSpeed,'total-cost':(model:ExplorerModel)=>model.aaEvaluationCost,
};
type ScatterChart=keyof typeof CHART_VALUES;
const secondsOf=(model:ExplorerModel)=>recordedSeconds(model.aaTaskSeconds);
let cached:ReturnType<typeof load>|undefined;
async function load(){
 const data=await getModelCatalogData(),records=data.records;
 const revision=measurementRevision(records);
 const charts=Object.keys(CHART_VALUES) as ScatterChart[],price=selectTokenPriceModels(records);
 const byChart=<T>(value:(chart:ScatterChart)=>T)=>Object.fromEntries(charts.map(chart=>[chart,value(chart)])) as Record<ScatterChart,T>;
 /** What each chart opens on, from the records it may use. */
 const selections=(rowsFor:(measure:string)=>typeof records)=>{
  const frontiers=byChart(chart=>automaticFrontier(rowsFor(chart),CHART_VALUES[chart],chart==='speed-intelligence'?'max':'min'));
  return {
   suggestedModelIds:{...byChart(chart=>frontiers[chart].modelIds),price},
   leadingModelIds:byChart(chart=>leadingLines(rowsFor(chart),CHART_VALUES[chart])),
   suggestionFrontierCounts:byChart(chart=>({total:frontiers[chart].totalFrontierModels,truncated:frontiers[chart].truncated})),
   aaBenchmarkSelections:buildAaBenchmarkSelections(rowsFor),
  };
 };
 const withMax=selections(()=>records);
 // The Max records each chart and benchmark leaves out until "Max reasoning" is on.
 const hidden=new Map([...charts.map(chart=>[chart,(model:typeof records[number])=>typeof model.intelligence==='number'&&typeof CHART_VALUES[chart](model)==='number'] as const),
  ...Object.keys(withMax.aaBenchmarkSelections).map(metric=>[metric,(model:typeof records[number])=>typeof benchmarkValue(model,metric)==='number'] as const),
  [TASK_TIME,(model:typeof records[number])=>typeof model.intelligence==='number'&&secondsOf(model)!==null] as const]
  .map(([measure,measured])=>[measure as string,hiddenMax(records,catalogLevel(measured))]));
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
  maxModelIds,maxModels:records.filter(model=>maxModelIds.includes(model.id)),chunks};
}
export const getCompareDelivery=()=>cached??=load().catch(error=>{cached=undefined;throw error;});
