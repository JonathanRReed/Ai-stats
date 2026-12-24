import {epochScoreKey} from './compare-series';
import {benchmarkHigherIsBetter,type EpochObservation} from './epoch-observations';
import {SOURCE_RECORD_TYPES} from './model-identity';
import {benchmarkConditionKey,hiddenRuns,mostCoveredBenchmarkCondition,rankedBenchmarkModels} from './benchmark-suggestions';
import {AA_ADDITIONAL_METRICS} from './aa-metrics';
import {LEVEL_ROWS,levelRow,NONE_OFF,type LevelsOff} from './levels';
export const AA_METRIC_LABELS:Record<string,string> = {
 aa_intelligence_index:'Intelligence Index',aa_coding_index:'Coding Index',aa_agentic_index:'Agentic Index',aa_math_index:'Math Index',
 mmlu_pro:'MMLU-Pro',gpqa:'GPQA Diamond',hle:"Humanity's Last Exam",livecodebench:'LiveCodeBench',scicode:'SciCode',math_500:'MATH-500',aime:'AIME',
 ...Object.fromEntries(Object.entries(AA_ADDITIONAL_METRICS).map(([key,metric])=>[key,metric.label])),
};
export const COMPARE_CHARTS = ['cost-intelligence','speed-intelligence','price','benchmark','task-cost','task-time','total-cost','task-sources'] as const;
export type CompareChart = typeof COMPARE_CHARTS[number];
export type CompareCatalogEntry = {id:string; name?:string; slug?:string; source?:string; sourceModelId?:string; family?:string; reasoning?:string; current?:boolean|null};
export type CompareState = {
  chart:CompareChart; modelIds:string[]; missingModelIds:string[];
  metricId:string; scoreMetricKey:string|null; conditionKey:string|null; scale:'linear'|'log'; labels:boolean; frontier:boolean; includeHistory:boolean;
};
const MAX_SELECTION = 100;
const unique = (values:string[]) => [...new Set(values)].slice(0,MAX_SELECTION);
export function hasExplicitCompareSelection(params:URLSearchParams):boolean{
 return params.has('m')||params.has('models')||params.has('model')||(params.has('source')&&params.has('record'));
}
export function usesSuggestedCompareSelection(params:URLSearchParams):boolean{return params.get('auto')==='1'||!hasExplicitCompareSelection(params);}
const safeIdentity = (value:string) => value.length > 0 && value.length <= 512 && Array.from(value).every(character=>character.charCodeAt(0)>=32);
const condition = (value:string|null):string|null => {
  if(!value || value.length>2048) return null;
  if(value==='unknown') return value;
  try {
    const raw=JSON.parse(value);
    if(Array.isArray(raw)&&raw.some(pair=>!Array.isArray(pair)||pair.length!==2||typeof pair[0]!=='string'))return null;
    const parsed=Array.isArray(raw)?Object.fromEntries(raw):raw;
    if(!parsed || typeof parsed!=='object' || Array.isArray(parsed) ||
      Object.values(parsed).some(item=>!['string','number','boolean'].includes(typeof item))) return null;
    return JSON.stringify(Object.entries(parsed).sort(([a],[b])=>a.localeCompare(b)));
  } catch {return null;}
};
const scoreMetric=(value:string|null):string|null=>{
  if(!value||value.length>1024)return null;
  try{const parsed=JSON.parse(value);return Array.isArray(parsed)&&(parsed.length===2||parsed.length===3)&&parsed.every(item=>typeof item==='string'&&item.length<=512)?JSON.stringify(parsed):null;}catch{return null;}
};
/** Cost and time span orders of magnitude, so those axes open on Log; an explicit scale in a link always wins. */
const LOG_DEFAULT_CHARTS=new Set<string>(['cost-intelligence','task-cost','task-time','total-cost']);
export function parseCompareState(params:URLSearchParams,catalog:CompareCatalogEntry[],defaults:string[]=[],defaultChart:CompareChart='cost-intelligence'):CompareState {
  const metric=params.get('metric')??'aa_intelligence_index';
  const metricId=(Object.hasOwn(AA_METRIC_LABELS,metric)||/^epoch_[a-z0-9_-]+$/.test(metric))?metric:'aa_intelligence_index';
  const chart=params.get('chart')??(params.has('metric')?'benchmark':defaultChart);
  let requested=params.has('m')?params.getAll('m'):params.has('models')?(params.get('models')??'').split(','):defaults;
  const source=params.get('source'),native=params.get('record');
  let unresolvedSource=false;
  if(!params.has('m')&&!params.has('models')&&source&&native){
    const type=Object.hasOwn(SOURCE_RECORD_TYPES,source)?SOURCE_RECORD_TYPES[source]:null;
    const matches=type?catalog.filter(model=>model.source===type&&
      (model.sourceModelId===native||(type==='aa'&&model.slug===native))&&
      (params.get('history')==='1'||model.current!==false)):[];
    const fallback=params.get('inventory');
    const inventory=type&&matches.length===0&&fallback?catalog.find(model=>model.source==='catalog'&&model.id===fallback):null;
    unresolvedSource=matches.length!==1&&!inventory;
    requested=matches.length===1?[matches[0].id]:inventory?[inventory.id]:[source+':'+native];
  }
  const legacy=params.get('model');
  if(!params.has('m')&&!params.has('models')&&!source&&legacy){
    const matches=catalog.filter(model=>model.id===legacy||model.name?.toLowerCase()===legacy.toLowerCase()||model.slug===legacy);
    requested=matches.length===1?[matches[0].id]:[legacy];
  }
  const ids=new Set(catalog.map(model=>model.id));
  const selected=unique(requested.filter(safeIdentity));
  const explicitMissing=unique(params.getAll('missing').filter(safeIdentity));
  const recovered:string[]=[],stillMissing:string[]=[];
  for(const id of explicitMissing){
    const direct=catalog.filter(model=>model.id===id);
    let matches:CompareCatalogEntry[]=[];
    if(direct.length===1){
      const model=direct[0];
      matches=model.source&&model.sourceModelId?catalog.filter(row=>row.source===model.source&&row.sourceModelId===model.sourceModelId):direct;
    }else{
      const split=id.indexOf(':'),prefix=id.slice(0,split),native=id.slice(split+1);
      const type=split>0&&Object.hasOwn(SOURCE_RECORD_TYPES,prefix)?SOURCE_RECORD_TYPES[prefix]:null;
      if(type)matches=catalog.filter(model=>model.source===type&&(model.sourceModelId===native||(type==='aa'&&model.slug===native))&&(params.get('history')==='1'||model.current!==false));
    }
    if(matches.length===1)recovered.push(matches[0].id);else stillMissing.push(id);
  }
  // Explore's older links could name the levels to keep of the records they list. The page reads the same words into its Levels menu.
  const kept=new Set(params.getAll('reason').filter(value=>(LEVEL_ROWS as readonly string[]).includes(value)));
  const stays=(id:string)=>{const model=kept.size?catalog.find(row=>row.id===id):undefined;return model?.source!=='aa'||kept.has(levelRow(model.reasoning));};
  const normalizedChart=COMPARE_CHARTS.includes(chart as CompareChart)?chart as CompareChart:'cost-intelligence';
  return {
    chart:normalizedChart,
    modelIds:unique([...(unresolvedSource?[]:selected.filter(id=>ids.has(id)&&!stillMissing.includes(id))),...recovered]).filter(stays), missingModelIds:unique([...stillMissing,...(unresolvedSource?selected:selected.filter(id=>!ids.has(id)))]),
    metricId,scoreMetricKey:scoreMetric(params.get('score_metric')),conditionKey:condition(params.get('condition')),
    scale:params.has('scale')?(params.get('scale')==='log'?'log':'linear'):(LOG_DEFAULT_CHARTS.has(normalizedChart)?'log':'linear'),labels:params.has('labels')?params.get('labels')==='1':true,
    frontier:params.get('frontier')!=='0',includeHistory:params.get('history')==='1',
  };
}
export function serializeCompareState(state:CompareState):URLSearchParams {
  const params=new URLSearchParams();
  params.set('chart',state.chart);
  const ids=unique(state.modelIds);
  for(const id of unique(state.missingModelIds))params.append('missing',id);
  for(const id of ids.length?ids:['']) params.append('m',id);
  params.set('metric',state.metricId);
  if(state.scoreMetricKey) params.set('score_metric',state.scoreMetricKey);
  if(state.conditionKey) params.set('condition',state.conditionKey);
  params.set('scale',state.scale);
  params.set('labels',state.labels?'1':'0');
  if(!state.frontier) params.set('frontier','0');
  if(state.includeHistory) params.set('history','1');
  return params;
}
export function selectFamily(selected:string[],catalog:CompareCatalogEntry[],family:string,checked:boolean,includeHistory=false):string[] {
  const ids=catalog.filter(model=>model.family===family&&(!checked||includeHistory||model.current!==false)).map(model=>model.id);
  return checked?unique([...selected,...ids]):selected.filter(id=>!ids.includes(id));
}

export function readBenchmarkCache<T>(cache:Record<string,T[]>,slug:string):T[]|undefined {
  return Object.prototype.hasOwnProperty.call(cache,slug)&&Array.isArray(cache[slug])?cache[slug]:undefined;
}

export function scoreMetricOptions(recorded:string[],selected:string|null) {
  return {visible:recorded.length>1||Boolean(selected),missing:Boolean(selected&&!recorded.includes(selected))};
}
export const changeScoreMetric=(value:string):Pick<CompareState,'scoreMetricKey'|'conditionKey'>=>({scoreMetricKey:value||null,conditionKey:null});

/** Group selection is scoped to the exact visible records, not a display-name join. */
export function selectVisibleRecords(selected:string[],visibleIds:string[],checked:boolean):string[]{
 const ids=new Set(visibleIds);return checked?unique([...selected,...visibleIds]):selected.filter(id=>!ids.has(id));
}

/** Pagination counts complete source/family groups, so a bulk toggle never stops mid-family. */
export function paginateFamilyGroups<T extends {source:string;family:string}>(rows:T[],limit:number){
 const groups=new Map<string,T[]>();
 for(const row of rows){const key=JSON.stringify([row.source,row.family]);const group=groups.get(key)??[];group.push(row);groups.set(key,group);}
 const visible:T[][]=[];let count=0;
 for(const group of groups.values()){
  if(count>=limit)break;
  visible.push(group);count+=group.length;
 }
 return {groups:visible,visibleCount:count,totalCount:rows.length};
}

/** Select only identities with real observations; source-native records are not interchangeable. */
export function selectBenchmarkModels(catalog:CompareCatalogEntry[],observations:Array<{modelVersion:string;sourceKey?:string;value:number|null;unit?:'native'|'percent'|'fraction';evaluationDate?:string|null;id?:string}>,limit=8):string[]{
 return rankedBenchmarkModels(catalog,observations,limit);
}

/** A deliberate benchmark change starts with one explicit version/metric cohort. Saved links are left untouched. */
export function benchmarkStartingSelection(catalog:CompareCatalogEntry[],observations:EpochObservation[],requestedMetric?:string|null,off:LevelsOff=NONE_OFF){
 const scored=observations.filter(row=>typeof row.value==='number'&&Number.isFinite(row.value));
 const groups=[...new Set(scored.map(epochScoreKey))].sort((a,b)=>{
  const va=JSON.parse(a)[2]??'',vb=JSON.parse(b)[2]??'';
  return vb.localeCompare(va,undefined,{numeric:true})||a.localeCompare(b);
 });
 const scoreMetricKey=requestedMetric??groups[0]??null;
 const scoreRows=scored.filter(row=>epochScoreKey(row)===scoreMetricKey);
 const conditionKey=mostCoveredBenchmarkCondition(catalog,scoreRows);
 const matching=conditionKey===null?[]:scoreRows.filter(row=>benchmarkConditionKey(row)===conditionKey);
 const higherIsBetter=benchmarkHigherIsBetter(matching[0]);
 const hidden=hiddenRuns(catalog,matching,off);
 return {modelIds:rankedBenchmarkModels(hidden.size?catalog.filter(model=>!hidden.has(model.id)):catalog,matching,8,higherIsBetter),scoreMetricKey,conditionKey};
}
