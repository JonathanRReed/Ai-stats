import {useEffect,useMemo,useRef,useState} from 'react';
import {buildUsageSeries,buildUsageSummary,unpackUsageSnapshot,usageModels,usageKeyboardIndex,type UsageRow,type UsageRankedRow,type UsageSummary} from '../lib/openrouter-usage';
import {usageLabColors} from '../lib/usage-colors';
import {labFromOpenRouterSlug,providerIcon} from '../lib/provider-icons';
import '../styles/compare-explorer.css';
import {usePageData} from '../lib/use-page-data';
type Props={packed:string|null;models?:string[];historyUrl?:string;receipt?:{fetchedAt:string;publishedAt:string;status:string}|null};
const label=(key:string)=>key==='other'?'Other (outside daily top 50)':key==='unselected'?'Unselected ranked models':key;
const compact=(value:number|bigint)=>new Intl.NumberFormat('en-US',{notation:'compact',maximumFractionDigits:1}).format(value);
const monthDay=(iso:string)=>new Date(iso+'T00:00:00Z').toLocaleDateString('en-US',{month:'short',day:'numeric',timeZone:'UTC'});
const day=(iso:string)=>new Date(iso).toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric',timeZone:'UTC'});
const percent=(value:number)=>value.toFixed(value<1?2:1)+'%';
const windowLine=(summary:UsageSummary)=>{
 const base=summary.days===summary.requestedDays?`${summary.days} days, ${monthDay(summary.windowStart)} to ${monthDay(summary.windowEnd)} (UTC).`
  :`Showing ${summary.days} of ${summary.requestedDays} days. The snapshot starts ${monthDay(summary.snapshotStart)}. Times are UTC.`;
 const gaps=summary.days-summary.daysWithData;
 return gaps>0?`${base} ${gaps} ${gaps===1?'day has':'days have'} no data.`:base;
};
const changeCell=(row:UsageRankedRow)=>{
 if(row.changePp!==null){const rounded=Math.round(row.changePp*10)/10;return (rounded>0?'+':'')+rounded.toFixed(1)+' pp';}
 return row.notRankedOn.length?'Not ranked on '+row.notRankedOn.map(monthDay).join(' and '):'One day of data';
};
export default function OpenRouterUsage({packed,models:initialModels,historyUrl,receipt}:Props){
 const [requestedDays,setRequestedDays]=useState(30),[mode,setMode]=useState('share');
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
 const [selected,setSelected]=useState(()=>models.slice(0,4)),[search,setSearch]=useState('');
 const [activeDate,setActiveDate]=useState(snapshot?.endDate??'');
 const chartFrame=useRef<HTMLDivElement|null>(null),[chartWidth,setChartWidth]=useState(1000);
 useEffect(()=>{
  if(!chartFrame.current)return;
  const observer=new ResizeObserver(([entry])=>setChartWidth(Math.max(320,entry.contentRect.width)));
  observer.observe(chartFrame.current);return()=>observer.disconnect();
 },[snapshot]);
 const dayRefs=useRef<Array<SVGGElement|null>>([]);
 const summary=useMemo(()=>snapshot?buildUsageSummary(snapshot,windowDays):null,[snapshot,windowDays]);
 const series=useMemo(()=>snapshot?buildUsageSeries(snapshot,windowDays,selected,mode,models):null,[snapshot,windowDays,selected,mode,models]);
 if(!snapshot||!series||!summary)return <section className="usage-module usage-unavailable" aria-label="OpenRouter traffic">
  <h2>OpenRouter usage</h2><p>Usage history is not available yet.</p></section>;
 const keys=[...series.selectedModels,'unselected','other'];
 const palette=usageLabColors(series.selectedModels);
 const color=(key:string)=>palette.get(key)??'var(--ink-3)';
 const labMark=(key:string)=>{const lab=labFromOpenRouterSlug(key);return lab?providerIcon(lab.replace(/[-_]/g,' ')):null;};
 const active=series.days.find(day=>day.date===activeDate)??series.days.at(-1);
 const rankedParts=[...(active?.parts??[])].sort((a,b)=>{
  const aggregate=(key:string)=>key==='unselected'||key==='other';
  if(aggregate(a.key)!==aggregate(b.key))return aggregate(a.key)?1:-1;
  if(aggregate(a.key))return a.key===b.key?0:a.key==='unselected'?-1:1;
  if(a.tokens===null||b.tokens===null)return a.tokens===b.tokens?a.key.localeCompare(b.key):a.tokens===null?1:-1;
  const left=BigInt(a.tokens),right=BigInt(b.tokens);return left===right?a.key.localeCompare(b.key):left>right?-1:1;
 });
 const inspectorParts=active?.available?rankedParts:keys.map(key=>({key,tokens:null,value:null}));
 const ceiling=mode==='share'?100:Math.max(1,...series.days.map(day=>Number(day.totalTokens??0)));
 const left=72,right=chartWidth-26,top=24,bottom=314,width=(right-left)/Math.max(1,series.days.length);
 const filtered=models.filter(key=>key.toLowerCase().includes(search.toLowerCase())).slice(0,30);
 const inspect=(index:number)=>{setActiveDate(series.days[index].date);dayRefs.current[index]?.focus();};
 const toggle=(key:string)=>setSelected(current=>current.includes(key)?current.filter(value=>value!==key):current.length<8?[...current,key]:current);
 return <section className="usage-module" aria-labelledby="usage-title">
  <header className="usage-heading"><div><h2 id="usage-title">OpenRouter usage</h2></div>
   <div className="usage-controls">
    <div role="group" aria-label="Usage window">{[7,30,90].map(days=><button type="button" key={days} aria-pressed={days===windowDays} onClick={()=>chooseWindow(days)}>{days} days</button>)}</div>
    <div role="group" aria-label="Usage measure">{[['share','Share'],['volume','Token volume']].map(([key,name])=><button type="button" key={key} aria-pressed={key===mode} onClick={()=>setMode(key)}>{name}</button>)}</div>
   </div>
  </header>
  <div className="usage-settings">
   <details><summary>Models ({series.selectedModels.length}/8)</summary>
    <label>Find a model<input type="search" value={search} onChange={event=>setSearch(event.target.value)} placeholder="Model or provider" /></label>
    <div className="usage-selection-actions"><button type="button" onClick={()=>setSelected(models.slice(0,4))}>Reset models</button><button type="button" onClick={()=>setSelected([])}>Clear models</button></div>
    <div className="usage-model-list">{filtered.map(key=><label key={key}><input type="checkbox" checked={selected.includes(key)} disabled={!selected.includes(key)&&selected.length>=8} onChange={()=>toggle(key)} />{key}</label>)}</div>
    {models.length>filtered.length?<p>Showing the first {filtered.length}. Search to narrow.</p>:null}
   </details>
   <p>{windowLine(summary)}{needsHistory&&failed?<span role="status"> History could not load. Select 90 days to retry.</span>:null}</p>
  </div>
  {receipt&&receipt.status!=='healthy'?<p className="usage-warning" role="status">{receipt.status==='failed'?'The latest refresh failed.':'The refresh is overdue.'} Showing the last successful snapshot.</p>:null}
  {summary.daysWithData>0?<dl className="usage-readouts">
   <div><dt>Tokens in window</dt><dd>{compact(summary.tokens)}</dd></div>
   <div><dt>Days with data</dt><dd>{summary.daysWithData} of {summary.days}</dd></div>
   <div><dt>Models seen</dt><dd>{summary.modelsSeen}</dd></div>
   <div><dt>Outside daily top 50</dt><dd>{summary.outsideShare===null?'No traffic':percent(summary.outsideShare)}</dd></div>
  </dl>:null}
  <div className="usage-visualization">
  <div className="usage-chart-scroll" ref={chartFrame}>
   <svg viewBox={`0 0 ${chartWidth} 362`} role="group" aria-label={mode==='share'?'Share of all reported OpenRouter traffic by day':'OpenRouter token volume by day'}>
    <title>OpenRouter daily token usage</title>
    {[0,.25,.5,.75,1].map(ratio=><g key={ratio}><line x1={left} x2={right} y1={bottom-ratio*(bottom-top)} y2={bottom-ratio*(bottom-top)} className="usage-grid"/>
     <text x={left-10} y={bottom-ratio*(bottom-top)+4} textAnchor="end">{mode==='share'?ratio*100+'%':compact(ceiling*ratio)}</text></g>)}
    {series.days.map((day,index)=>{
     let stack=bottom;const x=left+index*width+1;
     return <g key={day.date} ref={node=>{dayRefs.current[index]=node;}} role="button" tabIndex={0}
      aria-label={day.date+': '+(day.available?day.totalTokens+' total tokens':'No data')}
      onFocus={()=>setActiveDate(day.date)} onPointerEnter={()=>setActiveDate(day.date)} onClick={()=>setActiveDate(day.date)}
      onKeyDown={event=>{const target=usageKeyboardIndex(event.key,index,series.days.length);
       if(target!==null){event.preventDefault();inspect(target);}}}>
      <title>{day.date+': '+(day.available?day.totalTokens+' tokens':'No data')}</title>
      <rect x={x} y={top} width={Math.max(1,width-2)} height={bottom-top} className={active?.date===day.date?'usage-day-hit active':'usage-day-hit'} />
      {day.available?day.parts.map(part=>{const h=part.value===null?0:Math.max(0,part.value/ceiling*(bottom-top));stack-=h;
       return <rect key={part.key} x={x} y={stack} width={Math.max(1,width-2)} height={h} style={{fill:color(part.key)}} pointerEvents="none"/>;}):
       <line x1={x+width/2} x2={x+width/2} y1={top} y2={bottom} className="usage-gap" />}
     </g>;
    })}
    {[0,Math.floor((series.days.length-1)/2),series.days.length-1].filter((value,index,array)=>array.indexOf(value)===index).map(index=><text key={index} x={left+(index+.5)*width} y={340} textAnchor="middle">{series.days[index]?.date.slice(5)}</text>)}
   </svg>
  </div>
  <aside className="usage-inspector" aria-label="Usage on selected day" aria-live="polite">
   <header><time dateTime={active?.date}>{active?.date}</time><span title={active?.totalTokens??undefined}>{active?.available?compact(BigInt(active.totalTokens!))+' total tokens':'No data for this UTC day'}</span></header>
   {active?<dl>{inspectorParts.map(part=><div key={part.key} className={part.key==='unselected'||part.key==='other'?'usage-aggregate':''}>
    <dt><i aria-hidden="true" style={{background:color(part.key)}}/>{(()=>{const mark=labMark(part.key);return mark?<img className={'usage-lab-mark'+(mark.mono?' is-mono':'')} src={mark.src} alt="" width="14" height="14"/>:null;})()}<span title={label(part.key)}>{label(part.key)}</span></dt>
    <dd title={!active.available?'No daily snapshot was reported':part.tokens===null?'Individual traffic is unknown':part.tokens+' tokens'}>{!active.available?'No data':part.tokens===null?'Not ranked':mode==='share'?(part.value===null?'No traffic':part.value.toFixed(2)+'%'):compact(BigInt(part.tokens))}</dd>
   </div>)}</dl>:null}
  </aside>
  </div>
  {summary.daysWithData>0&&summary.outsideShare!==null?<section className="usage-ranked" aria-labelledby="usage-ranked-title">
   <h3 id="usage-ranked-title">Average share and change</h3>
   <div className="usage-ranked-scroll" role="region" aria-label="Ranked usage, scrolls sideways" tabIndex={0}><table>
    <thead><tr><th scope="col">Model</th><th scope="col">Average share when ranked</th><th scope="col">Days ranked</th><th scope="col">Change, first to last day</th></tr></thead>
    <tbody>{summary.rows.map(row=><tr key={row.key}>
     <th scope="row"><span className="usage-ranked-model">{selected.includes(row.key)?<i aria-hidden="true" style={{background:color(row.key)}}/>:null}<span>{row.key}</span></span></th>
     <td>{percent(row.averageShare)}</td><td>{row.daysRanked} of {summary.daysWithData}</td><td>{changeCell(row)}</td></tr>)}</tbody>
   </table></div>
   <p>A day outside the top 50 is unknown, not zero. Providers count tokens differently. <a href="/about#usage-share">How share is measured</a>.</p>
  </section>:null}
  <details className="usage-data"><summary>Exact daily data</summary><div className="usage-table-scroll"><table>
   <caption>Unrounded token totals. Missing days are gaps.</caption><thead><tr><th scope="col">Date (UTC)</th>{keys.map(key=><th key={key} scope="col">{label(key)}</th>)}<th scope="col">All traffic</th></tr></thead>
   <tbody>{series.days.map(day=><tr key={day.date}><th scope="row">{day.date}</th>{keys.map(key=>{const part=day.parts.find(item=>item.key===key);return <td key={key}>{!day.available?'No data':part?.tokens??'Not in daily top 50'}</td>;})}<td>{day.totalTokens??'No data'}</td></tr>)}</tbody>
  </table></div></details>
  <footer className="usage-source">Source: <a href={snapshot.sourceUrl} target="_blank" rel="noreferrer">OpenRouter</a>, as of <time dateTime={snapshot.asOf} title={receipt?'Retrieved '+receipt.fetchedAt:undefined}>{day(snapshot.asOf)}</time>. <a href={snapshot.licenseUrl} target="_blank" rel="noreferrer">CC BY 4.0</a>.
  </footer>
 </section>;
}
