import {useMemo,useRef,useState} from 'react';
import {buildUsageSeries,buildUsageSummary,unpackUsageSnapshot,usageModels,usageKeyboardIndex,usageModelName,type UsageRow,type UsageRankedRow,type UsageSummary} from '../lib/openrouter-usage';
import {usageLabColors} from '../lib/usage-colors';
import {labFromOpenRouterSlug,providerIcon} from '../lib/provider-icons';
import '../styles/compare-explorer.css';
import {usePageData} from '../lib/use-page-data';
import {pct} from '../lib/chart-responsive';
type Props={packed:string|null;models?:string[];historyUrl?:string;receipt?:{fetchedAt:string;publishedAt:string;status:string}|null};
const label=(key:string)=>key==='other'?'Other (outside daily top 50)':key==='unselected'?'Unselected ranked models':key;
const compactFmt=new Intl.NumberFormat('en-US',{notation:'compact',maximumFractionDigits:1});
const compact=(value:number|bigint)=>compactFmt.format(value);
const monthDayFmt=new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',timeZone:'UTC'});
const monthDay=(iso:string)=>monthDayFmt.format(new Date(iso+'T00:00:00Z'));
const dayFmt=new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',year:'numeric',timeZone:'UTC'});
const day=(iso:string)=>dayFmt.format(new Date(iso));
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
 const [selected,setSelected]=useState(()=>models.slice(0,4)),[search,setSearch]=useState('');
 const [activeDate,setActiveDate]=useState(snapshot?.endDate??'');
 const dayRefs=useRef<Array<SVGGElement|null>>([]);
 const summary=useMemo(()=>snapshot?buildUsageSummary(snapshot,windowDays):null,[snapshot,windowDays]);
 const series=useMemo(()=>snapshot?buildUsageSeries(snapshot,windowDays,selected,mode,models):null,[snapshot,windowDays,selected,mode,models]);
 const keys=useMemo(()=>series?[...series.selectedModels,'unselected','other']:[],[series]);
 const palette=useMemo(()=>series?usageLabColors(series.selectedModels):new Map<string,string>(),[series]);
 const ceiling=useMemo(()=>!series||mode==='share'?100:Math.max(1,...series.days.map(item=>Number(item.totalTokens??0))),[series,mode]);
 const matches=useMemo(()=>{const q=search.trim().toLowerCase();return q?models.filter(key=>key.toLowerCase().includes(q)):models;},[models,search]);
 const exactTableRows=useMemo(()=>series?series.days.map(item=>{
  const byKey=new Map(item.parts.map(part=>[part.key,part]));
  return <tr key={item.date}><th scope="row">{item.date}</th>{keys.map(key=>{const part=byKey.get(key);return <td key={key}>{!item.available?'No data':part?.tokens??'Not in daily top 50'}</td>;})}<td>{item.totalTokens??'No data'}</td></tr>;
 }):null,[series,keys]);
 if(!snapshot||!series||!summary)return <section className="usage-module usage-unavailable" aria-label="OpenRouter traffic">
  <h2>OpenRouter usage</h2><p>Usage history is not available yet.</p></section>;
 const color=(key:string)=>palette.get(key)??'var(--ink-3)';
 /** The lab's mark, the model's name and its build date. The full id stays in the title and the exact table. */
 const modelName=(key:string)=>{
  const {lab,name,build}=usageModelName(key,snapshot.endDate.slice(0,4)),known=labFromOpenRouterSlug(key),mark=known?providerIcon(known.replace(/[-_]/g,' ')):null;
  return <>{mark?<img className={'usage-lab-mark'+(mark.mono?' is-mono':'')} src={mark.src} alt="" width="14" height="14" loading="lazy" decoding="async"/>:null}
   <span title={key}>{mark||!lab?name:lab+'/'+name}{build?<small> {build}</small>:null}</span></>;
 };
 const selectedIndex=series.days.findIndex(item=>item.date===activeDate);
 const activeIndex=selectedIndex<0?series.days.length-1:selectedIndex;
 const active=series.days[activeIndex];
 const rankedParts=[...(active?.parts??[])].sort((a,b)=>{
  const aggregate=(key:string)=>key==='unselected'||key==='other';
  if(aggregate(a.key)!==aggregate(b.key))return aggregate(a.key)?1:-1;
  if(aggregate(a.key))return a.key===b.key?0:a.key==='unselected'?-1:1;
  if(a.tokens===null||b.tokens===null)return a.tokens===b.tokens?a.key.localeCompare(b.key):a.tokens===null?1:-1;
  const left=BigInt(a.tokens),right=BigInt(b.tokens);return left===right?a.key.localeCompare(b.key):left>right?-1:1;
 });
 const inspectorParts=active?.available?rankedParts:keys.map(key=>({key,tokens:null,value:null}));
 // Days are equal columns of the plot box (openrouter-usage.css), placed in percentages so the drawing holds at any width.
 const columns=Math.max(1,series.days.length),column=(index:number)=>pct(index/columns);
 const filtered=matches.slice(0,30);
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
    {!matches.length?<p>No matching models.</p>:matches.length>filtered.length?<p>Showing {filtered.length} of {matches.length} matches.</p>:null}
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
   </div><span title={active?.totalTokens??undefined}>{active?.available?compact(BigInt(active.totalTokens!))+' total tokens':'No data for this UTC day'}</span></header>
   {active?<dl>{inspectorParts.map(part=><div key={part.key} className={part.key==='unselected'||part.key==='other'?'usage-aggregate':''}>
    <dt><i aria-hidden="true" style={{background:color(part.key)}}/>{part.key==='unselected'||part.key==='other'?<span>{label(part.key)}</span>:modelName(part.key)}</dt>
    <dd title={!active.available?'No daily snapshot was reported':part.tokens===null?'Individual traffic is unknown':part.tokens+' tokens'}>{!active.available?'No data':part.tokens===null?'Not ranked':mode==='share'?(part.value===null?'No traffic':part.value.toFixed(2)+'%'):compact(BigInt(part.tokens))}</dd>
   </div>)}</dl>:null}
  </aside>
  </div>
  {summary.daysWithData>0&&summary.outsideShare!==null?<section className="usage-ranked" aria-labelledby="usage-ranked-title">
   <h3 id="usage-ranked-title">Average share and change</h3>
   {selected.length>=8?<p role="status">Eight models selected. Remove one to plot another.</p>:null}
   <div className="usage-ranked-scroll" data-all={allRows||undefined} role="region" aria-label="Ranked usage, scrolls sideways" tabIndex={0}><table>
    <thead><tr><th scope="col">Model</th><th scope="col">Average share when ranked</th><th scope="col">Days ranked</th><th scope="col">Change, first to last day</th></tr></thead>
    <tbody>{summary.rows.map(row=><tr key={row.key}>
     <th scope="row"><button type="button" className="usage-ranked-model" aria-pressed={selected.includes(row.key)}
      aria-label={`Plot ${row.key}`} disabled={!selected.includes(row.key)&&selected.length>=8} onClick={()=>toggle(row.key)}><i aria-hidden="true" style={selected.includes(row.key)?{background:color(row.key)}:undefined}/>{modelName(row.key)}</button></th>
     <td>{percent(row.averageShare)}</td><td>{row.daysRanked} of {summary.daysWithData}</td><td className={row.changePp===null?'is-text':undefined}>{changeCell(row)}</td></tr>)}</tbody>
   </table></div>
   {summary.rows.length>5?<button type="button" className="usage-ranked-more" aria-expanded={allRows} onClick={()=>setAllRows(!allRows)}>{allRows?'Show fewer':`Show all ${summary.rows.length}`}</button>:null}
   <p>A day outside the top 50 is unknown, not zero. Providers count tokens differently. <a href="/about#usage-share">How share is measured</a>.</p>
  </section>:null}
  <details className="usage-data"><summary>Exact daily data</summary><div className="usage-table-scroll"><table>
   <caption>Unrounded token totals. Missing days are gaps.</caption><thead><tr><th scope="col">Date (UTC)</th>{keys.map(key=><th key={key} scope="col">{label(key)}</th>)}<th scope="col">All traffic</th></tr></thead>
   <tbody>{exactTableRows}</tbody>
  </table></div></details>
  <footer className="usage-source">Source: <a href={snapshot.sourceUrl} target="_blank" rel="noreferrer">OpenRouter</a>, as of <time dateTime={snapshot.asOf} title={receipt?'Retrieved '+receipt.fetchedAt:undefined}>{day(snapshot.asOf)}</time>. <a href={snapshot.licenseUrl} target="_blank" rel="noreferrer">CC BY 4.0</a>.
  </footer>
 </section>;
}
