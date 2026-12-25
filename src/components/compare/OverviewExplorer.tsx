import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { logOmissions, logOmissionHeading, type ExplorerModel } from '../../lib/compare-series';
import { buildOverviewSeries, overviewHas, overviewHidden, overviewLevels, overviewLine, overviewSelection, overviewObservationDate, overviewUntimed, retainAvailableProvider, UNKNOWN_VERSION, type OverviewInitial, type OverviewMetric } from '../../lib/overview-series';
import ComparisonChart from './ComparisonChart';
import ObservationDetails from './ObservationDetails';
import {compareFamilyKey} from '../../lib/compare-families';
import {NONE_OFF} from '../../lib/levels';
import {isOwnChoice,onLevelPress} from '../../lib/max-reasoning-setting';
import {maxState,useLate,useLevelsOff,useTakeOver} from '../../lib/use-max-reasoning';
import LevelsMenu from '../LevelsMenu';
import MaxReasoningButton from '../MaxReasoningButton';
import LevelsNotice from './LevelsNotice';
import {usePageData} from '../../lib/use-page-data';
import {useFamilyLink} from '../../lib/use-family-link';
import {displayedComparisonPoints} from '../../lib/compare-displayed-points';
import {droppedNote,lineOutside} from '../../lib/compare-same-models';
import {KEPT_AS,pressedView,staysPut,takeOverView,viewName,type ChartView} from '../../lib/first-press';
import {keepChoice} from '../../lib/kept-choice';
import {TASK_TIME,TASK_TIME_DETAIL,TASK_TIME_METHOD,TASK_TIME_METHOD_URL} from '../../lib/compare-task-time';
import {formatDay} from '../../lib/format-utils';

import '../../styles/compare-explorer.css';
import {displayName} from '../../lib/model-name-parts';
import '../../styles/overview-explorer.css';

/**
 * `still`: the drawing with Max on that a visitor sees until this chart runs. It never hydrates. Nor does one with a
 * `view`, which answers a press on an axis or a scale until then (first-press.ts).
 */
type Props = { initial: OverviewInitial; catalogUrl: string; still?: boolean; view?: ChartView; /** When Artificial Analysis' time per task was read. */timeReadAt?: string | null };
const dateLabel = (value: string | null) => value ? formatDay(value, 'Date unavailable') : 'Date unavailable';

export default function OverviewExplorer({initial,catalogUrl,still=false,view,timeReadAt=null}: Props) {
  const {data: remaining,failed,retry}=usePageData<Array<[number,ExplorerModel]>>(catalogUrl);
  const everyLevel=useMemo(()=>{
    if(!remaining?.length)return initial.models;
    const total=initial.models.length+remaining.length;
    const rows=new Array<ExplorerModel>(total);
    let rIdx=0,iIdx=0;
    for(let i=0;i<total;i++){
      if(rIdx<remaining.length&&remaining[rIdx][0]===i)rows[i]=remaining[rIdx++][1];
      else rows[i]=initial.models[iIdx++];
    }
    return rows;
  },[initial.models,remaining]);
  const {cohorts}=initial;
  const [metric, setMetric] = useState<OverviewMetric>(view?.metric??initial.metric);
  const [cohort, setCohort] = useState(cohorts[0]??UNKNOWN_VERSION);
  const [search, setSearch] = useState('');
  const [provider, setProvider] = useState('');
  const [scale, setScale] = useState<ChartView['scale']>(view?.scale??'log');
  const [frontierOnly, setFrontierOnly] = useState(false);
  const [showPareto,setShowPareto]=useState(true);
  const [showLabels,setShowLabels]=useState(true);
  const [showAllMeasured,setShowAllMeasured]=useState(false);
  // The visitor's own selection, or null while the chart keeps the suggested one.
  const [chosenIds,setChosenIds]=useState<string[]|null>(null);
  const [activeId, setActiveId] = useState<string|null>(null);
  const [pinned, setPinned] = useState<string|null>(view?.point??null);
  const svg = useRef<SVGSVGElement>(null);
  const chosenOff=useLevelsOff(),off=still?NONE_OFF:chosenOff;
  const maxOn=maxState(off)!==false;
  // The page holds the models for the default and for Max on. Any other choice waits for the rest of the catalog.
  const waiting=isOwnChoice(off)&&!remaining,late=useLate(waiting&&!failed),lost=waiting&&(failed||late);
  // A press that a ready drawing answered. This chart shows the same before that drawing goes, all in one frame.
  const pressed=useRef<ChartView|null>(null),dockSeen=useRef<string|null>(null);
  const keep=(next:ChartView)=>keepChoice(KEPT_AS,viewName(next),viewName({metric:initial.metric,scale:'log'}));
  useLayoutEffect(()=>{const next=pressed.current=pressedView();if(!next)return;setMetric(next.metric);setScale(next.scale);if(next.point){if(staysPut())dockSeen.current=next.point;setPinned(next.point);}},[]);
  useTakeOver(off,!waiting||lost);
  useLayoutEffect(()=>{const next=pressed.current;if(next?.metric!==metric||next.scale!==scale||(next.point??null)!==pinned)return;pressed.current=null;takeOverView();},[metric,scale,pinned]);
  const hidden=useMemo(()=>overviewHidden(everyLevel,metric,cohort,off),[everyLevel,metric,cohort,off]);
  const models=useMemo(()=>hidden.size?everyLevel.filter(model=>!hidden.has(model)):everyLevel,[everyLevel,hidden]);
  const modelById=useMemo(()=>new Map(models.map(model=>[model.id,model])),[models]);
  const suggestedIds=useMemo(()=>remaining?overviewSelection(models,metric,cohort,provider):initial.openings[metric][maxOn?'selectedWithMax':'selectedIds'],[remaining,models,metric,cohort,provider,maxOn,initial]);
  const selectedIds=chosenIds??suggestedIds;
  // A model the visitor put on the chart brings the levels along that a press turns on.
  const held=useRef({hidden,chosenIds});held.current={hidden,chosenIds};
  const before=useRef<Set<ExplorerModel>|null>(null);
  useEffect(()=>onLevelPress(()=>{if(held.current.chosenIds)before.current??=held.current.hidden;}),[]);
  useEffect(()=>{
    const was=before.current;before.current=null;
    if(!was||!chosenIds)return;
    const own=new Set(chosenIds),shown=new Set(everyLevel.filter(model=>own.has(model.id)).map(compareFamilyKey));
    const back=[...was].filter(model=>!hidden.has(model)&&!own.has(model.id)&&shown.has(compareFamilyKey(model)));
    if(back.length)setChosenIds([...chosenIds,...back.map(model=>model.id)]);
  },[hidden]);

  const everyRow = useMemo(() => everyLevel.filter(model => model.source === 'aa' && model.current === true &&
    (cohort === UNKNOWN_VERSION ? !model.indexVersion || !/^\d+(?:\.\d+)*$/.test(model.indexVersion) : model.indexVersion === cohort)), [everyLevel,cohort]);
  const cohortRows = useMemo(() => everyRow.filter(model => !hidden.has(model)), [everyRow,hidden]);
  const providers = useMemo(() => remaining?[...new Set(everyRow.map(model => model.provider ?? 'Unknown provider'))].sort((a,b)=>a.localeCompare(b)):initial.providers, [everyRow,remaining,initial.providers]);
  useEffect(() => { const next=retainAvailableProvider(provider,providers);if(next!==provider)setProvider(next); }, [provider,providers]);
  const matchingRows = useMemo(() => cohortRows.filter(model => (!provider || (model.provider ?? 'Unknown provider') === provider) &&
    (!search || (model.name+' '+model.family+' '+model.provider+' '+model.sourceModelId).toLowerCase().includes(search.toLowerCase().trim()))), [cohortRows,provider,search]);
  const selectedSet=useMemo(()=>new Set(selectedIds),[selectedIds]);
  const plotRows=useMemo(()=>showAllMeasured?cohortRows.filter(model=>!provider||(model.provider??'Unknown provider')===provider):cohortRows.filter(model=>selectedSet.has(model.id)&&(!provider||(model.provider??'Unknown provider')===provider)),[showAllMeasured,cohortRows,provider,selectedSet]);
  const series = useMemo(() => buildOverviewSeries(plotRows,metric,cohort,scale), [plotRows,metric,cohort,scale]);
  // The line of every measured model, when it runs through some that this chart does not open on.
  const reference=useMemo(()=>{if(!showPareto||showAllMeasured)return undefined;
    const line=new Set(lineOutside(overviewLine(models,metric,cohort,provider),suggestedIds));
    return line.size?buildOverviewSeries(models.filter(model=>line.has(model.id)),metric,cohort,scale):undefined;},[showPareto,showAllMeasured,models,metric,cohort,provider,suggestedIds,scale]);
  const displayed=useMemo(()=>displayedComparisonPoints(series,reference??null),[series,reference]);
  const dropped=useMemo(()=>droppedNote(metric,plotRows),[metric,plotRows]);
  // The chart receives every measured record (it drops only nonplottable geometry itself), so an
  // all-zero Log view says "Nothing to plot on Log" instead of "no measurements selected".
  const frontierFiltered = useMemo(() => series.points.filter(point => !frontierOnly ||
    Object.values((reference??series).frontierGroups).some(ids => ids.includes(point.id))), [series,reference,frontierOnly]);
  const visibleSeries = useMemo(() => {const ids=new Set(frontierFiltered.map(point=>point.id));
    return {...series,frontierGroups:showPareto?series.frontierGroups:{},points:frontierFiltered,omittedFromLog:series.omittedFromLog.filter(point=>ids.has(point.id))};}, [series,frontierFiltered,showPareto]);
  const omitted = useMemo(() => logOmissions(series.omittedFromLog, series.kind), [series]);
  const pointById = useMemo(() => new Map(displayed.points.map(point => [point.id, point])), [displayed]);
  const active = pointById.get(pinned ?? activeId ?? '') ?? null;
  const source=series.points[0]?.receipt;
  const linkedFamily=useFamilyLink(active?.family??null);
  const atSuggestion = !showAllMeasured && selectedIds.length===suggestedIds.length && suggestedIds.every(id=>selectedSet.has(id));
  const costAvailable = useMemo(()=>remaining?overviewHas(everyLevel,'task-cost',cohort):initial.costAvailable,[remaining,cohort,everyLevel,initial.costAvailable]);
  const timeAvailable = useMemo(()=>remaining?overviewHas(everyLevel,'task-time',cohort):initial.timeAvailable,[remaining,cohort,everyLevel,initial.timeAvailable]);
  const comparisonUrl = useCallback((id:string) => `/explore?${new URLSearchParams({chart:metric,m:id,metric:'aa_intelligence_index',scale:series.scale}).toString()}`,[metric,series.scale]);
  const dismiss = useCallback(()=>{setPinned(null);setActiveId(null);},[]);
  const handlePin = useCallback((id:string)=>{dockSeen.current=null;setPinned(current=>current===id?null:id);},[]);
  const chooseScale = (next:ChartView['scale'])=>{setScale(next);keep({metric,scale:next});};
  const handleShowLinear = useCallback(()=>{setScale('linear');keep({metric,scale:'linear'});},[metric]);
  const exactTableRows = useMemo(()=>displayed.points.map(point=><tr key={point.id} data-active={pinned===point.id}>
    <th scope="row"><button type="button" onClick={()=>{setPinned(point.id);setActiveId(point.id);}}>{point.label}</button>{displayed.referenceIds.has(point.id)?' (Pareto line only)':''}<a className="overview-compare-link" href={comparisonUrl(point.modelId)} rel="nofollow">Chart</a></th>
    <td>{modelById.get(point.modelId)?.provider??'Unknown provider'}</td><td>{point.receipt.indexVersion??'Unknown'}</td><td>{String(point.x)}</td><td>{String(point.y)}</td>
    <td>{dateLabel(point.receipt.observedAt)}</td><td>{point.receipt.sourceUrl?<a href={point.receipt.sourceUrl} target="_blank" rel="noreferrer">{point.receipt.source}</a>:point.receipt.source}</td>
  </tr>),[displayed,pinned,comparisonUrl,modelById]);
  const excludedItems = useMemo(()=>series.excluded.map(item=><li key={item.modelId}>{displayName(modelById.get(item.modelId)?.name??item.modelId)}: {item.reason}</li>),[series.excluded,modelById]);
  const pickerItems = useMemo(()=>remaining?matchingRows.slice(0,40).map(model=><li key={model.id}><label><input type="checkbox" checked={selectedSet.has(model.id)} onChange={()=>{setChosenIds(selectedSet.has(model.id)?selectedIds.filter(id=>id!==model.id):[...selectedIds,model.id]);setShowAllMeasured(false);}}/>{displayName(model.name)} · {model.provider??'Unknown provider'}</label></li>):null,[remaining,matchingRows,selectedSet,selectedIds]);

  const untimed=useMemo(()=>metric!==TASK_TIME?null:remaining?overviewUntimed(everyLevel,cohort):initial.untimed,[metric,remaining,everyLevel,cohort,initial.untimed]);
  const levels=useMemo(()=>remaining?overviewLevels(everyLevel,metric,cohort):initial.openings[metric].levels,[remaining,everyLevel,metric,cohort,initial.openings]);
  // The levels left nothing, as opposed to the lab, the measure or the visitor's own picks.
  const noneLeft=!displayed.points.length&&[...hidden].some(model=>(!provider||(model.provider??'Unknown provider')===provider)&&(!chosenIds||showAllMeasured||chosenIds.includes(model.id)));
  const chooseMetric=(next:OverviewMetric)=>{setMetric(next);keep({metric:next,scale});setActiveId(null);setPinned(null);};
  return <section className="overview-explorer compare-explorer" aria-label="Models by AA Intelligence Index and what a task takes">
    <header className="overview-chart-heading">
      <div className="chart-heading"><h2>{metric===TASK_TIME?'Time':'Cost'} and Intelligence Index</h2></div>
      <div className="chart-controls" aria-label="Overview chart controls">
        <fieldset className="overview-metric-switch scale-buttons"><legend>Horizontal axis</legend>
          <button type="button" data-axis="task-cost" aria-pressed={metric==='task-cost'} disabled={!costAvailable} onClick={()=>chooseMetric('task-cost')}>Cost per task</button>
          <button type="button" data-axis={TASK_TIME} aria-pressed={metric===TASK_TIME} disabled={!timeAvailable} onClick={()=>chooseMetric(TASK_TIME)}>Time per task</button>
          <button type="button" data-axis="cost-intelligence" aria-pressed={metric==='cost-intelligence'} onClick={()=>chooseMetric('cost-intelligence')}>Token price</button>
        </fieldset>
        <div className="overview-scale scale-buttons" role="group" aria-label="Horizontal axis scale">
          <button type="button" data-scale="linear" aria-pressed={series.scale==='linear'} onClick={()=>chooseScale('linear')}>Linear</button>
          <button type="button" data-scale="log" aria-pressed={series.scale==='log'} onClick={()=>chooseScale('log')}>Log</button>
        </div>
        <button type="button" className="toggle-check pareto-toggle" aria-pressed={showPareto} onClick={()=>setShowPareto(!showPareto)}>Pareto line</button>
        <button type="button" className="toggle-check labels-toggle" aria-pressed={showLabels} onClick={()=>setShowLabels(!showLabels)}>Labels</button>
        <div className="level-tools"><MaxReasoningButton pressed={maxState(off,levels)}/>{levels.length>1?<LevelsMenu rows={levels}/>:null}</div>
      </div>
    </header>
    {omitted.length?<div className="explorer-warning" role="status"><p>{logOmissionHeading(omitted,series.xLabel)}:</p>
      <ul className="omitted-log-list" aria-label="Records not plotted on Log">{omitted.slice(0,12).map(item=><li key={item.id}>{item.label}: {item.valueLabel}</li>)}</ul>
      {omitted.length>12?<p>{omitted.length-12} more are listed in the exact chart data.</p>:null}
      <button type="button" className="scale-notice-action" onClick={()=>chooseScale('linear')}>Show all on Linear</button></div>:null}
    {dropped?<ul className="chart-notes" aria-live="polite"><li>{dropped.text}</li></ul>:null}
    <div className="overview-chart-wrap chart-hold" data-wait={waiting&&!lost||undefined} data-lost={lost||undefined} onKeyDown={event=>{if(event.key==='Escape'){setPinned(null);setActiveId(null);}}}>
      {lost||noneLeft?<LevelsNotice off={off} onRetry={lost?retry:undefined}/>:<ComparisonChart series={visibleSeries} referenceFrontier={reference} labels={showLabels} endpointLane compact activeId={active?.id??null} linkedFamily={linkedFamily} onPreview={setActiveId}
        onPin={handlePin} onDismiss={dismiss} pinned={pinned!==null} dockSeen={pinned!==null&&pinned===dockSeen.current} svgRef={svg} onShowLinear={handleShowLinear}/>}
      {pinned?<ObservationDetails series={series} point={active} pinned={Boolean(pinned)} onPin={()=>setPinned(pinned?null:active?.id??null)} onClose={()=>{setPinned(null);setActiveId(null);}}/>:null}
    </div>
    <div className="overview-footer">
      <p>Source: {source?.sourceUrl?<a href={source.sourceUrl} target="_blank" rel="noreferrer">{source.source}</a>:'Artificial Analysis'}{cohort===UNKNOWN_VERSION?'':` Intelligence Index ${cohort}`}, {dateLabel(remaining?overviewObservationDate(cohortRows,cohort):initial.observedAt)}{metric===TASK_TIME?`. Time is ${TASK_TIME_METHOD}${timeReadAt?`, read ${dateLabel(timeReadAt)}`:''}`:''}</p>
      <a className="overview-open-compare" href={`/explore?${new URLSearchParams({chart:metric}).toString()}`} rel="nofollow">Open in Explore</a>
    </div>
    {failed&&!lost?<p role="status">Model catalog could not load. <button type="button" onClick={retry}>Retry</button></p>:null}
    <details className="overview-model-picker"><summary>Choose models</summary>
      <div className="overview-chart-controls" aria-label="Overview chart filters">
        <label>AA Index version<select value={cohort} inert={!remaining} onChange={event=>{setCohort(event.target.value);setActiveId(null);setPinned(null);}}>
          {!cohorts.length?<option value={UNKNOWN_VERSION}>No recorded version</option>:null}
          {cohorts.map(version=><option key={version} value={version}>{version===UNKNOWN_VERSION?'Unknown version':version}</option>)}
        </select></label>
        <label>Lab<select value={provider} inert={!remaining} onChange={event=>{setProvider(event.target.value);setPinned(null);setActiveId(null);}}><option value="">All labs</option>
          {provider&&!providers.includes(provider)?<option value={provider}>Unavailable: {provider}</option>:null}{providers.map(value=><option key={value}>{value}</option>)}</select></label>
        <label className="overview-check"><input type="checkbox" checked={frontierOnly} onChange={event=>setFrontierOnly(event.target.checked)}/>Pareto line only</label>
        <label className="overview-check"><input type="checkbox" checked={showAllMeasured} inert={!remaining} onChange={event=>setShowAllMeasured(event.target.checked)}/>All measured models</label>
        <button type="button" inert={!remaining} disabled={atSuggestion} onClick={()=>{setChosenIds(null);setShowAllMeasured(false);}}>Reset</button>
      </div>
      <label>Find a model<input type="search" inert={!remaining} value={search} onChange={event=>setSearch(event.target.value)} placeholder="Search full model name"/></label>
      <ul>{pickerItems}</ul>
      {remaining&&!matchingRows.length?<p>No matching models.</p>:null}
      {!remaining&&!failed?<p role="status">Loading models…</p>:null}
      {remaining&&matchingRows.length>40?<p>Showing the first 40. Search to narrow.</p>:null}
    </details>
    {metric==='task-cost'?<details className="overview-methodology"><summary>How AA task cost is measured</summary>
      <p>A weighted average across AA’s Intelligence Index tasks, including input, cache, reasoning and answer tokens. It is a benchmark measure, not a prediction of what a real prompt costs.</p>
    </details>:null}
    {metric===TASK_TIME?<details className="overview-methodology"><summary>How AA time per task is measured</summary>
      <p><a href={TASK_TIME_METHOD_URL} target="_blank" rel="noreferrer">Artificial Analysis</a> gives it as {TASK_TIME_METHOD}. {TASK_TIME_DETAIL}</p>
    </details>:null}
    {untimed?.models.length?<details className="overview-exact-data"><summary>No time for {untimed.models.length} of {untimed.total} current models</summary>
      <ul>{untimed.models.map(model=><li key={model.id}>{displayName(model.name)}</li>)}</ul>
    </details>:null}
    <details className="overview-exact-data"><summary>Exact data, {displayed.points.length.toLocaleString('en-US')} records</summary>
      <div className="exact-table-scroll"><table><caption className="sr-only">{series.yLabel} against {series.xLabel}</caption>
        <thead><tr><th scope="col">Model record</th><th scope="col">Provider</th><th scope="col">Index version</th><th scope="col">{series.xLabel}</th><th scope="col">Intelligence Index</th><th scope="col">Observed</th><th scope="col">Source</th></tr></thead>
        <tbody>{exactTableRows}</tbody>
      </table></div>
      {!series.points.length?<p>No measurements with both selected-axis values exist for this cohort.</p>:null}
      {series.excluded.length?<><p>{series.excluded.length.toLocaleString('en-US')} records with no value here:</p><ul>{excludedItems}</ul></>:null}
    </details>
  </section>;
}
