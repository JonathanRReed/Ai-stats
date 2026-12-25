import {useEffect,useId,useMemo,useRef,useState,type CSSProperties,type ReactNode,type RefObject} from 'react';
import {labFamilyColor} from '../../lib/family-color';
import {providerIcon} from '../../lib/provider-icons';
import {pct,round3} from '../../lib/chart-responsive';
import {formatDay} from '../../lib/format-utils';
import {mergeTaskMetric,TASK_MERGE,TASK_METRICS,type MergedTaskRow,type TaskMetric,type TaskSourceKey} from '../../lib/task-sources';
import {formatRatio,formatTask,inView,leftOut,levelText,mergeRefusal,nextOrder,orderedRows,sourcesOf,readOrder,readTask,reporting,sourceName,sourceShort,taskCsv,taskScale,TASK_METRIC_LABELS,
 type DatedSource,type TaskData,type TaskRow,type TaskScale} from '../../lib/task-view';
import type {TaskViewOptions} from '../../lib/compare-view-options';
import {usePageData} from '../../lib/use-page-data';

type Props={url:string;read?:(url:string)=>Promise<Response>;options:TaskViewOptions;onOptions:(patch:Partial<TaskViewOptions>)=>void;csvRef:RefObject<(()=>string)|null>};
const FIRST_ROWS=30;
const day=(date:string|null)=>date?formatDay(date):'date not given';

/** Cost, time and tokens per task from each publisher: one source's numbers, several side by side, or merged into a ratio. */
export default function TaskSources({url,read,options,onOptions,csvRef}:Props){
 const {data,failed,retry}=usePageData<TaskData>(url,true,read);
 if(!data)return <div className="explorer-workspace task-workspace"><div className="chart-panel task-loading">{failed?
  <p className="explorer-warning" role="status">The per-task sources could not load. <button type="button" onClick={retry}>Retry</button></p>:<p role="status">Loading sources…</p>}</div></div>;
 return <Loaded data={data} options={options} onOptions={onOptions} csvRef={csvRef}/>;
}

function Loaded({data,options,onOptions,csvRef}:Omit<Props,'url'>&{data:TaskData}){
 const {metric,merged:wantsMerge,allModels}=options;
 const [query,setQuery]=useState('');const [every,setEvery]=useState(false);
 useEffect(()=>setEvery(false),[metric,options.sources,wantsMerge,allModels,query]);
 const sources=useMemo(()=>reporting(data.sources,options.sources,metric),[data,options.sources,metric]);
 const keys=useMemo(()=>sources.map(source=>source.key),[sources]);
 const merge=useMemo(()=>TASK_MERGE[metric]==='none'?{ranked:[],single:[],sources:[]}:mergeTaskMetric(data.entries,keys,metric),[data,keys,metric]);
 const canMerge=merge.sources.length>1,merging=wantsMerge&&canMerge;
 const refusal=mergeRefusal(data.sources,sources,merge.sources,metric);
 const order=readOrder(options.order,keys);
 const rowByKey=useMemo(()=>new Map(data.entries.map(row=>[row.key,row])),[data]);
 const measured=useMemo(()=>orderedRows(data.entries,keys,metric,order),[data,keys,metric,order.key,order.high]);
 // An older source may have run none of the leading models. Then there is only one list to show.
 const anyLead=measured.some(row=>row.lead),seen=(row:TaskRow)=>inView(row,query,allModels||!anyLead);
 // Two or more of the chosen sources measured these, so there is something to set side by side. The rest follow.
 const rows=measured.filter(seen),together=keys.length>1?rows.filter(row=>sourcesOf(row,keys,metric)>1):rows,alone=keys.length>1?rows.filter(row=>sourcesOf(row,keys,metric)===1):[];
 const ranked=merge.ranked.filter(row=>seen(rowByKey.get(row.key)!)),single=merge.single.filter(row=>seen(rowByKey.get(row.key)!));
 csvRef.current=()=>taskCsv(merging?[...ranked,...single].map(row=>rowByKey.get(row.key)!):[...together,...alone],merging?sources.filter(source=>merge.sources.includes(source.key)):sources,metric,merging?merge.ranked:[]);
 const total=merging?merge.ranked.length+merge.single.length:measured.length,shown=merging?ranked.length+single.length:rows.length;
 const toggle=(key:TaskSourceKey)=>{const chosen=new Set<string>(options.sources??data.sources.map(source=>source.key));
  if(!chosen.delete(key))chosen.add(key);
  const next=data.sources.map(source=>source.key).filter(item=>chosen.has(item));
  onOptions({sources:next.length===data.sources.length?null:next});};
 const limit=every?Infinity:FIRST_ROWS;
 return <div className="explorer-workspace task-workspace">
  <fieldset className="task-rail"><legend>Sources</legend>
   {data.sources.map(source=>{const reports=source.metrics.includes(metric);
    return <label key={source.key} className="task-source" data-off={reports?undefined:''}><input type="checkbox" disabled={!reports} checked={reports&&(!options.sources||options.sources.includes(source.key))} onChange={()=>toggle(source.key)}/>
     <span><b>{sourceName(source,metric)}</b><small>{reports?source.task:'Does not report '+TASK_METRIC_LABELS[metric].toLowerCase()}</small>
      {metric==='seconds'&&reports&&source.secondsNote?<small>{source.secondsNote}</small>:null}</span></label>;})}
  </fieldset>
  <div className="chart-panel">
   <h2 className="sr-only">{TASK_METRIC_LABELS[metric]} per task by source</h2>
   <div className="task-toolbar">
    <div className="scale-buttons task-measures" role="group" aria-label="Measure">{TASK_METRICS.map(item=><button type="button" key={item} aria-pressed={metric===item} onClick={()=>onOptions({metric:item})}>{TASK_METRIC_LABELS[item]}</button>)}</div>
    {canMerge?<div className="scale-buttons" role="group" aria-label="Show sources"><button type="button" aria-pressed={!merging} onClick={()=>onOptions({merged:false})}>Side by side</button>
     <button type="button" aria-pressed={merging} onClick={()=>onOptions({merged:true})}>Merged</button></div>:null}
    {anyLead?<div className="scale-buttons" role="group" aria-label="Models"><button type="button" aria-pressed={!allModels} onClick={()=>onOptions({allModels:false})}>Leading</button>
     <button type="button" aria-pressed={allModels} onClick={()=>onOptions({allModels:true})}>All {total}</button></div>:null}
    <input type="search" aria-label="Find a model" placeholder="Find a model" value={query} onChange={event=>setQuery(event.target.value)}/>
   </div>
   <div className="task-notes">
    {refusal?<p>{refusal}</p>:null}
    {merging?<p>1× is the middle model among those measured by two or more sources.</p>:null}
    {merging&&TASK_MERGE[metric]==='rough'?<p>These sources often disagree, so treat this as rough.</p>:null}
    {merging&&leftOut(sources,merge.sources)?<p>{leftOut(sources,merge.sources)}</p>:null}
   </div>
   <p className="sr-only" role="status">{query?shown+' found':''}</p>
   {!sources.length?<p className="task-empty">Choose a source that reports {TASK_METRIC_LABELS[metric].toLowerCase()}.</p>:
    !shown?<p className="task-empty">No model here is named “{query}”.</p>:
    merging?<Merged metric={metric} rowByKey={rowByKey} sources={sources} ranked={ranked} single={single} all={merge} limit={limit} rankOf={TASK_MERGE[metric]==='ranked'}/>:
    <Measured metric={metric} sources={sources} rows={together.slice(0,limit)} apart={alone.slice(0,Math.max(0,limit-together.length))} every={measured} order={order} onOrder={key=>onOptions({order:nextOrder(order,key)})}/>}
   {shown>limit?<button type="button" className="task-more" onClick={()=>setEvery(true)}>Show all {shown}</button>:null}
   <div className="source-strip"><span>Source: {sources.map((source,index)=><span key={source.key}>{index?', ':''}<a href={source.url} target="_blank" rel="noreferrer">{source.label}</a> {day(source.measuredAt)}</span>)}</span></div>
  </div>
 </div>;
}

function Name({row}:{row:TaskRow}){
 const mark=providerIcon(row.provider,row.name);
 return <span className="task-name">{mark?<img className={'lab-mark'+(mark.mono?' is-mono':'')} src={mark.src} alt="" width="14" height="14"/>:<i style={{background:labFamilyColor(row.name,row.provider)}} aria-hidden="true"/>}
  <span><b>{row.name}</b> <small>{levelText(row.level)}</small></span></span>;
}
/** Tick lines as one background, so a row costs no extra elements. `mark` is drawn stronger. */
const gridOf=(scale:TaskScale,mark?:number)=>scale.ticks.map(tick=>{const ink=`var(${tick.value===mark?'--ink-2':'--line-0'})`;return `linear-gradient(${ink},${ink}) ${pct(tick.at)} 0/1px 100% no-repeat`;}).join(',');
function Axis({scale,write}:{scale:TaskScale;write:(value:number)=>string}){
 return <span className="task-axis" aria-hidden="true">{scale.ticks.map(tick=><span key={tick.value} style={{left:pct(tick.at)}}>{write(tick.value)}</span>)}</span>;
}
/** Axis words are round, so they drop the decimals a measured value keeps. */
const axisWord=(value:number,metric:TaskMetric)=>metric==='cost'?'$'+(value>=1000?value/1000+'k':value):metric==='seconds'?value<60?value+' s':value<3600?value/60+' min':value/3600+' h':
 value>=1e9?value/1e9+'B':value>=1e6?value/1e6+'M':value>=1e3?value/1e3+'k':String(value);

function Measured({metric,sources,rows,apart,every,order,onOrder}:{metric:TaskMetric;sources:DatedSource[];rows:TaskRow[];apart:TaskRow[];every:TaskRow[];order:{key:string;high:boolean};onOrder:(key:string)=>void}){
 // Every source has a scale of its own, taken from all its models, so a dot stays put when the list is filtered.
 const scales=useMemo(()=>new Map(sources.map(source=>[source.key,taskScale(every.flatMap(row=>readTask(row,source.key,metric)??[]),metric)])),[sources,every,metric]);
 const only=sources.length===1;
 const line=(row:TaskRow)=><div role="row" className="task-row" key={row.key} data-family={row.name}><span role="rowheader"><Name row={row}/></span>
   {sources.map(source=>{const value=readTask(row,source.key,metric),scale=scales.get(source.key)!;
    return <span role="cell" key={source.key} className="task-cell">{value===undefined?<span className="task-none"><span aria-hidden="true">–</span><span className="sr-only">not measured</span></span>:<>
     <span className="task-lane" aria-hidden="true" style={{'--grid':gridOf(scale)} as CSSProperties}><i style={{left:pct(scale.at(value)),background:labFamilyColor(row.name,row.provider)}}/></span>
     <span className="task-value">{formatTask(value,metric)}</span></>}</span>;})}</div>;
 return <div className={'task-table'+(only?' is-one':' is-several')} role="table" aria-label={TASK_METRIC_LABELS[metric]+' per task'} style={{'--columns':sources.length} as CSSProperties}>
  <div role="row" className="task-head"><span role="columnheader">Model</span>{sources.map(source=>{const on=order.key===source.key,scale=scales.get(source.key)!;
   return <span role="columnheader" key={source.key} aria-sort={on?order.high?'descending':'ascending':'none'}>
    <button type="button" title={sourceName(source,metric)} aria-label={sourceName(source,metric)} onClick={()=>onOrder(source.key)}><span className="task-long">{sourceName(source,metric)}</span><span className="task-short">{sourceShort(source.key,metric)}</span>
     <span aria-hidden="true">{on?order.high?' ↓':' ↑':''}</span></button>
    <Axis scale={only?scale:{...scale,ticks:scale.ticks.length>1?[scale.ticks[0],scale.ticks.at(-1)!]:scale.ticks}} write={value=>axisWord(value,metric)}/></span>;})}</div>
  {rows.map(line)}
  {apart.length?<>{rows.length?<div role="row" className="task-head task-apart"><span role="columnheader">Measured by 1 source</span></div>:null}{apart.map(line)}</>:null}
 </div>;
}

function Merged({metric,sources,ranked,single,all,limit,rankOf,rowByKey}:{metric:TaskMetric;sources:DatedSource[];ranked:MergedTaskRow[];single:MergedTaskRow[];
 all:{ranked:MergedTaskRow[];single:MergedTaskRow[]};limit:number;rankOf:boolean;rowByKey:Map<string,TaskRow>}){
 const id=useId();
 const [pointed,setPointed]=useState<string|null>(null);const [pinned,setPinned]=useState<string|null>(null);
 const table=useRef<HTMLDivElement>(null);
 const scale=useMemo(()=>taskScale([...all.ranked,...all.single].flatMap(row=>[row.low,row.high]),'ratio'),[all]);
 const ranks=useMemo(()=>new Map(all.ranked.map((row,index)=>[row.key,index+1])),[all]);
 const names=new Map(sources.map(source=>[source.key,source]));
 const first=ranked.slice(0,limit),apart=single.slice(0,Math.max(0,limit-ranked.length)),keys=[...first,...apart].map(row=>row.key);
 const [stop,setStop]=useState<string|null>(null);
 const tabStop=stop&&keys.includes(stop)?stop:keys[0];
 const open=pointed??pinned;
 useEffect(()=>{const press=(event:PointerEvent)=>{if(event.target instanceof Node&&!table.current?.contains(event.target))setPinned(null);};
  document.addEventListener('pointerdown',press);return()=>document.removeEventListener('pointerdown',press);},[]);
 // A tapped row near the bottom of the screen brings its numbers up with it.
 useEffect(()=>{if(pinned)table.current?.querySelector('.task-reading')?.scrollIntoView({block:'nearest'});},[pinned]);
 const move=(event:React.KeyboardEvent<HTMLButtonElement>,key:string)=>{
  if(event.key==='Escape'){setPointed(null);setPinned(null);return;}
  const at=keys.indexOf(key),to=event.key==='ArrowDown'?at+1:event.key==='ArrowUp'?at-1:event.key==='Home'?0:event.key==='End'?keys.length-1:null;
  if(to===null)return;
  event.preventDefault();
  table.current?.querySelectorAll<HTMLButtonElement>('.task-row button')[Math.max(0,Math.min(keys.length-1,to))]?.focus();
 };
 const line=(row:MergedTaskRow):ReactNode=>{const entry=rowByKey.get(row.key)!,color=labFamilyColor(entry.name,entry.provider),alone=row.sources.length===1;
  const count=row.sources.length+(alone?' source':' sources');
  const said=row.sources.map(part=>sourceName(names.get(part.key)!,metric)+' '+formatTask(part.value,metric)).join(', ');
  return <div role="row" className="task-row" key={row.key} data-family={entry.name} data-open={open===row.key?'':undefined} onPointerEnter={event=>{if(event.pointerType==='mouse')setPointed(row.key);}} onPointerLeave={()=>setPointed(null)}>
   {rankOf?<span role="cell" className="task-rank">{alone?'':ranks.get(row.key)}</span>:null}
   <span role="rowheader"><button type="button" tabIndex={row.key===tabStop?0:-1} aria-expanded={open===row.key} aria-controls={open===row.key?id:undefined}
     aria-label={`${entry.name}, ${levelText(row.level)}: ${formatRatio(row.ratio)} a typical model${alone?'':`, from ${formatRatio(row.low)} to ${formatRatio(row.high)}`}. ${count}: ${said}`}
     onFocus={event=>{setStop(row.key);if(event.currentTarget.matches(':focus-visible'))setPointed(row.key);}} onBlur={()=>setPointed(null)}
     onClick={()=>{setPinned(pinned===row.key?null:row.key);setPointed(null);}} onKeyDown={event=>move(event,row.key)}><Name row={entry}/></button></span>
   <span role="cell" className="task-lane" style={{'--grid':gridOf(scale,1)} as CSSProperties}>
    {alone?null:<b style={{left:pct(scale.at(row.low)),width:pct(round3(scale.at(row.high)-scale.at(row.low))),background:color}}/>}
    <i className={alone?'is-alone':undefined} style={{left:pct(scale.at(row.ratio)),background:alone?undefined:color,color}}/></span>
   <span role="cell" className="task-value">{formatRatio(row.ratio)}</span>
   <span role="cell" className="task-count">{count}</span>
   {open===row.key?<span className="task-reading" id={id} role="cell"><b>{formatRatio(row.ratio)} a typical model</b>{alone?null:<small>{formatRatio(row.low)} to {formatRatio(row.high)}</small>}
    {sources.flatMap(source=>row.sources.filter(part=>part.key===source.key)).map(part=>{const source=names.get(part.key)!;return <span key={part.key}><span>{sourceName(source,metric)}<small>{day(source.measuredAt)}</small></span><span>{formatTask(part.value,metric)}</span><span>{formatRatio(part.ratio)}</span></span>;})}</span>:null}
  </div>;};
 const head=(title:string,axis:boolean)=><div role="row" className="task-head">{rankOf?<span role="columnheader"><span className="sr-only">Rank</span></span>:null}<span role="columnheader">{title}</span>
  <span role="columnheader"><span className="sr-only">Against a typical model</span>{axis?<Axis scale={scale} write={value=>value===1?'1× typical':value+'×'}/>:null}</span><span role="columnheader"><span className="sr-only">Ratio</span></span><span role="columnheader"><span className="sr-only">Sources</span></span></div>;
 return <div ref={table} className={'task-table is-merged'+(rankOf?' has-rank':'')} role="table" aria-label={TASK_METRIC_LABELS[metric]+' per task against a typical model'}>
  {first.length?<>{head('Model',true)}{first.map(line)}</>:null}
  {apart.length?<>{head('Measured by 1 source',!first.length)}{apart.map(line)}</>:null}
 </div>;
}
