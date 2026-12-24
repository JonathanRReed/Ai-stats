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
import {levelCounts,type LevelCount,type LevelRow,type LevelsOff} from './levels';
import {compareFamilyKey} from './compare-families';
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

/**
 * What a benchmark opens on. One that the levels leave nothing of opens on nothing, never on another chart's models.
 * Undefined when the release has no list for it.
 */
export const benchmarkOpening=(view:CompareDelivery|undefined,release:CompareDelivery|undefined,metric:string,history:boolean):string[]|undefined=>
 view?.aaBenchmarkSelections?.[metric]?.[history?'historical':'current']??(release?.aaBenchmarkSelections?.[metric]?[]:undefined);

/** The menu's rows for each chart and benchmark: how many current records it can draw at each level. */
export type MeasureLevels=Record<Measure,LevelCount[]>;
export const levelsOf=(records:readonly ExplorerModel[],measure:Measure):LevelCount[]=>
 levelCounts(records.filter(model=>model.source==='aa'&&model.current===true&&measuredBy(measure)(model)).map(model=>model.reasoning));
export const allLevels=(records:readonly ExplorerModel[]):MeasureLevels=>
 Object.fromEntries([...SCATTER_CHARTS,...Object.keys(AA_METRIC_LABELS)].map(measure=>[measure,levelsOf(records,measure)] as const).filter(([,rows])=>rows.length));

export const MOST_SELECTED=100;
type Selecting={selected:readonly string[];models:readonly ExplorerModel[];/** What the levels left out before the press, and after it. */was:ReadonlySet<string>;out:ReadonlySet<string>;
 /** What earlier presses took out of this selection. */taken:ReadonlySet<string>;rowOf:(id:string)=>LevelRow|null;includeHistory:boolean};
/**
 * A press on a level, on the visitor's own selection. Its records at a level that went off leave, and are remembered. A
 * level that comes on brings back what it took, or, when it took nothing, that level of every model in the selection.
 * What the visitor chose goes first when there is not room for all; `unfit` counts the rest.
 */
export function editSelection({selected,models,was,out,taken,rowOf,includeHistory}:Selecting){
 const kept=selected.filter(id=>!out.has(id)),left=new Set([...taken,...selected.filter(id=>out.has(id))]),here=new Set(selected);
 for(const id of here)if(!out.has(id))left.delete(id);
 const back=[...left].filter(id=>!out.has(id)),backRows=new Set(back.map(rowOf));
 const known=new Map(models.map(model=>[model.id,model])),families=new Set(selected.flatMap(id=>known.get(id)??[]).map(compareFamilyKey));
 const siblings=models.filter(model=>was.has(model.id)&&!out.has(model.id)&&!here.has(model.id)&&!left.has(model.id)&&(includeHistory||model.current!==false)&&
  families.has(compareFamilyKey(model))&&!backRows.has(rowOf(model.id))).map(model=>model.id);
 const wanted=[...kept,...back,...siblings],modelIds=wanted.slice(0,MOST_SELECTED),fitted=new Set(modelIds);
 for(const id of back)if(fitted.has(id))left.delete(id);
 return {modelIds,taken:left as ReadonlySet<string>,unfit:wanted.length-modelIds.length,changed:modelIds.length!==selected.length||modelIds.some((id,index)=>id!==selected[index])};
}
/** A cleared selection as "Undo clear" brings it back: at the levels that are on now, and still owed the rest. */
export const restoreSelection=(cleared:{modelIds:readonly string[];taken:ReadonlySet<string>},now:Pick<Selecting,'models'|'out'|'rowOf'|'includeHistory'>)=>
 editSelection({...now,selected:cleared.modelIds,taken:cleared.taken,was:NOTHING});
/** What a level still owes a selection the visitor has edited: nothing once it was replaced, nor for a model they took out. */
export function stillTaken(taken:ReadonlySet<string>,before:readonly string[],after:readonly string[],byId:ReadonlyMap<string,ExplorerModel>):ReadonlySet<string>{
 if(!taken.size)return taken;
 const now=new Set(after);
 if(before.length?!before.some(id=>now.has(id)):after.length===0)return new Set();
 const familiesOf=(ids:readonly string[])=>new Set(ids.flatMap(id=>byId.get(id)??[]).map(compareFamilyKey)),was=familiesOf(before),has=familiesOf(after);
 return new Set([...taken].filter(id=>{const model=byId.get(id),family=model&&compareFamilyKey(model);return !now.has(id)&&(!family||!was.has(family)||has.has(family));}));
}
