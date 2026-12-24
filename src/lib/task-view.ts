/** What the "Per task by source" view shows, worked out from plain rows. Pure, so the view and the CSV agree. */
import {formatDuration,formatTokens,formatUsd} from './measure-format';
import {TASK_MERGE,type MergedTaskRow,type TaskEntry,type TaskMetric,type TaskSource,type TaskSourceKey} from './task-sources';

/** `lead` marks the models Explore opens on: the Pareto line and each leading line's newest model. */
export type TaskRow=TaskEntry&{provider:string|null;lead:boolean};
export type DatedSource=TaskSource&{measuredAt:string|null};
export type TaskData={entries:TaskRow[];sources:DatedSource[]};

export const TASK_METRIC_LABELS:Record<TaskMetric,string>={cost:'Cost',seconds:'Time',outputTokens:'Output tokens',totalTokens:'Total tokens'};
export const formatTask=(value:number,metric:TaskMetric)=>metric==='cost'?formatUsd(value):metric==='seconds'?formatDuration(value):formatTokens(value);
/** 0.043×, 0.30×, 2.1×, 12×: two figures, which is as much as five different test suites can support. */
export const formatRatio=(value:number)=>(value>=10?String(Math.round(value)):value>=1?value.toFixed(1):value.toPrecision(2))+'×';
/** A publisher that states no level is said to state none. */
export const levelText=(level:string|null)=>level===null?'level not stated':level==='none'?'non-reasoning':level==='xhigh'?'extra high':level;
/** AA's cost is what its API runs cost, so the name says so next to every one of them. */
export const sourceName=(source:Pick<TaskSource,'key'|'label'>,metric:TaskMetric)=>source.key==='artificial-analysis'&&metric==='cost'?source.label+' API':source.label;
const SHORT:Record<TaskSourceKey,string>={'artificial-analysis':'AA','terminal-bench':'Terminal','deepswe':'DeepSWE','vals-finance-agent':'Finance','vals-vibe-code':'Vibe Code'};
export const sourceShort=(key:TaskSourceKey,metric:TaskMetric)=>SHORT[key]+(key==='artificial-analysis'&&metric==='cost'?' API':'');
const list=(names:string[])=>names.length<2?names.join(''):names.slice(0,-1).join(', ')+' and '+names.at(-1);

/** The chosen sources that report this measure, in their fixed order. Null means every source. */
export const reporting=(sources:DatedSource[],chosen:string[]|null,metric:TaskMetric)=>
 sources.filter(source=>source.metrics.includes(metric)&&(!chosen||chosen.includes(source.key)));
export const readTask=(entry:TaskEntry,source:TaskSourceKey,metric:TaskMetric)=>entry.values[source]?.[metric];

/** Why there is no merged view, or null when there is one. One source has nothing to merge, so it says nothing. */
export function mergeRefusal(sources:DatedSource[],chosen:DatedSource[],joined:TaskSourceKey[],metric:TaskMetric):string|null{
 if(TASK_MERGE[metric]==='none'){
  const names=sources.filter(source=>source.metrics.includes(metric)).map(source=>source.label);
  return `Only ${list(names)} report ${TASK_METRIC_LABELS[metric].toLowerCase()}, and they share too few models to merge.`;
 }
 return chosen.length>1&&joined.length<2?`${list(chosen.map(source=>source.label))} share too few models to merge.`:null;
}
export function leftOut(chosen:DatedSource[],joined:TaskSourceKey[]):string|null{
 const names=chosen.filter(source=>!joined.includes(source.key)).map(source=>source.label);
 return names.length?`${list(names)} ${names.length>1?'share':'shares'} too few models with the others, so the merge leaves ${names.length>1?'them':'it'} out.`:null;
}

export type TaskOrder={key:string;high:boolean};
/** "deepswe" is lowest first, "-deepswe" is highest first. An order for a column that is not shown falls back to the first one. */
export function readOrder(order:string|null,columns:string[]):TaskOrder{
 const key=order?.replace(/^-/,'')??'';
 return columns.includes(key)?{key,high:order!.startsWith('-')}:{key:columns[0]??'',high:false};
}
export const nextOrder=(current:TaskOrder,key:string)=>current.key===key&&!current.high?'-'+key:key;

/** Rows any shown source measured, by one source's value. A model that source did not measure goes last either way. */
export function orderedRows<T extends TaskEntry>(entries:T[],sources:TaskSourceKey[],metric:TaskMetric,order:TaskOrder):T[]{
 const read=(entry:T)=>readTask(entry,order.key as TaskSourceKey,metric);
 return entries.filter(entry=>sources.some(source=>readTask(entry,source,metric)!==undefined)).sort((a,b)=>{
  const left=read(a),right=read(b);
  if(left===undefined||right===undefined)return left===right?a.key.localeCompare(b.key):left===undefined?1:-1;
  return (order.high?right-left:left-right)||a.key.localeCompare(b.key);
 });
}

/** How many of these sources measured this model at this level. */
export const sourcesOf=(entry:TaskEntry,sources:TaskSourceKey[],metric:TaskMetric)=>sources.filter(source=>readTask(entry,source,metric)!==undefined).length;

export type TaskScale={at:(value:number)=>number;ticks:Array<{value:number;at:number}>};
const TIME_TICKS=[1,10,60,600,3600,36000,360000];
/** A log scale from 0 to 1 that holds every value, with a little room at each end so no mark is cut. */
export function taskScale(values:number[],metric:TaskMetric|'ratio'):TaskScale{
 const logs=values.filter(value=>value>0).map(Math.log10);
 if(metric==='ratio')logs.push(0);
 if(!logs.length)return {at:()=>0,ticks:[]};
 const least=Math.min(...logs),most=Math.max(...logs),room=Math.max((most-least)*.04,.05);
 const low=least-room,span=most+room-low;
 const at=(value:number)=>(Math.log10(value)-low)/span;
 const powers=Array.from({length:Math.ceil(low+span)-Math.floor(low)+1},(_,index)=>10**(Math.floor(low)+index));
 const inside=(candidates:number[])=>candidates.map(value=>({value,at:at(value)})).filter(tick=>tick.at>=0&&tick.at<=1);
 const tens=inside(metric==='seconds'?TIME_TICKS:powers);
 return {at,ticks:tens.length>1?tens:inside(powers.flatMap(power=>[power,power*2,power*5]))};
}

const plain=(text:string)=>text.toLowerCase().replace(/[^a-z0-9]/g,'');
export const matchesName=(row:{name:string},query:string)=>plain(row.name).includes(plain(query));
/** A search looks through every model. Without one, only the leading models show until all are asked for. */
export const inView=(row:TaskRow,query:string,all:boolean)=>query.trim()?matchesName(row,query):all||row.lead;

const UNITS:Record<TaskMetric,string>={cost:'USD per task',seconds:'seconds per task',outputTokens:'output tokens per task',totalTokens:'total tokens per task'};
const cell=(value:string|number)=>typeof value==='number'?String(value):'"'+(/^\s*[=+@-]/.test(value)?"'":'')+value.replaceAll('"','""')+'"';
/** One line per model, level and source, with the publisher's number untouched. The merged ratio comes along when it is shown. */
export function taskCsv(rows:TaskEntry[],sources:DatedSource[],metric:TaskMetric,merged:MergedTaskRow[]=[]):string{
 const ratios=new Map(merged.map(row=>[row.key,row]));
 const lines:Array<Array<string|number>>=[['Model','Level','Measure','Value','Source','Task','Measured','Source URL','Note',...(merged.length?['Merged ratio','Lowest ratio','Highest ratio','Sources merged']:[])]];
 for(const row of rows)for(const source of sources){
  const value=readTask(row,source.key,metric);
  if(value===undefined)continue;
  const ratio=ratios.get(row.key);
  lines.push([row.name,levelText(row.level),UNITS[metric],value,sourceName(source,metric),source.task,source.measuredAt?.slice(0,10)??'',source.url,metric==='seconds'?source.secondsNote??'':'',
   ...(merged.length?ratio?[ratio.ratio,ratio.low,ratio.high,ratio.sources.length]:['','','','']:[])]);
 }
 return lines.map(line=>line.map(cell).join(',')).join('\r\n')+'\r\n';
}
