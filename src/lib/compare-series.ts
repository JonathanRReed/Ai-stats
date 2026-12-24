import type {CompareState} from './compare-state';
import {AA_ADDITIONAL_METRICS,isAaAdditionalMetric} from './aa-metrics';
import {benchmarkHigherIsBetter,epochConditionKey,type EpochObservation} from './epoch-observations';
import {formatChartNumber} from './compare-geometry';
import {displayName} from './model-name-parts';

export type ExplorerModel = {
  id:string; name:string; slug?:string; family:string; provider?:string; reasoning?:string;
  source:'aa'|'epoch'|'openrouter'|'huggingface'|'litellm'|'catalog'|'publisher'; sourceModelId:string; current:boolean|null;
  intelligence?:number|null; coding?:number|null; priceInput?:number|null; priceOutput?:number|null;
  aaTaskCost?:number|null; aaEvaluationCost?:number|null;
  /** Averages per Intelligence Index task, from Artificial Analysis' public pages. Tokens are output tokens, reasoning included. */
  aaTaskSeconds?:number|null; aaTaskTokens?:number|null;
  inputModalities?:string[]; outputModalities?:string[];
  priceBlended?:number|null; outputSpeed?:number|null; latency?:number|null;
  indexVersion?:string|null; performancePrompt?:string|null; observedAt?:string|null; fetchedAt?:string|null; sourceUrl?:string|null;
  metrics?:Record<string,number|null>; hasTokenPrices?:boolean; detailAvailable?:boolean;
  /** Publisher release date (YYYY-MM-DD) when the source records one. */
  releaseDate?:string|null;
};
export const EXPLORER_SOURCE_LABELS:Record<ExplorerModel['source'],string>={aa:'Artificial Analysis',epoch:'Epoch AI',openrouter:'OpenRouter',huggingface:'Hugging Face',litellm:'LiteLLM',catalog:'Database inventory',publisher:'Original publishers'};
export function compatibleVariantLines(points:SeriesPoint[]):SeriesPoint[][] {
  const groups=new Map<string,SeriesPoint[]>();
  for(const point of points){
    if(!point.cohortKey||point.reasoning==='unknown')continue;
    const key=JSON.stringify([point.source,point.provider??point.family,point.family,point.cohortKey]);
    const group=groups.get(key)??[];group.push(point);groups.set(key,group);
  }
  return [...groups.values()].filter(group=>new Set(group.map(point=>point.reasoning)).size>1);
}
export type ExplorerEvidence = {models:ExplorerModel[]; observations:EpochObservation[]};
export type EvidenceReceipt = {
  source:string; sourceUrl:string|null; observedAt:string|null; fetchedAt:string|null;
  indexVersion:string|null; conditions:Record<string,string|number|boolean>|null; snapshotId:string|null;
};
export type SeriesPoint = {
  id:string; modelId:string; label:string; family:string; reasoning:string; series:string;
  source:ExplorerModel['source']; provider?:string; x:number; y:number; unit:string; cohortKey:string|null; receipt:EvidenceReceipt;
  /** Display-only context for overlays; never used to place or rank a point. */
  releasedAt?:string; outputSpeed?:number; taskCost?:number;
  /** Standard error in the same unit as `y`, when the source records one. */
  stderr?:number;
  /** Published interval in the same unit as `y`, as the source records it. Display only. */
  uncertainty?:{kind:'ci95'|'stderr'|'sd';low?:number;high?:number;halfWidth?:number};
  /** What the score rests on, in the source's own unit (votes, runs, games). */
  samples?:{count:number;unit:string};
  costUsdPerTask?:number;costUsdTotal?:number;
};
export type BarCategoryLabel={x:number;label:string;title:string;ariaLabel:string};
/** Short, unique category labels for bar charts; point values and positions are untouched. */
export function barCategoryLabels(points:SeriesPoint[]):BarCategoryLabel[]{
 const categories=[...new Map(points.map(point=>[point.x,point])).values()];
 const familyCounts=new Map<string,number>();
 categories.forEach(point=>familyCounts.set(point.family,(familyCounts.get(point.family)??0)+1));
 const reasoningLabel=(value:string)=>value==='none'?'No reasoning':value==='unknown'?'':value==='xhigh'?'Extra high':value.charAt(0).toUpperCase()+value.slice(1);
 const base=categories.map(point=>{
  const compactFamily=point.family.replace(/^Claude\s+/i,'');
  const family=compactFamily.length>16?compactFamily.slice(0,14)+'…':compactFamily;
  const effort=reasoningLabel(point.reasoning);
  return familyCounts.get(point.family)!>1&&effort?`${family} · ${effort}`:family;
 });
 const counts=(values:string[])=>values.reduce((map,value)=>map.set(value,(map.get(value)??0)+1),new Map<string,number>());
 const baseCounts=counts(base);
 const candidates=categories.map((point,index)=>baseCounts.get(base[index])!>1?`${base[index]} · ${point.provider??point.source}`:base[index]);
 const candidateCounts=counts(candidates);
 const named=candidates.map((candidate,index)=>candidateCounts.get(candidate)!>1?`${candidate} · ${categories[index].label}`:candidate);
 const namedCounts=counts(named);
 return categories.map((point,index)=>{
  const label=namedCounts.get(named[index])!>1?`${named[index]} · ${point.modelId.slice(-5)}`:named[index];
  const full=[point.label,point.provider,EXPLORER_SOURCE_LABELS[point.source]].filter(Boolean).join(' · ');
  return {x:point.x,label,title:full,ariaLabel:full};
 });
}
export type CompareSeries = {
  available:boolean; unavailableReason:string|null; kind:'scatter'|'bars'; points:SeriesPoint[];
  excluded:Array<{modelId:string;reason:string}>; xLabel:string; yLabel:string;
  scale:'linear'|'log'; scaleNotice:string|null; omittedFromLog:SeriesPoint[]; mixedConditions:boolean;
  frontierGroups:Record<string,string[]>; higherXIsBetter:boolean;
};
/** Axis value used for log eligibility (scatter X, bar Y). */
export const seriesLogCoordinate=(point:Pick<SeriesPoint,'x'|'y'>,kind:'scatter'|'bars')=>kind==='scatter'?point.x:point.y;
/** Points that may reach log geometry; nonpositive values stay in series.points for CSV/details. */
export function plottableSeriesPoints(series:Pick<CompareSeries,'points'|'kind'|'scale'|'omittedFromLog'>):SeriesPoint[]{
  if(series.scale!=='log')return series.points;
  const omitted=new Set((series.omittedFromLog??[]).map(point=>point.id));
  return series.points.filter(point=>!omitted.has(point.id)&&seriesLogCoordinate(point,series.kind)>0);
}
export type LogOmission={id:string;modelId:string;label:string;value:number;valueLabel:string;sign:'zero'|'negative'};
const omissionValue=(value:number)=>value===0?'0':value<0?'−'+formatChartNumber(Math.abs(value)):formatChartNumber(value);
/** Named, de-duplicated identities for records that cannot sit on a log axis. */
export function logOmissions(points:SeriesPoint[],kind:'scatter'|'bars'):LogOmission[]{
  const unique=[...new Map(points.filter(point=>!(seriesLogCoordinate(point,kind)>0)).map(point=>[point.id,point])).values()];
  const baseLabel=(point:SeriesPoint)=>point.label+(point.series==='input'?' · Input tokens':point.series==='output'?' · Output tokens':'');
  const counts=new Map<string,number>();unique.forEach(point=>counts.set(baseLabel(point),(counts.get(baseLabel(point))??0)+1));
  return unique.map(point=>{
    const value=seriesLogCoordinate(point,kind);
    const label=counts.get(baseLabel(point))!>1?`${baseLabel(point)} · ${point.reasoning!=='unknown'?point.reasoning:point.provider??point.modelId}`:baseLabel(point);
    return {id:point.id,modelId:point.modelId,label,value,valueLabel:omissionValue(value),sign:value===0?'zero':'negative'};
  });
}
const signWords=(items:LogOmission[])=>items.every(item=>item.sign==='zero')?'zero':items.every(item=>item.sign==='negative')?'negative':'zero or negative';
/** Heading for an omission list, e.g. "1 selected observation is not plotted on Log (zero USD / AA Index task)". */
export function logOmissionHeading(items:LogOmission[],axisLabel:string,scope:'selected'|'reference'='selected'):string{
  const n=items.length;
  const who=scope==='selected'?`${n} selected ${n===1?'observation is':'observations are'}`:`${n} current frontier reference ${n===1?'record is':'records are'}`;
  return `${who} not plotted on Log (${signWords(items)} ${axisLabel})`;
}
/** Accessible notice text naming each omitted record and its value. */
export function logOmissionNotice(items:LogOmission[],axisLabel:string,scope:'selected'|'reference'='selected',limit=8):string|null{
  if(!items.length)return null;
  const listed=items.slice(0,limit).map(item=>`${item.label} (${item.valueLabel})`).join(', ');
  return `${logOmissionHeading(items,axisLabel,scope)}: ${listed}${items.length>limit?`, and ${items.length-limit} more`:''}.`;
}
/** Selected omissions first, then reference-frontier omissions not already in the selection (never listed twice). */
export function combinedLogOmissions(series:CompareSeries,reference?:CompareSeries|null){
  if(series.scale!=='log')return null;
  const selected=logOmissions(series.omittedFromLog,series.kind);
  const selectedIds=new Set(series.points.map(point=>point.id));
  const others=logOmissions((reference?.omittedFromLog??[]).filter(point=>!selectedIds.has(point.id)),series.kind);
  return selected.length||others.length?{selected,reference:others,axis:series.kind==='scatter'?series.xLabel:series.yLabel}:null;
}
export function chartLabelCandidates(points:SeriesPoint[],frontierGroups:Record<string,string[]>,limit=12):string[]{
 const priorities:string[]=[];
 for(const ids of Object.values(frontierGroups))priorities.push(...ids);
 const families=new Map<string,SeriesPoint[]>();
 for(const point of points){const group=families.get(point.family)??[];group.push(point);families.set(point.family,group);}
 for(const group of families.values()){
  const ordered=[...group].sort((a,b)=>a.x-b.x||a.y-b.y||a.id.localeCompare(b.id));
  if(ordered.length)priorities.push(ordered[0].id,ordered[ordered.length-1].id);
 }
 return [...new Set(priorities)].slice(0,Math.max(0,limit));
}
export function collisionFreeChartLabels(points:Array<SeriesPoint&{cx:number;cy:number}>,frontierGroups:Record<string,string[]>,width:number,limit=12):string[]{
 const byId=new Map(points.map(point=>[point.id,point]));
 const placed:Array<{left:number;right:number;top:number;bottom:number}>=[];
 const result:string[]=[];
 for(const id of chartLabelCandidates(points,frontierGroups,limit)){
  const point=byId.get(id);if(!point)continue;
  const textWidth=Math.max(24,point.label.length*5.8);
  const leftAligned=point.cx>width-150;
  const left=leftAligned?point.cx-8-textWidth:point.cx+8;
  const box={left,right:left+textWidth,top:point.cy-21,bottom:point.cy-7};
  if(box.left<4||box.right>width-4)continue;
  if(placed.some(other=>box.left<other.right+4&&box.right+4>other.left&&box.top<other.bottom+3&&box.bottom+3>other.top))continue;
  placed.push(box);result.push(id);
 }
 return result;
}
const finite = (value:unknown):value is number => typeof value==='number'&&Number.isFinite(value);
const nonnegative = (value:unknown):value is number => finite(value)&&value>=0;
const verifiedIndexVersion = (value:string|null|undefined):value is string => typeof value==='string'&&/^\d+(?:\.\d+)*$/.test(value);
const sourceUrl = (value:string|null|undefined):string|null => {
  try {const url=new URL(value??'');return url.protocol==='https:'&&!url.username&&!url.password?url.href:null;}
  catch{return null;}
};
export function paretoFrontiers<T extends {id:string;x:number;y:number;cohortKey:string|null}>(
  points:T[],direction:'min'|'max',
):Record<string,string[]> {
  const groups=new Map<string,T[]>();
  for(const point of points){
    if(!point.cohortKey||!finite(point.x)||!finite(point.y))continue;
    const group=groups.get(point.cohortKey)??[];group.push(point);groups.set(point.cohortKey,group);
  }
  return Object.fromEntries([...groups].sort(([a],[b])=>a.localeCompare(b)).map(([key,group])=>[key,group.filter(point=>
    !group.some(other=>other.id!==point.id&&(direction==='min'?other.x<=point.x:other.x>=point.x)&&other.y>=point.y&&
      (other.x!==point.x||other.y!==point.y))).sort((a,b)=>a.x-b.x||a.id.localeCompare(b.id)).map(point=>point.id)]));
}
/** Split a frontier into drawable runs; never bridge across a member that has no plotted position. */
export function frontierSegments<T>(ids:string[],positions:Map<string,T>):T[][]{
  const runs:T[][]=[];let run:T[]=[];
  for(const id of ids){const position=positions.get(id);if(position)run.push(position);else{if(run.length)runs.push(run);run=[];}}
  if(run.length)runs.push(run);
  return runs;
}
export const epochScoreKey=(row:Pick<EpochObservation,'metricKey'|'unit'|'benchmarkVersion'>)=>JSON.stringify([row.metricKey??'Unknown metric',row.unit==='fraction'?'percent':row.unit,...(row.benchmarkVersion?[row.benchmarkVersion]:[])]);
/** A monthly token volume, used to turn list prices into a cost for one workload. */
export type CompareWorkload={inputTokensPerDay:number;outputTokensPerDay:number};
/** A visitor-supplied vertical axis: their own weighting or their own scores. Always labelled as theirs. */
export type CompareCustomAxis={label:string;unit:string;values:Record<string,number>};
export type CompareSeriesOptions={workload?:CompareWorkload|null;customY?:CompareCustomAxis|null};
export const workloadMonthlyCost=(model:Pick<ExplorerModel,'priceInput'|'priceOutput'>,workload:CompareWorkload):number|null=>
  nonnegative(model.priceInput)&&nonnegative(model.priceOutput)?(model.priceInput*workload.inputTokensPerDay+model.priceOutput*workload.outputTokensPerDay)/1e6*30:null;
export function buildCompareSeries(evidence:ExplorerEvidence,state:CompareState,options:CompareSeriesOptions={}):CompareSeries {
  const workload=state.chart==='cost-intelligence'&&options.workload?options.workload:null;
  const customY=['cost-intelligence','speed-intelligence','task-cost','total-cost'].includes(state.chart)&&options.customY?options.customY:null;
  const result:CompareSeries={available:true,unavailableReason:null,kind:['cost-intelligence','speed-intelligence','task-cost','total-cost'].includes(state.chart)?'scatter':'bars',
    points:[],excluded:[],xLabel:'Model',yLabel:'Value',scale:state.scale,scaleNotice:null,omittedFromLog:[],mixedConditions:false,
    frontierGroups:{},higherXIsBetter:state.chart==='speed-intelligence'};
  // This view has rows of its own (task-view.ts) and draws none of these records.
  if(state.chart==='task-sources')return result;
  const selected=new Set(state.modelIds);
  const models=evidence.models.filter(model=>{
    if(!selected.has(model.id))return false;
    const source=state.chart==='benchmark'&&state.metricId.startsWith('epoch_')?'epoch':'aa';
    if(state.chart!=='price'&&model.source!==source&&!(source==='epoch'&&model.source==='publisher')){result.excluded.push({modelId:model.id,reason:source==='epoch'?'Choose a measured source record for this benchmark':'No AA measurements for this source record'});return false;}
    let reason:string|null=null;
    if(model.current===false&&!state.includeHistory)reason='Historical observation';
    else if(model.source==='aa'&&state.reasoningEfforts.length&&!state.reasoningEfforts.includes(model.reasoning??'unknown'))reason='Reasoning filter';
    if(reason){result.excluded.push({modelId:model.id,reason});return false;}
    return true;
  });
  models.sort((a,b)=>state.modelIds.indexOf(a.id)-state.modelIds.indexOf(b.id));
  const receiptFor=(model:ExplorerModel):EvidenceReceipt=>({source:EXPLORER_SOURCE_LABELS[model.source],
    sourceUrl:sourceUrl(model.sourceUrl),observedAt:model.observedAt??null,fetchedAt:model.fetchedAt??null,indexVersion:model.indexVersion??null,
    conditions:model.performancePrompt?{performancePrompt:model.performancePrompt}:null,snapshotId:null});
  const add=(model:ExplorerModel,x:number,y:number,series:string,unit:string,receipt=receiptFor(model),id=model.id,cohortKey:string|null=null)=>{
    result.points.push({id,modelId:model.id,label:displayName(model.name),family:model.family,reasoning:model.reasoning??'unknown',
      source:model.source,provider:model.provider??model.family,x,y,series,unit,receipt,cohortKey,
      ...(model.releaseDate?{releasedAt:model.releaseDate}:{}),...(finite(model.outputSpeed)&&model.outputSpeed>0?{outputSpeed:model.outputSpeed}:{}),
      ...(finite(model.aaTaskCost)&&model.aaTaskCost>0?{taskCost:model.aaTaskCost}:{})});
  };
  if(state.chart==='benchmark'&&state.metricId.startsWith('epoch_')){
    const slug=state.metricId.slice(6);
    const versions=new Map(models.filter(model=>(model.source==='epoch'||model.source==='publisher')).map(model=>[model.sourceModelId,model]));
    const rows=evidence.observations.filter(row=>versions.has(row.modelVersion)&&row.benchmarkSlug===slug&&finite(row.value)&&
      (!state.conditionKey||epochConditionKey(row.conditions, row.sourceKey)===state.conditionKey)&&
      (!state.scoreMetricKey||epochScoreKey(row)===state.scoreMetricKey));
    const units=new Set(rows.map(epochScoreKey));
    if(units.size>1){
      for(const model of versions.values())result.excluded.push({modelId:model.id,reason:'Incompatible benchmark metrics or units'});
      result.yLabel='Choose a compatible benchmark metric';return result;
    }
    const conditions=new Set(rows.map(row=>epochConditionKey(row.conditions, row.sourceKey)));
    result.mixedConditions=conditions.size>1;
    rows.sort((a,b)=>state.modelIds.indexOf(versions.get(a.modelVersion)!.id)-state.modelIds.indexOf(versions.get(b.modelVersion)!.id)||a.id.localeCompare(b.id)).forEach((row,index)=>{
      const model=versions.get(row.modelVersion)!;
      const unit=row.unit==='fraction'||row.unit==='percent'?'percent':row.metricKey??'Source-native score';
      const settingsKey=epochConditionKey(row.conditions,row.sourceKey);
      add(model,index,row.value!*(row.unit==='fraction'?100:1),'observation',unit,
        {source:row.sourceName??'Epoch AI',sourceUrl:sourceUrl(row.sourceUrl),observedAt:row.evaluationDate,fetchedAt:row.fetchedAt,
          indexVersion:row.benchmarkVersion??null,conditions:row.conditions,snapshotId:row.snapshotId},
        model.id+':'+row.id,settingsKey==='unknown'||!row.benchmarkVersion?null:slug+':'+row.benchmarkVersion+':'+epochScoreKey(row)+':'+settingsKey);
      const point=result.points[result.points.length-1],scale=row.unit==='fraction'?100:1;
      if(finite(row.stderr)&&row.stderr>=0)point.stderr=row.stderr*scale;
      if(row.uncertainty){const {kind,low,high,halfWidth}=row.uncertainty;
        point.uncertainty={kind,...(finite(low)?{low:low*scale}:{}),...(finite(high)?{high:high*scale}:{}),...(finite(halfWidth)?{halfWidth:halfWidth*scale}:{})};}
      if(row.samples)point.samples=row.samples;
      if(finite(row.costUsdPerTask))point.costUsdPerTask=row.costUsdPerTask;
      if(finite(row.costUsdTotal))point.costUsdTotal=row.costUsdTotal;
    });
    result.yLabel=rows[0]?.unit==='fraction'||rows[0]?.unit==='percent'?'Score (%)':rows[0]?.metricKey??'Source-native score';
    if(!benchmarkHigherIsBetter(rows[0]))result.yLabel+=' (lower is better)';
    for(const model of models)if(!result.points.some(point=>point.modelId===model.id)){
      result.excluded.push({modelId:model.id,reason:'No matching benchmark observation'});
    }
  } else {
    result.xLabel=workload?'USD / month for your workload':state.chart==='cost-intelligence'?'USD / 1M tokens (3:1 input/output)':state.chart==='speed-intelligence'?'Output tokens / second':state.chart==='task-cost'?'USD / AA Index task':state.chart==='total-cost'?'USD / complete AA evaluation':'Model';
    result.yLabel=result.kind==='scatter'?customY?.label??'AA Intelligence Index':state.chart==='price'?'USD / 1M tokens':'AA benchmark value';
    const additional=state.chart==='benchmark'&&isAaAdditionalMetric(state.metricId)?AA_ADDITIONAL_METRICS[state.metricId]:null;
    if(additional)result.yLabel=additional.unit==='fraction'?'Score (%)':'Index points';
    models.forEach((model,index)=>{
      const cohort=model.source==='aa'&&verifiedIndexVersion(model.indexVersion)&&(state.chart!=='speed-intelligence'||model.performancePrompt)?model.indexVersion+':'+(model.performancePrompt??'unknown'):null;
      if(state.chart==='price'){
        let count=0;
        if(nonnegative(model.priceInput)){add(model,index,model.priceInput,'input','USD / 1M tokens',receiptFor(model),model.id+':input',cohort);count++;}
        if(nonnegative(model.priceOutput)){add(model,index,model.priceOutput,'output','USD / 1M tokens',receiptFor(model),model.id+':output',cohort);count++;}
        if(!count)result.excluded.push({modelId:model.id,reason:'Missing token prices'});
      }else if(state.chart==='benchmark'){
        const value=state.metricId==='aa_intelligence_index'?model.intelligence:state.metricId==='aa_coding_index'?model.coding:model.metrics?.[state.metricId];
        if(finite(value)){
          const fraction=additional?.unit==='fraction';
          const unit=fraction?'percent':state.metricId.endsWith('_index')?'Index points':'Source-native score';
          const receipt=receiptFor(model);
          if(additional){receipt.indexVersion=null;receipt.conditions=null;}
          add(model,index,fraction?value*100:value,'benchmark',unit,receipt,model.id,additional?null:cohort);
        }
        else result.excluded.push({modelId:model.id,reason:'Missing benchmark measurement'});
      }else{
        const x=workload?workloadMonthlyCost(model,workload):state.chart==='cost-intelligence'?model.priceBlended:state.chart==='task-cost'?model.aaTaskCost:state.chart==='total-cost'?model.aaEvaluationCost:model.outputSpeed;
        const y=customY?customY.values[model.id]:model.intelligence;
        if(nonnegative(x)&&finite(y))add(model,x,y,'model',customY?customY.unit:'AA Index points',receiptFor(model),model.id,cohort);
        else result.excluded.push({modelId:model.id,reason:customY&&nonnegative(x)?'No value on your axis for this record':workload?'Missing input or output token price':state.chart==='cost-intelligence'?'Missing price or intelligence':state.chart==='task-cost'||state.chart==='total-cost'?'Missing evaluation cost or intelligence':'Missing speed or intelligence'});
      }
    });
  }
  if(state.scale==='log'){
    const omitted=result.points.filter(point=>!(seriesLogCoordinate(point,result.kind)>0));
    if(omitted.length){
      // Keep scale='log' so positive measurements stay on a logarithmic axis; omitted
      // records stay in points for CSV, details and counts.
      result.omittedFromLog=omitted;
      result.scaleNotice=logOmissionNotice(logOmissions(omitted,result.kind),result.kind==='scatter'?result.xLabel:result.yLabel);
    }
  }
  // Dominance is a property of the measurements, not of the axis: compute it from every
  // compatible raw point so a zero-cost record still dominates on Log, where it is omitted.
  if(state.frontier&&result.kind==='scatter')result.frontierGroups=paretoFrontiers(result.points,result.higherXIsBetter?'max':'min');
  return result;
}
