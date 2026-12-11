import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { logOmissions, logOmissionHeading, plottableSeriesPoints, type ExplorerModel } from '../../lib/compare-series';
import { buildOverviewSeries, overviewSuggestions, overviewObservationDate, retainAvailableProvider, UNKNOWN_VERSION, type OverviewInitial, type OverviewMetric } from '../../lib/overview-series';
import ComparisonChart, { labFamilyColor } from './ComparisonChart';
import { providerIcon } from '../../lib/provider-icons';
import ObservationDetails from './ObservationDetails';
import { expandSelectionToFamilies } from '../../lib/compare-family-lines';
import {usePageData} from '../../lib/use-page-data';

import '../../styles/compare-explorer.css';
import '../../styles/overview-explorer.css';

type Props = { initial: OverviewInitial; catalogUrl: string };
const dateFormatter = new Intl.DateTimeFormat('en-US', {month:'short',day:'numeric',year:'numeric',timeZone:'UTC'});
const dateLabel = (value: string | null) => value && Number.isFinite(Date.parse(value))
  ? dateFormatter.format(new Date(value))
  : 'Date unavailable';

export default function OverviewExplorer({initial,catalogUrl}: Props) {
  const {data: remaining,failed,retry}=usePageData<Array<[number,ExplorerModel]>>(catalogUrl);
  const models=useMemo(()=>{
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
  const modelById=useMemo(()=>new Map(models.map(model=>[model.id,model])),[models]);
  const {cohorts}=initial;
  const [metric, setMetric] = useState<OverviewMetric>(initial.metric);
  const [cohort, setCohort] = useState(cohorts[0]??UNKNOWN_VERSION);
  const [search, setSearch] = useState('');
  const [provider, setProvider] = useState('');
  const [scale, setScale] = useState<'linear'|'log'>('log');
  const [frontierOnly, setFrontierOnly] = useState(false);
  const [showPareto,setShowPareto]=useState(true);
  const [showLabels,setShowLabels]=useState(true);
  const [showAllMeasured,setShowAllMeasured]=useState(false);
  const [selectedIds,setSelectedIds]=useState(initial.selectedIds);
  const customSelection=useRef(false);
  const [activeId, setActiveId] = useState<string|null>(null);
  const [pinned, setPinned] = useState<string|null>(null);
  const svg = useRef<SVGSVGElement>(null);
  // Same rule as Compare: the Pareto line plus every reasoning level of the families on it.
  const suggestionsFor=(selectedMetric:OverviewMetric,selectedCohort:string,selectedProvider:string)=>expandSelectionToFamilies(models,overviewSuggestions(models,selectedMetric,selectedCohort,selectedProvider));
  const suggestionIds=(selectedMetric:OverviewMetric,selectedCohort:string)=>suggestionsFor(selectedMetric,selectedCohort,provider);

  const cohortRows = useMemo(() => models.filter(model => model.source === 'aa' && model.current === true &&
    (cohort === UNKNOWN_VERSION ? !model.indexVersion || !/^\d+(?:\.\d+)*$/.test(model.indexVersion) : model.indexVersion === cohort)), [models,cohort]);
  const providers = useMemo(() => remaining?[...new Set(cohortRows.map(model => model.provider ?? 'Unknown provider'))].sort((a,b)=>a.localeCompare(b)):initial.providers, [cohortRows,remaining,initial.providers]);
  useEffect(() => { const next=retainAvailableProvider(provider,providers);if(next!==provider)setProvider(next); }, [provider,providers]);
  const matchingRows = useMemo(() => cohortRows.filter(model => (!provider || (model.provider ?? 'Unknown provider') === provider) &&
    (!search || (model.name+' '+model.family+' '+model.provider+' '+model.sourceModelId).toLowerCase().includes(search.toLowerCase().trim()))), [cohortRows,provider,search]);
  const selectedSet=useMemo(()=>new Set(selectedIds),[selectedIds]);
  const plotRows=useMemo(()=>showAllMeasured?cohortRows.filter(model=>!provider||(model.provider??'Unknown provider')===provider):cohortRows.filter(model=>selectedSet.has(model.id)&&(!provider||(model.provider??'Unknown provider')===provider)),[showAllMeasured,cohortRows,provider,selectedSet]);
  const series = useMemo(() => buildOverviewSeries(plotRows,metric,cohort,scale), [plotRows,metric,cohort,scale]);
  // The chart receives every measured record (it drops only nonplottable geometry itself), so an
  // all-zero Log view says "Nothing to plot on Log" instead of "no measurements selected".
  const frontierFiltered = useMemo(() => series.points.filter(point => !frontierOnly ||
    Object.values(series.frontierGroups).some(ids => ids.includes(point.id))), [series,frontierOnly]);
  const visibleSeries = useMemo(() => {const ids=new Set(frontierFiltered.map(point=>point.id));
    return {...series,frontierGroups:showPareto?series.frontierGroups:{},points:frontierFiltered,omittedFromLog:series.omittedFromLog.filter(point=>ids.has(point.id))};}, [series,frontierFiltered,showPareto]);
  const plottable = useMemo(() => plottableSeriesPoints(series), [series]);
  const visiblePoints = useMemo(() => plottableSeriesPoints(visibleSeries), [visibleSeries]);
  const omitted = useMemo(() => logOmissions(series.omittedFromLog, series.kind), [series]);
  const visibleFamilies = useMemo(() => [...new Set(visiblePoints.map(point=>point.family))].sort((a,b)=>a.localeCompare(b)), [visiblePoints]);
  const providerOf = useMemo(() => new Map(visiblePoints.map(point => [point.family, point.provider])), [visiblePoints]);
  const pointById = useMemo(() => new Map(series.points.map(point => [point.id, point])), [series]);
  const active = pointById.get(pinned ?? activeId ?? '') ?? null;
  const withMeasure = useMemo(() => cohortRows.filter(model => metric==='task-cost'
    ? typeof model.aaTaskCost==='number'&&model.aaTaskCost>0 : typeof model.priceBlended==='number').length, [cohortRows,metric]);
  const suggestedNow = useMemo(()=>remaining?suggestionIds(metric,cohort):initial.selectedIds,[models,metric,cohort,provider,remaining,initial.selectedIds]);
  const atSuggestion = !showAllMeasured && selectedIds.length===suggestedNow.length && suggestedNow.every(id=>selectedSet.has(id));
  const costAvailable = useMemo(()=>remaining?cohort !== UNKNOWN_VERSION && buildOverviewSeries(models,'task-cost',cohort).points.length>0:initial.costAvailable,[remaining,cohort,models,initial.costAvailable]);
  const comparisonUrl = useCallback((id:string) => `/explore?${new URLSearchParams({chart:metric,m:id,metric:'aa_intelligence_index',scale:series.scale}).toString()}`,[metric,series.scale]);
  const handlePin = useCallback((id:string)=>setPinned(current=>current===id?null:id),[]);
  const handleShowLinear = useCallback(()=>setScale('linear'),[]);
  const exactTableRows = useMemo(()=>series.points.map(point=><tr key={point.id} data-active={pinned===point.id}>
    <th scope="row"><button type="button" onClick={()=>{setPinned(point.id);setActiveId(point.id);}}>{point.label}</button><a className="overview-compare-link" href={comparisonUrl(point.modelId)} rel="nofollow">Chart</a></th>
    <td>{modelById.get(point.modelId)?.provider??'Unknown provider'}</td><td>{point.receipt.indexVersion??'Unknown'}</td><td>{String(point.x)}</td><td>{String(point.y)}</td>
    <td>{dateLabel(point.receipt.observedAt)}</td><td>{point.receipt.sourceUrl?<a href={point.receipt.sourceUrl} target="_blank" rel="noreferrer">{point.receipt.source}</a>:point.receipt.source}</td>
  </tr>),[series.points,pinned,comparisonUrl,modelById]);
  const excludedItems = useMemo(()=>series.excluded.map(item=><li key={item.modelId}>{modelById.get(item.modelId)?.name??item.modelId}: {item.reason}</li>),[series.excluded,modelById]);
  const pickerItems = useMemo(()=>remaining?matchingRows.slice(0,40).map(model=><li key={model.id}><label><input type="checkbox" checked={selectedSet.has(model.id)} onChange={()=>{customSelection.current=true;setSelectedIds(old=>old.includes(model.id)?old.filter(id=>id!==model.id):[...old,model.id]);setShowAllMeasured(false);}}/>{model.name} · {model.provider??'Unknown provider'}</label></li>):null,[remaining,matchingRows,selectedSet]);

  const chooseMetric=(next:OverviewMetric)=>{setMetric(next);if(!customSelection.current)setSelectedIds(suggestionIds(next,cohort));setActiveId(null);setPinned(null);};
  return <section className="overview-explorer compare-explorer" aria-label="AA Intelligence Index cost comparison">
    <header className="overview-chart-heading">
      <div className="chart-heading"><h2>Cost and Intelligence Index</h2></div>
      <div className="chart-controls" aria-label="Overview chart controls">
        <fieldset className="overview-metric-switch scale-buttons" inert={!remaining}><legend>Horizontal axis</legend>
          <button type="button" aria-pressed={metric==='task-cost'} disabled={!costAvailable} onClick={()=>chooseMetric('task-cost')}>Cost per task</button>
          <button type="button" aria-pressed={metric==='cost-intelligence'} onClick={()=>chooseMetric('cost-intelligence')}>Token price</button>
        </fieldset>
        <div className="overview-scale scale-buttons" role="group" aria-label="Horizontal axis scale">
          <button type="button" aria-pressed={series.scale==='linear'} onClick={()=>setScale('linear')}>Linear</button>
          <button type="button" aria-pressed={series.scale==='log'} onClick={()=>setScale('log')}>Log</button>
        </div>
        <button type="button" className="toggle-check pareto-toggle" aria-pressed={showPareto} onClick={()=>setShowPareto(!showPareto)}>Pareto line</button>
        <button type="button" className="toggle-check" aria-pressed={showLabels} onClick={()=>setShowLabels(!showLabels)}>Labels</button>
      </div>
    </header>
    {omitted.length?<div className="explorer-warning" role="status"><p>{logOmissionHeading(omitted,series.xLabel)}:</p>
      <ul className="omitted-log-list" aria-label="Records not plotted on Log">{omitted.slice(0,12).map(item=><li key={item.id}>{item.label}: {item.valueLabel}</li>)}</ul>
      {omitted.length>12?<p>{omitted.length-12} more are listed in the exact chart data.</p>:null}
      <button type="button" className="scale-notice-action" onClick={()=>setScale('linear')}>Show all on Linear</button></div>:null}
    <div className="overview-chart-wrap" onKeyDown={event=>{if(event.key==='Escape'){setPinned(null);setActiveId(null);}}}>
      <ComparisonChart series={visibleSeries} labels={showLabels} endpointLane compact activeId={active?.id??null} onPreview={setActiveId}
        onPin={handlePin} svgRef={svg} onShowLinear={handleShowLinear}/>
      <aside className="overview-family-key" aria-label="Visible model families">
        {visibleFamilies.map(family=>{const provider=providerOf.get(family),mark=providerIcon(provider,family);
          return <span key={family} title={family} data-active={active?.family===family||undefined}><i style={{background:labFamilyColor(family,provider)}}/>{mark?<img className={'overview-key-mark'+(mark.mono?' is-mono':'')} src={mark.src} alt="" width="14" height="14"/>:null}{family}</span>;})}
        {!visibleFamilies.length?<p>{frontierFiltered.length&&series.scale==='log'?'None of these records can be drawn on Log.':'No points match this cohort and metric.'}</p>:null}
      </aside>
      <ObservationDetails series={series} point={active} pinned={Boolean(pinned)} onPin={()=>setPinned(pinned?null:active?.id??null)} onClose={()=>{setPinned(null);setActiveId(null);}}/>
    </div>
    <div className="overview-footer">
      <p className="overview-plot-status" aria-live="polite">{visiblePoints.length} of {plottable.length} plotted points.{omitted.length?` ${omitted.length} measured ${omitted.length===1?'record is':'records are'} not plotted on Log.`:''}</p>
      <a className="overview-open-compare" href={`/explore?${new URLSearchParams({chart:metric}).toString()}`} rel="nofollow">Open in Explore</a>
    </div>
    <div className="overview-chart-controls" aria-label="Overview chart filters">
      <label>AA Index version<select value={cohort} inert={!remaining} onChange={event=>{setCohort(event.target.value);if(!customSelection.current)setSelectedIds(suggestionIds(metric,event.target.value));setActiveId(null);setPinned(null);}}>
        {!cohorts.length?<option value={UNKNOWN_VERSION}>No recorded version</option>:null}
        {cohorts.map(version=><option key={version} value={version}>{version===UNKNOWN_VERSION?'Unknown version':version}</option>)}
      </select></label>
      <label>Provider<select value={provider} inert={!remaining} onChange={event=>{setProvider(event.target.value);if(!customSelection.current)setSelectedIds(suggestionsFor(metric,cohort,event.target.value));setPinned(null);setActiveId(null);}}><option value="">All providers</option>
        {provider&&!providers.includes(provider)?<option value={provider}>Unavailable: {provider}</option>:null}{providers.map(value=><option key={value}>{value}</option>)}</select></label>
      <label className="overview-check"><input type="checkbox" checked={frontierOnly} onChange={event=>setFrontierOnly(event.target.checked)}/>Show Pareto models only</label>
      <label className="overview-check"><input type="checkbox" checked={showAllMeasured} inert={!remaining} onChange={event=>setShowAllMeasured(event.target.checked)}/>Show all measured models</label>
      <button type="button" inert={!remaining} disabled={atSuggestion} onClick={()=>{customSelection.current=false;setSelectedIds(suggestedNow);setShowAllMeasured(false);}}>Reset to suggested models</button>
    </div>
    {failed?<p role="status">Model catalog could not load. <button type="button" onClick={retry}>Retry</button></p>:null}
    <details className="overview-model-picker"><summary>Search, add, or remove models ({selectedIds.length} selected)</summary>
      <label>Find a model<input type="search" inert={!remaining} value={search} onChange={event=>setSearch(event.target.value)} placeholder="Search full model name"/></label>
      <ul>{pickerItems}</ul>
      {remaining&&!matchingRows.length?<p>No matching models.</p>:null}
      {!remaining&&!failed?<p role="status">Loading models…</p>:null}
      {remaining&&matchingRows.length>40?<p>Showing the first 40. Search to narrow.</p>:null}
    </details>
    {metric==='task-cost'?<details className="overview-methodology"><summary>How AA task cost is measured</summary>
      <p>A weighted average across AA’s Intelligence Index tasks, including input, cache, reasoning and answer tokens. It is a benchmark measure, not a prediction of what a real prompt costs.</p>
    </details>:<p className="overview-methodology-note">Blended price weights input and output 3:1.</p>}
    <dl className="overview-summary" aria-label="Selected cohort summary">
      <div><dt>{metric==='task-cost'?'With a cost per task':'With a token price'}</dt><dd>{(remaining?withMeasure:initial.withMeasure).toLocaleString('en-US')} of {(remaining?cohortRows.length:initial.cohortSize).toLocaleString('en-US')}</dd></div>
      <div><dt>Plotted for these axes</dt><dd>{plottable.length.toLocaleString('en-US')}</dd></div>
      <div><dt>Latest source observation</dt><dd>{dateLabel(remaining?overviewObservationDate(cohortRows,cohort):initial.observedAt)}</dd></div>
    </dl>
    {series.excluded.length?<details className="overview-excluded"><summary>{series.excluded.length.toLocaleString('en-US')} cohort records not plotted</summary>
      <ul>{excludedItems}</ul>
    </details>:null}
    <details className="overview-exact-data"><summary>Exact chart data ({series.points.length.toLocaleString('en-US')} records)</summary>
      <div className="exact-table-scroll"><table><caption>{series.yLabel} against {series.xLabel}. Values and receipt dates are from this record's source payload.</caption>
        <thead><tr><th scope="col">Model record</th><th scope="col">Provider</th><th scope="col">Index version</th><th scope="col">{series.xLabel}</th><th scope="col">Intelligence Index</th><th scope="col">Observed</th><th scope="col">Source</th></tr></thead>
        <tbody>{exactTableRows}</tbody>
      </table></div>
      {!series.points.length?<p>No measurements with both selected-axis values exist for this cohort.</p>:null}
    </details>
  </section>;
}
