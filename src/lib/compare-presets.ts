import {isAutomaticCandidate} from './automatic-selection';
import {AA_METRIC_LABELS,type CompareChart} from './compare-state';
import type {ExplorerModel} from './compare-series';
import {standsFirst} from './standing-level';
const finite=(value:unknown):value is number=>typeof value==='number'&&Number.isFinite(value);
const nonnegative=(value:unknown):value is number=>finite(value)&&value>=0;
export const COMPARE_VIEW_LABELS:Array<{id:CompareChart;label:string}>=[
 {id:'task-cost',label:'Cost per task'},{id:'task-time',label:'Time per task'},{id:'cost-intelligence',label:'Token price vs intelligence'},
 {id:'speed-intelligence',label:'Speed vs intelligence'},{id:'price',label:'Token prices'},
 {id:'benchmark',label:'Benchmarks'},{id:'total-cost',label:'Evaluation cost'},
 {id:'task-sources',label:'Per task by source'},
];
export function canonicalChartMenu(availableIds:string[]){
 const available=new Set(availableIds);
 return COMPARE_VIEW_LABELS.filter(view=>available.has(view.id));
}
export function availableCompareCharts(models:ExplorerModel[]){
 const known=(value:string|null|undefined)=>Boolean(value&&/^\d+(?:\.\d+)*$/.test(value));
 // Per task by source brings its own rows, and time per task its own part of a release (compare-task-time.ts), so
 // the page adds each when it has them. Naming either here would make pages already open refuse the release.
 return COMPARE_VIEW_LABELS.filter(view=>view.id!=='task-sources'&&view.id!=='task-time'&&(view.id!=='task-cost'&&view.id!=='total-cost'||models.some(model=>
 model.source==='aa'&&model.current===true&&known(model.indexVersion)&&finite(model.intelligence)&&
 nonnegative(view.id==='task-cost'?model.aaTaskCost:model.aaEvaluationCost))));
}
export function availableAaMetrics(models:ExplorerModel[],includeHistory=false){
 return Object.entries(AA_METRIC_LABELS).filter(([key])=>models.some(model=>model.source==='aa'&&(includeHistory||model.current!==false)&&finite(
 key==='aa_intelligence_index'?model.intelligence:key==='aa_coding_index'?model.coding:model.metrics?.[key])));
}
export function nextCatalogSource(models:ExplorerModel[],source:string,includeHistory:boolean):string{
 return source==='all'||models.some(model=>model.source===source&&(includeHistory||model.current!==false))?source:'all';
}
export function defaultCatalogSource(models:ExplorerModel[],chart:string,metricId:string,includeHistory:boolean):string{
 const preferred=chart==='price'?'all':chart==='benchmark'&&metricId.startsWith('epoch_')?'epoch':'aa';
 return preferred==='all'||models.some(model=>model.source===preferred&&(includeHistory||model.current!==false))?preferred:'all';
}
export type ComparePreset={id:string;label:string;description:string;modelIds:string[];chart:CompareChart;metricId:string};
const diverse=(models:ExplorerModel[])=>{
 const providers=new Set<string>();return models.filter(model=>{const key=model.provider??model.id;
 if(providers.has(key)||providers.size>=6)return false;providers.add(key);return true;}).map(model=>model.id);
};
/** Presets use explicit measured criteria; they do not infer licenses or benchmark missing records. */
/** `rowsFor` narrows the records a preset may rank, by the measure it ranks them on. */
export function buildComparePresets(models:ExplorerModel[],rowsFor:(measure:string)=>ExplorerModel[]=()=>models):ComparePreset[]{
 const current=models.filter(model=>model.source==='aa'&&model.current===true&&model.indexVersion);
 const versions=[...new Set(current.map(model=>model.indexVersion!))].filter(version=>/^\d+(?:\.\d+)*$/.test(version));
 const orderedVersions=versions.sort((a,b)=>{
 const left=a.split('.').map(Number),right=b.split('.').map(Number);
 for(let i=0;i<Math.max(left.length,right.length);i++){const difference=(right[i]??0)-(left[i]??0);if(difference)return difference;}return 0;
 });
 const eligibleCohort=(measure:string,eligible:(model:ExplorerModel)=>boolean)=>{
 const allowed=new Set(rowsFor(measure)),candidates=current.filter(model=>allowed.has(model)&&eligible(model));
 const version=orderedVersions.find(value=>candidates.some(model=>model.indexVersion===value));
 return {version,models:candidates.filter(model=>model.indexVersion===version)};
 };
 const coding=eligibleCohort('aa_coding_index',model=>finite(model.coding));
 const budget=eligibleCohort('cost-intelligence',model=>finite(model.intelligence)&&finite(model.priceBlended)&&model.priceBlended>0&&model.priceBlended<=1);
 const byId=(a:ExplorerModel,b:ExplorerModel)=>a.id.localeCompare(b.id);
 const presets:ComparePreset[]=[
 {id:'coding',label:'Coding',description:'Highest recorded AA Coding scores · index '+coding.version+' · one per provider, up to six',
 chart:'benchmark',metricId:'aa_coding_index',modelIds:diverse(coding.models.sort((a,b)=>b.coding!-a.coding!||cheaper(a,b)||byId(a,b)))},
 {id:'budget',label:'Under $1 / 1M',description:'AA 3:1 blended price above $0 and up to $1 per million tokens · highest Intelligence scores · index '+budget.version+' · one per provider',
 chart:'cost-intelligence',metricId:'aa_intelligence_index',modelIds:diverse(budget.models.sort((a,b)=>b.intelligence!-a.intelligence!||cheaper(a,b)||byId(a,b)))},
 {id:'free',label:'Free text routes',description:'OpenRouter :free text routes with $0 input and output token prices · one per provider, alphabetically · provider rate limits apply',
 chart:'price',metricId:'aa_intelligence_index',modelIds:diverse(models.filter(model=>model.source==='openrouter'&&model.current===true&&
 model.sourceModelId.endsWith(':free')&&model.priceInput===0&&model.priceOutput===0&&model.inputModalities?.includes('text')&&model.outputModalities?.includes('text')).sort(byId))},
 ];return presets.filter(preset=>preset.modelIds.length);
}

/** Orders tied records by the level that stands for a model. */
const cheaper=(a:ExplorerModel,b:ExplorerModel)=>standsFirst({score:null,cost:a.aaTaskCost,level:a.reasoning},{score:null,cost:b.aaTaskCost,level:b.reasoning});

export const benchmarkValue=(model:ExplorerModel,metricId:string)=>metricId==='aa_intelligence_index'?model.intelligence:metricId==='aa_coding_index'?model.coding:model.metrics?.[metricId];
export function selectAaBenchmarkModels(models:ExplorerModel[],metricId:string,limit=8,includeHistory=false):string[]{
 const value=(model:ExplorerModel)=>benchmarkValue(model,metricId);
 const eligible=models.filter(model=>model.source==='aa'&&(includeHistory||model.current===true)&&isAutomaticCandidate(model)&&finite(value(model))&&
  Boolean(model.indexVersion&&/^\d+(?:\.\d+)*$/.test(model.indexVersion)));
 const latest=eligible.map(model=>model.indexVersion!).sort((a,b)=>{
  const left=a.split('.').map(Number),right=b.split('.').map(Number);
  for(let i=0;i<Math.max(left.length,right.length);i++){const delta=(left[i]??0)-(right[i]??0);if(delta)return delta;}
  return a.localeCompare(b);
 }).at(-1);
 const latestRows=eligible.filter(model=>model.indexVersion===latest);
 const cohorts=new Map<string,ExplorerModel[]>();
 for(const model of latestRows){const key=model.performancePrompt??'unknown';const cohort=cohorts.get(key)??[];cohort.push(model);cohorts.set(key,cohort);}
 const cohort=[...cohorts].sort((a,b)=>b[1].length-a[1].length||a[0].localeCompare(b[0]))[0]?.[1]??[];
 return [...new Map(cohort.sort((a,b)=>value(b)!-value(a)!||cheaper(a,b)||a.id.localeCompare(b.id)).slice(0,Math.max(0,limit))
  .map(model=>[model.id,model])).keys()];
}

export function selectTokenPriceModels(models:ExplorerModel[],limit=8):string[]{
 const priced=models.filter(model=>model.current===true&&isAutomaticCandidate(model)&&nonnegative(model.priceInput)&&nonnegative(model.priceOutput)&&(model.priceInput+model.priceOutput)>0);
 const ranked=new Set(selectAaBenchmarkModels(priced,'aa_intelligence_index',priced.length));
 const leaders=priced.filter(model=>ranked.has(model.id)).sort((a,b)=>b.intelligence!-a.intelligence!||
  (a.priceInput!+a.priceOutput!)-(b.priceInput!+b.priceOutput!)||cheaper(a,b)||a.id.localeCompare(b.id));
 const candidates=leaders.length?leaders:priced.filter(model=>model.source==='openrouter'&&model.inputModalities?.includes('text')&&model.outputModalities?.includes('text'))
  .sort((a,b)=>(a.priceInput!+a.priceOutput!)-(b.priceInput!+b.priceOutput!)||a.id.localeCompare(b.id));
 const families=new Set<string>();
 return candidates.filter(model=>{const key=JSON.stringify([model.source,model.provider,model.family]);if(families.has(key))return false;families.add(key);return true;})
  .slice(0,Math.max(0,limit)).map(model=>model.id);
}

export function buildAaBenchmarkSelections(rowsFor:(metricId:string)=>ExplorerModel[]){
 return Object.fromEntries(Object.keys(AA_METRIC_LABELS).map(key=>[key,{current:selectAaBenchmarkModels(rowsFor(key),key),historical:selectAaBenchmarkModels(rowsFor(key),key,8,true)}] as const).filter(([,value])=>value.historical.length));
}
