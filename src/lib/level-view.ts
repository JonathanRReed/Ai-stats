/**
 * What Explore opens on at any choice of reasoning levels. The page carries two answers, the default and "Max
 * reasoning", worked out by the build. Every other choice is worked out here, in the browser, by the same rules, from
 * one file with the numbers of every Artificial Analysis record (`packLevelPool`).
 */
import {automaticFrontier} from './automatic-selection';
import {hiddenMaxIds,leaveOutMax,type CompareDelivery} from './compare-delivery';
import {benchmarkValue,buildAaBenchmarkSelections,buildComparePresets} from './compare-presets';
import {AA_METRIC_LABELS,type CompareChart} from './compare-state';
import {SCATTER_CHARTS,type ExplorerModel} from './compare-series';
import {recordedSeconds} from './compare-task-time';
import {leadingLines} from './leading-lines';
import {levelCounts,type LevelCount,type LevelsOff} from './levels';
import {catalogLevel,levelsHidden} from './max-reasoning';
import {isOwnChoice} from './max-reasoning-setting';

/** The horizontal measure of each chart against the Intelligence Index. */
const CHART_VALUES:Partial<Record<CompareChart,(model:ExplorerModel)=>number|null|undefined>>={
 'task-cost':model=>model.aaTaskCost,'task-time':model=>recordedSeconds(model.aaTaskSeconds),'cost-intelligence':model=>model.priceBlended,
 'speed-intelligence':model=>model.outputSpeed,'total-cost':model=>model.aaEvaluationCost,
};
/** A chart, or an Artificial Analysis benchmark on the Benchmarks chart. */
export type Measure=string;
/** Whether a record has the numbers this chart or benchmark draws. */
export const measuredBy=(measure:Measure)=>{
 const value=CHART_VALUES[measure as CompareChart];
 return (model:ExplorerModel)=>value?typeof model.intelligence==='number'&&typeof value(model)==='number':typeof benchmarkValue(model,measure)==='number';
};

/** The best models of each chart and benchmark, from the records each may use. */
export function chooseModels<Chart extends CompareChart>(charts:readonly Chart[],rowsFor:(measure:Measure)=>ExplorerModel[]){
 const byChart=<T>(value:(chart:Chart)=>T)=>Object.fromEntries(charts.map(chart=>[chart,value(chart)])) as Record<Chart,T>;
 const frontiers=byChart(chart=>automaticFrontier(rowsFor(chart),CHART_VALUES[chart]!,chart==='speed-intelligence'?'max':'min'));
 return {
  suggestedModelIds:byChart(chart=>frontiers[chart].modelIds),
  leadingModelIds:byChart(chart=>leadingLines(rowsFor(chart),CHART_VALUES[chart]!)),
  suggestionFrontierCounts:byChart(chart=>({total:frontiers[chart].totalFrontierModels,truncated:frontiers[chart].truncated})),
  aaBenchmarkSelections:buildAaBenchmarkSelections(rowsFor),
 };
}

const FIELDS=['indexVersion','performancePrompt','releaseDate','intelligence','coding','priceInput','priceOutput','priceBlended','aaTaskCost','aaEvaluationCost','aaTaskSeconds','outputSpeed'] as const;
type PooledNumbers=Pick<ExplorerModel,typeof FIELDS[number]|'metrics'>;
/** Each record's place in the catalog, and its numbers. */
export type LevelPool={revision:string;rows:Array<[row:number,numbers:PooledNumbers]>};
const filled=(entries:Array<[string,unknown]>)=>Object.fromEntries(entries.filter(([,value])=>value!==null&&value!==undefined));
export const packLevelPool=(records:readonly ExplorerModel[],revision:string):LevelPool=>({revision,rows:records.flatMap((model,index)=>model.source!=='aa'?[]:
 [[index,filled([...FIELDS.map(field=>[field,model[field]] as [string,unknown]),['metrics',filled(Object.entries(model.metrics??{}))]]) as PooledNumbers] as [number,PooledNumbers]])});
/** The records with their numbers, or null for a file made from another catalog. */
export function readLevelPool(pool:LevelPool|null,models:readonly ExplorerModel[],revision:string):ExplorerModel[]|null{
 if(pool?.revision!==revision||!pool.rows.every(([row])=>models[row]?.source==='aa'))return null;
 return pool.rows.map(([row,numbers])=>({...models[row],...numbers}));
}

/** What the page opens on, and the records each chart or benchmark leaves out. */
export type LevelView={delivery:CompareDelivery|undefined;hidden:(measure:Measure)=>ReadonlySet<string>};
const NOTHING:ReadonlySet<string>=new Set();
/** The view at a choice of levels. Null when that choice needs the numbers and they are not here yet. */
export function levelView(release:CompareDelivery|undefined,off:LevelsOff,records:ExplorerModel[]|null=null):LevelView|null{
 if(!release||!off.size)return {delivery:release,hidden:()=>NOTHING};
 if(!isOwnChoice(off))return {delivery:leaveOutMax(release),hidden:measure=>hiddenMaxIds(release,measure)};
 if(!records)return null;
 const held=new Map<Measure,Set<string>>();
 const hidden=(measure:Measure)=>{
  let ids=held.get(measure);
  if(!ids){ids=new Set([...levelsHidden(records,catalogLevel(()=>true),measuredBy(measure),off)].map(model=>model.id));held.set(measure,ids);}
  return ids;
 };
 const rowsFor=(measure:Measure)=>{const out=hidden(measure);return records.filter(model=>!out.has(model.id));};
 const charts=SCATTER_CHARTS.filter(chart=>release.charts.some(({id})=>id===chart)),chosen=chooseModels(charts,rowsFor),sets=buildComparePresets(records,rowsFor);
 return {hidden,delivery:{...release,...chosen,suggestedModelIds:{...chosen.suggestedModelIds,price:release.suggestedModelIds?.price},
  // Free text routes come from OpenRouter, which states no levels.
  presets:release.presets.flatMap(preset=>preset.chart==='price'?[preset]:sets.filter(({id})=>id===preset.id))}};
}

/** The menu's rows for each chart and benchmark: how many current records it can draw at each level. */
export type MeasureLevels=Record<Measure,LevelCount[]>;
export const levelsOf=(records:readonly ExplorerModel[],measure:Measure):LevelCount[]=>
 levelCounts(records.filter(model=>model.source==='aa'&&model.current===true&&measuredBy(measure)(model)).map(model=>model.reasoning));
export const allLevels=(records:readonly ExplorerModel[]):MeasureLevels=>
 Object.fromEntries([...SCATTER_CHARTS,...Object.keys(AA_METRIC_LABELS)].map(measure=>[measure,levelsOf(records,measure)] as const).filter(([,rows])=>rows.length));
