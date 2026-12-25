import {useLayoutEffect,useMemo,useRef,useState} from 'react';
import {flushSync} from 'react-dom';
import {buildUsageSeries,buildUsageSummary,tokenWords,unpackUsageSnapshot,usageModels,usageMovers,usageKeyboardIndex,USAGE_PLOTTED,type UsageName,type UsageRow,type UsageSummary} from '../lib/openrouter-usage';
import {usageLabColors} from '../lib/usage-colors';
import {labFromOpenRouterSlug,providerIcon} from '../lib/provider-icons';
import '../styles/compare-explorer.css';
import {usePageData} from '../lib/use-page-data';
import {drawn,keepChoice,keptChoice,takeOver} from '../lib/kept-choice';
import {pct} from '../lib/chart-responsive';
type Props={packed:string|null;models?:string[];names?:Record<string,UsageName>;historyUrl?:string;receipt?:{fetchedAt:string;publishedAt:string;status:string}|null};
const isRest=(key:string)=>key==='unselected'||key==='other';
const restLabel=(key:string)=>key==='other'?'Outside the daily top 50':'Other ranked models';
const compactFmt=new Intl.NumberFormat('en-US',{notation:'compact',maximumFractionDigits:1});
const compact=(value:number|bigint)=>compactFmt.format(value);
const monthDayFmt=new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',timeZone:'UTC'});
const monthDay=(iso:string)=>monthDayFmt.format(new Date(iso+'T00:00:00Z'));
const dayFmt=new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',year:'numeric',timeZone:'UTC'});
const day=(iso:string)=>dayFmt.format(new Date(iso));
const percent=(value:number)=>value.toFixed(value<1?2:1)+'%';
const windowLine=(summary:UsageSummary)=>{
 const gaps=summary.days-summary.daysWithData;
 return [summary.daysWithData?tokenWords(summary.tokens)+' tokens':null,
  summary.days===summary.requestedDays?`${monthDay(summary.windowStart)} to ${monthDay(summary.windowEnd)} (UTC)`:`${summary.days} of ${summary.requestedDays} days, from ${monthDay(summary.snapshotStart)} (UTC)`,
  gaps>0?`${gaps} ${gaps===1?'day has':'days have'} no data`:null].filter(Boolean).join(', ');
};
/** A change in share, in points; the headings carry the unit. A model outside the top 50 on one end day has a least change, never an exact one. */
const points=(pp:number,atLeast=false)=>{const text=Math.abs(pp).toFixed(1);return (text==='0.0'?'':pp>0?'+':'−')+text+(atLeast?' or more':'');};
/** Daily share as bars on the row's own scale. An empty place is a day outside the top 50 or without data. */
const Trend=({daily}:{daily:Array<number|null>})=>{
 const top=Math.max(...daily.map(value=>value??0))||1;
 const bars=daily.map((value,index)=>value===null?'':`M${index+.1} 20V${(20-Math.max(1,value/top*20)).toFixed(1)}h.8V20z`).join('');
 return <svg className="usage-trend" viewBox={`0 0 ${daily.length} 20`} preserveAspectRatio="none" aria-hidden="true"><path d={bars}/></svg>;
};
export default function OpenRouterUsage({packed,models:initialModels,names={},historyUrl,receipt}:Props){
 const [requestedDays,setRequestedDays]=useState(30),[mode,setMode]=useState('share');
 const [allRows,setAllRows]=useState(false);
 const [historyRequested,setHistoryRequested]=useState(false);
 const {data:history,failed,retry}=usePageData<UsageRow[]>(historyUrl,historyRequested);
 const recent=useMemo(()=>packed?unpackUsageSnapshot(packed):null,[packed]);
 const models=useMemo(()=>initialModels??(recent?usageModels(recent):[]),[initialModels,recent]);
 const snapshot=useMemo(()=>recent&&history?{...recent,rows:[...history,...recent.rows]}:recent,[recent,history]);
 const needsHistory=requestedDays===90&&Boolean(historyUrl)&&!history;
 const [shortWindow,setShortWindow]=useState(30);
 const windowDays=needsHistory?shortWindow:requestedDays;
 const chooseWindow=(days:number)=>{
  setRequestedDays(days);
  if(days===90){setHistoryRequested(true);if(failed)retry();}
  else setShortWindow(days);
 };
 /** The page opens on the defaults and holds this block until a choice kept from before a reload or Back is drawn. */
 const frame=useRef<HTMLElement>(null),[restored,setRestored]=useState(false),[held,setHeld]=useState(false);
 useLayoutEffect(()=>{
  // At once, because paper shows what is on the page right after "beforeprint".
  setHeld(takeOver(frame.current,()=>flushSync(()=>setHeld(false))));
  const days=keptChoice('usage-days',['7','90']);
  if(days)chooseWindow(Number(days));
  if(keptChoice('usage-measure',['volume']))setMode('volume');
  setRestored(true);
 },[]);
 const ready=restored&&(!needsHistory||failed);
 useLayoutEffect(()=>{if(ready)drawn(frame.current);},[ready]);
 /** The window the chart shows, or the one it waits for while the block holds the drawing back. */
 const pressedDays=held&&!ready?requestedDays:windowDays;
 /** Null until a model is picked: the chart then plots the window's most used models, whichever window it is. */
 const [picked,setPicked]=useState<string[]|null>(null),[search,setSearch]=useState('');
 const [activeDate,setActiveDate]=useState(snapshot?.endDate??'');
 const dayRefs=useRef<Array<SVGGElement|null>>([]);
 const summary=useMemo(()=>snapshot?buildUsageSummary(snapshot,windowDays,Infinity):null,[snapshot,windowDays]);
 const selected=useMemo(()=>picked??summary?.rows.slice(0,USAGE_PLOTTED).map(row=>row.key)??[],[picked,summary]);
 const movers=useMemo(()=>summary?usageMovers(summary.rows):null,[summary]);
 const series=useMemo(()=>snapshot?buildUsageSeries(snapshot,windowDays,selected,mode,models):null,[snapshot,windowDays,selected,mode,models]);
 const keys=useMemo(()=>series?[...series.selectedModels,'unselected','other']:[],[series]);
 const palette=useMemo(()=>series?usageLabColors(series.selectedModels):new Map<string,string>(),[series]);
 const ceiling=useMemo(()=>!series||mode==='share'?100:Math.max(1,...series.days.map(item=>Number(item.totalTokens??0))),[series,mode]);
 const matches=useMemo(()=>{const q=search.trim().toLowerCase();return q?models.filter(key=>`${key} ${names[key]?.lab??''} ${names[key]?.name??''}`.toLowerCase().includes(q)):models;},[models,names,search]);
 const exactTableRows=useMemo(()=>series?series.days.map(item=>{
  const byKey=new Map(item.parts.map(part=>[part.key,part]));
  return <tr key={item.date}><th scope="row">{item.date}</th>{keys.map(key=>{const part=byKey.get(key);return <td key={key}>{!item.available?'No data':part?.tokens??'Not in daily top 50'}</td>;})}<td>{item.totalTokens??'No data'}</td></tr>;
 }):null,[series,keys]);
 if(!snapshot||!series||!summary||!movers)return <section className="usage-module usage-unavailable" aria-label="OpenRouter traffic">
  <h2>OpenRouter usage</h2><p>Usage history is not available yet.</p></section>;
 const color=(key:string)=>palette.get(key)??'var(--ink-3)';
 /** The lab's mark, or its name where there is no mark, and the model's name. An id with no certain match shows as it is. */
 const modelName=(key:string)=>{
  const known=names[key],lab=labFromOpenRouterSlug(key),mark=lab?providerIcon(lab.replace(/[-_]/g,' ')):null;
  return <>{mark?<img className={'usage-lab-mark'+(mark.mono?' is-mono':'')} src={mark.src} alt="" width="14" height="14" loading="lazy" decoding="async"/>:null}
   <span title={key}>{known?.name??key}{known&&!mark&&!known.name.startsWith(known.lab)?<small> {known.lab}</small>:null}</span></>;
 };
 const selectedIndex=series.days.findIndex(item=>item.date===activeDate);
 const activeIndex=selectedIndex<0?series.days.length-1:selectedIndex;
 const active=series.days[activeIndex];
 const rankedParts=[...(active?.parts??[])].sort((a,b)=>{
  if(isRest(a.key)!==isRest(b.key))return isRest(a.key)?1:-1;
  if(isRest(a.key))return a.key===b.key?0:a.key==='unselected'?-1:1;
  if(a.tokens===null||b.tokens===null)return a.tokens===b.tokens?a.key.localeCompare(b.key):a.tokens===null?1:-1;
  const left=BigInt(a.tokens),right=BigInt(b.tokens);return left===right?a.key.localeCompare(b.key):left>right?-1:1;
 });
 const inspectorParts=active?.available?rankedParts:keys.map(key=>({key,tokens:null,value:null}));
 // Days are equal columns of the plot box (openrouter-usage.css), placed in percentages so the drawing holds at any width.
 const columns=Math.max(1,series.days.length),column=(index:number)=>pct(index/columns);
 const filtered=matches.slice(0,30),atLimit=selected.length>=USAGE_PLOTTED,full=atLimit&&picked!==null;
 const moverList=(title:string,moves:typeof movers.rising)=>moves.length?<div><h3>{title}, in points since {monthDay(summary.firstDataDay!)}</h3><ul>{moves.map(move=><li key={move.key}>
  <i aria-hidden="true" data-plotted={selected.includes(move.key)||undefined} style={selected.includes(move.key)?{background:color(move.key)}:undefined}/>{modelName(move.key)}<b>{points(move.pp,move.atLeast)}</b></li>)}</ul></div>:null;
 const inspect=(index:number)=>{setActiveDate(series.days[index].date);dayRefs.current[index]?.focus();};
 /** Before anything is picked, a new model takes the place of the least used one. After that, a full chart waits for a removal. */
 const toggle=(key:string)=>setPicked(selected.includes(key)?selected.filter(value=>value!==key):full?selected:[...(atLimit?selected.slice(0,-1):selected),key]);
 return <section ref={frame} className="usage-module" aria-labelledby="usage-title">
  <header className="usage-heading"><div><h2 id="usage-title">OpenRouter usage</h2></div>
   <div className="usage-controls">
    <div role="group" aria-label="Usage window">{[7,30,90].map(days=><button type="button" key={days} aria-pressed={days===pressedDays} onClick={()=>{setHeld(false);keepChoice('usage-days',String(days),'30');chooseWindow(days);}}>{days} days</button>)}</div>
    <div role="group" aria-label="Usage measure">{[['share','Share'],['volume','Token volume']].map(([key,name])=><button type="button" key={key} aria-pressed={key===mode} onClick={()=>{keepChoice('usage-measure',key,'share');setMode(key);}}>{name}</button>)}</div>
   </div>
  </header>
  <div className="usage-settings">
   <details><summary>Choose models ({series.selectedModels.length} of {USAGE_PLOTTED})</summary>
    <label>Find a model<input type="search" value={search} onChange={event=>setSearch(event.target.value)} placeholder="Model or provider" /></label>
    <div className="usage-selection-actions"><button type="button" onClick={()=>setPicked(null)}>Most used</button><button type="button" onClick={()=>setPicked([])}>Clear</button></div>
    <div className="usage-model-list">{filtered.map(key=><label key={key}><input type="checkbox" checked={selected.includes(key)} disabled={!selected.includes(key)&&full} onChange={()=>toggle(key)} /><span>{names[key]?.name??key}{names[key]?<small>{key}</small>:null}</span></label>)}</div>
    {!matches.length?<p>No model matches “{search.trim()}”.</p>:matches.length>filtered.length?<p>Showing {filtered.length} of {matches.length} matches.</p>:null}
   </details>
   <p>{windowLine(summary)}{needsHistory&&failed?<span role="status"> History could not load. Select 90 days to retry.</span>:null}</p>
  </div>
  {receipt&&receipt.status!=='healthy'?<p className="usage-warning" role="status">{receipt.status==='failed'?'The latest refresh failed.':'The refresh is overdue.'} Showing the last successful snapshot.</p>:null}
  {movers.rising.length||movers.falling.length?<div className="usage-movers">{moverList('Rising',movers.rising)}{moverList('Falling',movers.falling)}</div>:null}
  <div className="usage-visualization">
  <div className="usage-chart-scroll" data-chart-frame>
   <div className="usage-canvas" data-chart-canvas><div className="usage-plot">
   <svg role="group" aria-label={mode==='share'?'Share of all reported OpenRouter traffic by day':'OpenRouter token volume by day'}>
    <title>OpenRouter daily token usage</title>
    {[0,.25,.5,.75,1].map(ratio=><g key={ratio}><line x1="0" x2="100%" y1={pct(1-ratio)} y2={pct(1-ratio)} className="usage-grid"/>
     <text x="0" dx="-10" y={pct(1-ratio)} dy="4" textAnchor="end">{mode==='share'?ratio*100+'%':compact(ceiling*ratio)}</text></g>)}
    {series.days.map((day,index)=>{
     let stack=1;
     return <g key={day.date} ref={node=>{dayRefs.current[index]=node;}} role="button" tabIndex={index===activeIndex?0:-1} aria-pressed={index===activeIndex}
      aria-label={day.date+': '+(day.available?day.totalTokens+' total tokens':'No data')}
      onFocus={()=>setActiveDate(day.date)} onPointerEnter={event=>{if(event.pointerType==='mouse'&&!event.currentTarget.ownerSVGElement?.contains(document.activeElement))setActiveDate(day.date);}} onClick={()=>setActiveDate(day.date)}
      onKeyDown={event=>{const target=usageKeyboardIndex(event.key,index,series.days.length);
       if(target!==null){event.preventDefault();inspect(target);}}}>
      <title>{day.date+': '+(day.available?day.totalTokens+' tokens':'No data')}</title>
      <svg x={column(index)} width={pct(1/columns)} overflow="visible">
       {day.available?day.parts.map(part=>{const h=part.value===null?0:Math.max(0,part.value/ceiling);stack-=h;
        return <rect key={part.key} className="usage-day" x="1" y={pct(stack)} height={pct(h)} style={{fill:color(part.key)}} pointerEvents="none"/>;}):
        <line x1="50%" x2="50%" y1="0" y2="100%" transform="translate(1 0)" className="usage-gap" />}
       <rect x="0" width="100%" y="0" height="100%" className={active?.date===day.date?'usage-day-hit active':'usage-day-hit'} />
      </svg>
     </g>;
    })}
    {[0,Math.floor((series.days.length-1)/2),series.days.length-1].filter((value,index,array)=>array.indexOf(value)===index).map(index=><text key={index} x={pct((index+.5)/columns)} y="100%" dy="26" textAnchor="middle">{series.days[index]?monthDay(series.days[index].date):null}</text>)}
   </svg>
   </div></div>
  </div>
  <aside className="usage-inspector" aria-label="Usage on selected day" aria-live="polite">
   <header><div className="usage-day-controls">
    <button type="button" aria-label="Previous day" disabled={activeIndex<=0} onClick={()=>setActiveDate(series.days[activeIndex-1].date)}>‹</button>
    <time dateTime={active?.date}>{active?day(active.date):null}</time>
    <button type="button" aria-label="Next day" disabled={activeIndex>=series.days.length-1} onClick={()=>setActiveDate(series.days[activeIndex+1].date)}>›</button>
   </div><span title={active?.totalTokens??undefined}>{active?.available?tokenWords(BigInt(active.totalTokens!))+' tokens':'No data for this UTC day'}</span></header>
   {active?<dl>{inspectorParts.map(part=><div key={part.key} className={isRest(part.key)?'usage-aggregate':''}>
    <dt><i aria-hidden="true" style={{background:color(part.key)}}/>{isRest(part.key)?<span>{restLabel(part.key)}</span>:modelName(part.key)}</dt>
    <dd title={!active.available?'No daily snapshot was reported':part.tokens===null?'Individual traffic is unknown':part.tokens+' tokens'}>{!active.available?'No data':part.tokens===null?'Not ranked':mode==='share'?(part.value===null?'No traffic':part.value.toFixed(2)+'%'):compact(BigInt(part.tokens))}</dd>
   </div>)}</dl>:null}
  </aside>
  </div>
  {summary.daysWithData>0&&summary.outsideShare!==null?<section className="usage-ranked" aria-labelledby="usage-ranked-title">
   <h3 id="usage-ranked-title" className="sr-only">Share by model</h3>
   {full?<p role="status">Eight models plotted. Remove one to plot another.</p>:null}
   <div className="usage-ranked-scroll" role="region" aria-label="Share by model" tabIndex={0}><table>
    <thead><tr><th scope="col">Model</th><th scope="col">Trend</th><th scope="col">{monthDay(summary.lastDataDay!)}</th><th scope="col">Average when ranked</th><th scope="col">Points since {monthDay(summary.firstDataDay!)}</th></tr></thead>
    <tbody>{(allRows?summary.rows:summary.rows.slice(0,USAGE_PLOTTED+2)).map(row=>{const change=row.changePp??row.changeAtLeastPp,plotted=selected.includes(row.key);return <tr key={row.key}>
     <th scope="row"><button type="button" className="usage-ranked-model" aria-pressed={plotted}
      aria-label={`Plot ${names[row.key]?.name??row.key}`} disabled={!plotted&&full} onClick={()=>toggle(row.key)}><i aria-hidden="true" style={plotted?{background:color(row.key)}:undefined}/>{modelName(row.key)}</button></th>
     <td title={`Ranked ${row.daysRanked} of ${summary.daysWithData} days`}><Trend daily={row.daily}/></td><td>{row.lastShare===null?'Not ranked':percent(row.lastShare)}</td><td>{percent(row.averageShare)}</td><td>{change===null?'–':points(change,row.changePp===null)}</td></tr>;})}</tbody>
   </table></div>
   {summary.rows.length>USAGE_PLOTTED+2?<button type="button" className="usage-ranked-more" aria-expanded={allRows} onClick={()=>setAllRows(!allRows)}>{allRows?'Show fewer':`Show all ${summary.rows.length}`}</button>:null}
   <p>A model's share is unknown on days outside the top 50. Providers count tokens differently. <a href="/about#usage-share">How share is measured</a>.</p>
  </section>:null}
  <details className="usage-data"><summary>Exact daily data</summary><div className="usage-table-scroll"><table>
   <caption>Unrounded token totals. Missing days are gaps.</caption><thead><tr><th scope="col">Date (UTC)</th>{keys.map(key=><th key={key} scope="col">{isRest(key)?restLabel(key):names[key]?<>{names[key].name}<small>{key}</small></>:key}</th>)}<th scope="col">All traffic</th></tr></thead>
   <tbody>{exactTableRows}</tbody>
  </table></div></details>
  <footer className="usage-source">Source: <a href={snapshot.sourceUrl} target="_blank" rel="noreferrer">OpenRouter</a>, as of <time dateTime={snapshot.asOf} title={receipt?'Retrieved '+receipt.fetchedAt:undefined}>{day(snapshot.asOf)}</time>. <a href={snapshot.licenseUrl} target="_blank" rel="noreferrer">CC BY 4.0</a>.
  </footer>
 </section>;
}
