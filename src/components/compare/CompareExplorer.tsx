import {benchmarkConditionOptions} from '../../lib/benchmark-condition-options';
import {formatDay} from '../../lib/format-utils';
import {comparisonParams} from '../../lib/compare-navigation';
import {displayedComparisonPoints} from '../../lib/compare-displayed-points';
import {validateBenchmarkAsset} from '../../lib/compare-benchmark-asset';
import {lazy,Suspense,useCallback,useEffect,useId,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {parseCompareState,hasExplicitCompareSelection,usesSuggestedCompareSelection,benchmarkStartingSelection,readBenchmarkCache,AA_METRIC_LABELS,scoreMetricOptions,changeScoreMetric,type CompareState,type CompareChart} from '../../lib/compare-state';
import {SCATTER_CHARTS,buildCompareSeries,epochScoreKey,combinedLogOmissions,logOmissionHeading,plottableSeriesPoints,type ExplorerModel} from '../../lib/compare-series';
import {currentConditionKey,epochConditionKey,type EpochObservation} from '../../lib/epoch-observations';
import {formatChartNumber} from '../../lib/compare-geometry';
import {seriesCsv,downloadText,downloadChartPng,downloadChartSvg,copyChartSvg,chartOnlyUrl,chartExportCaption} from '../../lib/compare-export';
import {availableCompareCharts,availableAaMetrics,selectAaBenchmarkModels,buildComparePresets,canonicalChartMenu,COMPARE_VIEW_LABELS} from '../../lib/compare-presets';
import {catalogMeasures,compactCatalog,expandCatalog,createMeasurementLoader,hiddenMaxIds,type CompareDelivery} from '../../lib/compare-delivery';
import {TASK_TIME,TASK_TIME_DETAIL,TASK_TIME_METHOD,TASK_TIME_METHOD_URL,recordedSeconds,withTaskTime} from '../../lib/compare-task-time';
import {choosesByCost,droppedNote,lineOutside,modelsFrom,openingModels} from '../../lib/compare-same-models';
import {displayName} from '../../lib/model-name-parts';
import {hiddenRuns,recordRow,runLevels} from '../../lib/benchmark-suggestions';
import {DEFAULT_OFF,levelRow,NONE_OFF,TOP_LEVELS,type LevelsOff} from '../../lib/levels';
import {benchmarkOpening,editSelection,levelsOf,levelView,restoreSelection,stillTaken,readLevelPool,MOST_SELECTED,type LevelPool,type LevelView,type MeasureLevels} from '../../lib/level-view';
import {isOwnChoice,keepMax,levelsOff,markEntry,onLevelPress,showLevels,writeLevels} from '../../lib/max-reasoning-setting';
import {maxState,useLate,useLevelsOff,useTakeOver} from '../../lib/use-max-reasoning';
import {usePageData} from '../../lib/use-page-data';
import {toggleCompareFamilySelection,type FamilyBrowseSort} from '../../lib/compare-families';
import {browseRankingFor} from '../../lib/compare-browse-rank';
import {frontierReferenceDisplayCount,shouldShowFrontierReference} from '../../lib/compare-frontier-reference';
import {reasoningLabel} from '../../lib/compare-family-lines';
import {parseViewOptions,writeViewOptions,DEFAULT_VIEW_OPTIONS,type CompareViewOptions} from '../../lib/compare-view-options';
import {blendAxis,matchScores,parseScoreCsv,BLEND_MEASURES} from '../../lib/compare-custom-axis';
import {bestUnderBudget,dominators,newestDate,releasedBy,releaseMonths,stalenessTier} from '../../lib/chart-overlays';
import {isAutomaticCandidate} from '../../lib/automatic-selection';
import type {PlotZoom} from '../../lib/compare-geometry';
import type {CompareCustomAxis} from '../../lib/compare-series';
import {benchmarkPath} from '../../lib/site-routes';
import {useFamilyLink} from '../../lib/use-family-link';
import LevelsMenu from '../LevelsMenu';
import {loadOrReload} from '../../lib/lost-files';
import {fetchPageJson} from '../../lib/page-fetch';
import MaxReasoningButton from '../MaxReasoningButton';
import LevelsNotice from './LevelsNotice';
import ChartLayers,{type ScoreFileState} from './ChartLayers';
import CompareTable from './CompareTable';
import PinnedPair from './PinnedPair';
import RangeBars from './RangeBars';
import ComparisonChart from './ComparisonChart';
import ModelSelector,{type ComparePickerPreview} from './ModelSelector';
import ObservationDetails from './ObservationDetails';
/** Stands in for a view whose script did not arrive. A browser may remember that failure, so only a reload asks again; the address keeps the view. */
export const ViewMissing=()=><div className="explorer-workspace task-workspace"><div className="chart-panel task-loading">
  <p className="explorer-warning" role="status">This view could not load. The other views still work. <button type="button" onClick={()=>window.location.reload()}>Reload the page</button></p></div></div>;
// Its own rows and its own code, both fetched when its tab is first opened. Left uncaught, a failure here would take the whole explorer off the page.
const TaskSources=lazy(()=>loadOrReload('task-sources',()=>import('./TaskSources'),()=>new URLSearchParams(location.search).get('chart')==='task-sources').catch(()=>({default:ViewMissing as unknown as typeof import('./TaskSources').default})));
export type ExplorerBenchmark={slug:string;name:string;experimental?:boolean};
type Props={models:ExplorerModel[];benchmarks:ExplorerBenchmark[];defaultModelIds:string[];delivery?:CompareDelivery;pickerPreview?:ComparePickerPreview;catalogError?:boolean;onRetryCatalog?:()=>void;taskSourcesUrl?:string;still?:boolean;
  /** The file for any choice of levels but the page's own two, the menu's rows, and whether their numbers belong to this release. */
  levelsUrl?:string;levels?:MeasureLevels;levelsCounted?:boolean;
  /** The fingerprint of this data, and what reads its files (compare-release-client.ts). */
  dataRevision:string;read?:(url:string)=>Promise<Response>;
  /** Set while this explorer waits out of sight: called once it has drawn the visitor's view, so it can take the place of the one shown. */
  onDrawn?:()=>void};
const COPIED_NOTICE='Comparison link copied.';
const EMPTY_OBSERVATIONS:EpochObservation[]=[];
const EMPTY_SUGGESTED_IDS:string[]=[];
export default function CompareExplorer({models:initialModels,benchmarks,defaultModelIds,delivery:release,pickerPreview,catalogError=false,onRetryCatalog,taskSourcesUrl,levelsUrl,levels,levelsCounted=true,still=false,dataRevision,read,onDrawn}:Props){
  const catalogReady=!pickerPreview;
  const fullDelivery=useMemo(()=>release&&withTaskTime(release),[release]);
  const models=useMemo(()=>fullDelivery?expandCatalog(fullDelivery.catalog):initialModels,[fullDelivery,initialModels]);
  const modelById=useMemo(()=>new Map(models.map(model=>[model.id,model])),[models]);
  const [loaded,setLoaded]=useState(()=>new Map(initialModels.map(model=>[model.id,model])));
  const loader=useMemo(()=>catalogReady&&fullDelivery?createMeasurementLoader(fullDelivery.revision,models,read):null,[catalogReady,fullDelivery,models,read]);
  const [failedMeasurementIds,setFailedMeasurementIds]=useState<string[]>([]);
  const charts=useMemo(()=>canonicalChartMenu([...(fullDelivery?.charts.map(chart=>chart.id)??[...availableCompareCharts(models).map(chart=>chart.id),...(models.some(model=>recordedSeconds(model.aaTaskSeconds)!==null)?[TASK_TIME]:[])]),...(taskSourcesUrl?['task-sources']:[])]),[fullDelivery,models,taskSourcesUrl]);
  const taskCsv=useRef<(()=>string)|null>(null);
  const defaultChart=charts.some(chart=>chart.id==='task-cost')?'task-cost':'cost-intelligence';
  // Keep server render and hydration byte-for-byte aligned; saved URL state is
  // applied by the mount effect below after React hydrates this default tree.
  const [state,setState]=useState(()=>parseCompareState(new URLSearchParams(),models,defaultModelIds,defaultChart));
  const epochSlug=state.chart==='benchmark'&&state.metricId.startsWith('epoch_')?state.metricId.slice(6):null;
  // The catalog and its measurements stay as they are; the levels only change what each view opens on.
  const chosenOff=useLevelsOff(),off=still?NONE_OFF:chosenOff,ownChoice=isOwnChoice(off);
  const [menuOpened,setMenuOpened]=useState(false);
  const needNumbers=menuOpened||ownChoice;
  const levelFile=usePageData<LevelPool>(levelsUrl,needNumbers,read);
  const fromFile=useMemo(()=>fullDelivery&&catalogReady?readLevelPool(levelFile.data,models,fullDelivery.revision):null,[levelFile.data,models,fullDelivery,catalogReady]);
  // Without a file for this data, the numbers come with its measurements.
  const [fromRelease,setFromRelease]=useState<ExplorerModel[]|null>(null),[releaseFailed,setReleaseFailed]=useState(false),[levelAttempt,setLevelAttempt]=useState(0);
  const askRelease=needNumbers&&Boolean(loader)&&!fromFile&&(!levelsUrl||levelFile.data!==null);
  useEffect(()=>{
    if(!askRelease||!loader)return;
    let cancelled=false;setReleaseFailed(false);
    loader.load(models.filter(model=>model.source==='aa').map(model=>model.id)).then(records=>{if(!cancelled)setFromRelease(records);},()=>{if(!cancelled)setReleaseFailed(true);});
    return()=>{cancelled=true;};
  },[askRelease,loader,models,levelAttempt]);
  const levelRecords=fromFile??fromRelease;
  const ownView=useMemo(()=>ownChoice&&levelRecords?levelView(fullDelivery,off,levelRecords):null,[ownChoice,fullDelivery,off,levelRecords]);
  const maxOn=maxState(off)!==false,pageView=useMemo(()=>levelView(fullDelivery,maxOn?NONE_OFF:DEFAULT_OFF)!,[fullDelivery,maxOn]);
  // A benchmark's runs, and token prices, need none of those numbers.
  const levelsReady=!ownChoice||ownView!==null||(catalogReady&&(epochSlug!==null||state.chart==='price'||state.chart==='task-sources'));
  // Until the numbers for a new choice are here, everything below keeps to the last one, out of sight.
  const appliedRef=useRef<{off:LevelsOff;view:LevelView}>({off:DEFAULT_OFF,view:pageView});
  const applied=useMemo(()=>levelsReady?{off,view:ownChoice?ownView??appliedRef.current.view:pageView}:appliedRef.current,[levelsReady,off,ownChoice,ownView,pageView]);
  appliedRef.current=applied;
  const delivery=applied.view.delivery;
  const presets=useMemo(()=>delivery?.presets??buildComparePresets(models),[delivery,models]);
  const [presetDescription,setPresetDescription]=useState('');
  // What "Clear selection" removed, so one press puts it back.
  const [cleared,setCleared]=useState<{modelIds:string[];missingModelIds:string[];taken:ReadonlySet<string>}|null>(null);
  // Scatter views open on the Pareto line and the leading model lines, each with its reasoning levels.
  const chosenFor=(chart:CompareChart)=>modelsFrom(chart,choosesByCost(delivery));
  const suggestedFor=(chart:CompareChart)=>openingModels(chart,applied.view,models);
  const defaultIdsFor=(chart:CompareChart,metric:string,history:boolean)=>chart==='benchmark'?benchmarkOpening(delivery,fullDelivery,metric,history)??defaultModelIds:suggestedFor(chart)??defaultModelIds;
  const pendingBenchmarkChoice=useRef<string|null>(null);
  // Every benchmark stays in the menu, also one the levels leave nothing of.
  const aaMetrics=useMemo(()=>fullDelivery?.aaBenchmarkSelections?Object.entries(fullDelivery.aaBenchmarkSelections).filter(([,groups])=>(state.includeHistory?groups.historical:groups.current).length).map(([key])=>[key,AA_METRIC_LABELS[key]] as [string,string]):fullDelivery?.aaMetrics??availableAaMetrics(models,state.includeHistory),[fullDelivery,models,state.includeHistory]);
  const [benchmarkCache,setBenchmarkCache]=useState<Record<string,EpochObservation[]>>({});
  const [loadState,setLoadState]=useState('');const [loadFailed,setLoadFailed]=useState(false);const [retryAttempt,setRetryAttempt]=useState(0);const [notice,setNotice]=useState('');const [linkCopied,setLinkCopied]=useState(false);const copiedTimer=useRef<number|undefined>(undefined);
  useEffect(()=>()=>window.clearTimeout(copiedTimer.current),[]);
  const [hovered,setHovered]=useState<string|null>(null);const [pinned,setPinned]=useState<string|null>(null);
  // Display layers: shareable through the link, but never part of the selection or the data.
  const [options,setOptions]=useState<CompareViewOptions>(DEFAULT_VIEW_OPTIONS);
  const optionsRef=useRef(options);optionsRef.current=options;
  const [embed,setEmbed]=useState(false);const embedRef=useRef(false);
  useEffect(()=>{
    if(!catalogReady){
      embedRef.current=new URLSearchParams(window.location.search).get('embed')==='1';
      setEmbed(embedRef.current);
    }
  },[catalogReady]);
  const [zoom,setZoom]=useState<PlotZoom|null>(null);const [solo,setSolo]=useState<string|null>(null);
  const [compareId,setCompareId]=useState<string|null>(null);const [armed,setArmed]=useState(false);
  const [scores,setScores]=useState<{axis:CompareCustomAxis;file:ScoreFileState}|null>(null);
  const [playing,setPlaying]=useState(false);const monthsRef=useRef<string[]>([]);
  const root=useRef<HTMLElement>(null);const detailsRef=useRef<HTMLDivElement>(null);
  const [filtersOpen,setFiltersOpen]=useState(false);const dialog=useRef<HTMLDialogElement>(null);
  const filterButton=useRef<HTMLButtonElement>(null);const svg=useRef<SVGSVGElement>(null);
  const customSelection=useRef(false);
  // Before the paint, so new levels never show with the last ones' models.
  useLayoutEffect(()=>{if(!catalogReady)return;const read=(moved?:Event)=>{if(moved){taken.current=new Set();pressed.current=null;}pendingBenchmarkChoice.current=null;setPresetDescription('');const params=new URLSearchParams(window.location.search),auto=usesSuggestedCompareSelection(params);if(params.get('auto')==='1'){params.delete('m');params.delete('models');}const defaults=auto?defaultIdsFor((params.get('chart') as CompareChart|null)??defaultChart,params.get('metric')??'aa_intelligence_index',params.get('history')==='1'):defaultModelIds;customSelection.current=hasExplicitCompareSelection(new URLSearchParams(window.location.search))&&!auto;if(auto&&params.get('chart')==='benchmark'&&params.get('metric')?.startsWith('epoch_'))pendingBenchmarkChoice.current=params.get('metric')!.slice(6);setState(parseCompareState(params,models,defaults,defaultChart));
      const viewOptions=parseViewOptions(params);optionsRef.current=viewOptions;setOptions(viewOptions);embedRef.current=params.get('embed')==='1';setEmbed(embedRef.current);setZoom(null);setSolo(null);setCompareId(null);setArmed(false);setPlaying(false);};
    read();setReadFor(applied);window.addEventListener('popstate',read);return()=>window.removeEventListener('popstate',read);},[catalogReady,models,defaultModelIds,defaultChart,applied]);
  const [readFor,setReadFor]=useState<typeof applied|null>(null);
  const observations=epochSlug?readBenchmarkCache(benchmarkCache,epochSlug)??EMPTY_OBSERVATIONS:EMPTY_OBSERVATIONS;
  useEffect(()=>{
    setLoadFailed(false);
    if(!epochSlug){setLoadState('');return;}
    const selectPending=(verified:typeof observations)=>{if(pendingBenchmarkChoice.current===epochSlug){pendingBenchmarkChoice.current=null;customSelection.current=false;setState(previous=>{if(previous.metricId!=='epoch_'+epochSlug)return previous;const saved=previous.conditionKey&&currentConditionKey(previous.conditionKey,verified[0]?.sourceKey);const next={...previous,...benchmarkStartingSelection(models,verified.filter(row=>!saved||epochConditionKey(row.conditions, row.sourceKey)===saved),previous.scoreMetricKey,levelsOff()),missingModelIds:[]};const url=new URL(window.location.href);url.search=keepMax(comparisonParams(next,true)).toString();window.history.replaceState(null,'',url);return next;});}};
    const cached=readBenchmarkCache(benchmarkCache,epochSlug);
    if(cached){setLoadState('');selectPending(cached);return;}
    if(!benchmarks.some(benchmark=>benchmark.slug===epochSlug)){setLoadState('Unknown benchmark in this link.');return;}
    const controller=new AbortController();setLoadState('Loading benchmark observations…');
    fetchPageJson('/api/compare-benchmarks/'+dataRevision+'/'+encodeURIComponent(epochSlug)+'.json',controller.signal,{fetchImpl:read})
      .then(payload=>{const verified=validateBenchmarkAsset(payload,epochSlug);
        setBenchmarkCache(previous=>({...previous,[epochSlug]:verified}));setLoadState('');
        selectPending(verified);})
      .catch(error=>{if(error.name!=='AbortError'){setLoadFailed(true);setLoadState('Benchmark data could not load. The other views still work.');}});
    return()=>controller.abort();
  },[epochSlug,benchmarkCache,benchmarks,retryAttempt,dataRevision,read,applied]);
  useEffect(()=>{if(filtersOpen&&!dialog.current?.open)dialog.current?.showModal();
    if(filtersOpen)dialog.current?.querySelector<HTMLInputElement>('input[type="search"]')?.focus();
    if(!filtersOpen&&dialog.current?.open){dialog.current.close();filterButton.current?.focus();}},[filtersOpen]);
  const scatterView=SCATTER_CHARTS.includes(state.chart);
  // The records whose levels are off. A benchmark's runs carry their levels in their names, so those are read here.
  const viewRows=useMemo(()=>observations.filter(row=>(!state.scoreMetricKey||epochScoreKey(row)===state.scoreMetricKey)&&(!state.conditionKey||epochConditionKey(row.conditions,row.sourceKey)===state.conditionKey)),[observations,state.scoreMetricKey,state.conditionKey]);
  const measure=state.chart==='benchmark'?state.metricId:state.chart;
  const hiddenIn=(at:{off:LevelsOff;view:LevelView})=>epochSlug?hiddenRuns(models,viewRows,at.off):new Set([chosenFor(state.chart),measure].flatMap(name=>[...at.view.hidden(name)]));
  // Until the catalog is here, the page itself says which of the rows it opens on are Max.
  const leftOut=useMemo(()=>pickerPreview?new Set(maxOn?[]:pickerPreview.leftOut):hiddenIn(applied),[pickerPreview,maxOn,epochSlug,models,viewRows,applied,state.chart,measure]);
  // Each menu row, with how many records of this view are at that level.
  const levelRows=useMemo(()=>epochSlug?runLevels(models,viewRows):levelRecords?levelsOf(levelRecords,measure):(levels?.[measure]??[]).map(row=>levelsCounted?row:{...row,count:null}),[epochSlug,models,viewRows,levelRecords,measure,levels,levelsCounted]);
  const byTaskSource=state.chart==='task-sources'&&Boolean(taskSourcesUrl);
  const ownLine=scatterView?delivery?.suggestedModelIds?.[state.chart]??EMPTY_SUGGESTED_IDS:EMPTY_SUGGESTED_IDS;
  const frontierReferenceIds=useMemo(()=>customSelection.current?ownLine:lineOutside(ownLine,state.modelIds),[ownLine,state.modelIds]);
  const frontierCoverage=delivery?.suggestionFrontierCounts?.[state.chart];
  const selectedIdSet=useMemo(()=>new Set(state.modelIds),[state.modelIds]);
  const failedIdSet=useMemo(()=>new Set(failedMeasurementIds),[failedMeasurementIds]);
  const unresolvedIds=useMemo(()=>state.modelIds.filter(id=>!loaded.has(id)&&modelById.get(id)?.detailAvailable),[state.modelIds,loaded,modelById]);
  const frontierUnresolvedIds=useMemo(()=>frontierReferenceIds.filter(id=>!selectedIdSet.has(id)&&!loaded.has(id)&&modelById.get(id)?.detailAvailable),[frontierReferenceIds,selectedIdSet,loaded,modelById]);
  // The timeline replays every current AA record, so it needs measurements beyond the selection.
  const timelineRequested=scatterView&&options.asOf!==null;
  const timelinePoolIds=useMemo(()=>timelineRequested?models.filter(model=>model.source==='aa'&&model.current===true&&model.detailAvailable!==false&&!leftOut.has(model.id)).map(model=>model.id):EMPTY_SUGGESTED_IDS,[models,timelineRequested,leftOut]);
  const timelineUnresolvedIds=useMemo(()=>timelinePoolIds.filter(id=>!loaded.has(id)),[timelinePoolIds,loaded]);
  const pendingIds=useMemo(()=>[...new Set([...unresolvedIds,...frontierUnresolvedIds,...timelineUnresolvedIds])].filter(id=>!failedIdSet.has(id)),[unresolvedIds,frontierUnresolvedIds,timelineUnresolvedIds,failedIdSet]);
  const failedSelectedIds=useMemo(()=>unresolvedIds.filter(id=>failedIdSet.has(id)),[unresolvedIds,failedIdSet]);
  const pendingKey=useMemo(()=>pendingIds.slice().sort().join('\n'),[pendingIds]);
  // The page holds the chart area for a link with its own view until that view and its numbers are in,
  // so a loading line never sits above the chart and then leaves.
  const waitsForLevels=!levelsReady,failedLevels=waitsForLevels&&(catalogError||levelFile.failed||releaseFailed);
  const late=useLate(waitsForLevels&&!failedLevels,levelAttempt),lostLevels=failedLevels||late;
  const retryLevels=()=>{if(catalogError){onRetryCatalog?.();return;}setLevelAttempt(attempt=>attempt+1);setReleaseFailed(false);if(!levelFile.data)levelFile.retry();};
  const viewDrawn=readFor===applied&&(levelsReady||lostLevels)&&!pendingIds.length&&loadState!=='Loading benchmark observations…';
  useEffect(()=>{if(viewDrawn)onDrawn?.();},[viewDrawn,onDrawn]);
  useEffect(()=>{if(onDrawn||(!viewDrawn&&!catalogError))return;
    // Settle the new view's styles while its transitions are still off, so nothing fades from the default view.
    root.current?.getBoundingClientRect();const page=document.documentElement.dataset;delete page.viewPending;delete page.viewLate;},[viewDrawn,catalogError,onDrawn]);
  // Without the catalog this drawing has no Max to show, but it does have the notice and the Retry button.
  useTakeOver(off,!onDrawn&&(viewDrawn||catalogError));
  const failedReferenceIds=frontierUnresolvedIds.filter(id=>failedMeasurementIds.includes(id));
  const measurementStatus=pendingIds.length?'Loading comparison measurements…':failedSelectedIds.length?'Some selected measurements could not load. Retry, or reload for the latest data.':failedReferenceIds.length?'The current Pareto line reference could not be fully loaded.':'';
  useEffect(()=>{
    if(!loader||!pendingKey)return;
    let cancelled=false;const ids=pendingKey.split('\n');
    loader.loadPartial(ids).then(({records,failedIds})=>{if(cancelled)return;
      setLoaded(previous=>new Map([...previous,...records.map(model=>[model.id,model] as const)]));
      const recovered=new Set(records.map(model=>model.id));
      setFailedMeasurementIds(previous=>[...new Set([...previous.filter(id=>!recovered.has(id)),...failedIds])]);
    }).catch(()=>{if(!cancelled)setFailedMeasurementIds(previous=>[...new Set([...previous,...ids])]);});
    return()=>{cancelled=true;};
  },[loader,pendingKey]);
  const measuredModels=useMemo(()=>models.filter(model=>!delivery||!model.detailAvailable||loaded.has(model.id)).map(model=>loaded.get(model.id)??model),[models,loaded,delivery]);
  const timelinePool=useMemo(()=>{
    if(!timelineRequested)return {models:[] as ExplorerModel[],undated:0,version:null as string|null};
    const pool=new Set(timelinePoolIds);
    const eligible=measuredModels.filter(model=>pool.has(model.id)&&isAutomaticCandidate(model)&&typeof model.intelligence==='number'&&model.indexVersion);
    // One index version only, so the replay follows a single comparable Pareto line.
    const version=eligible.map(model=>model.indexVersion!).sort((a,b)=>a.localeCompare(b,'en',{numeric:true})).at(-1)??null;
    const cohort=eligible.filter(model=>model.indexVersion===version);
    return {models:cohort.filter(model=>model.releaseDate),undated:cohort.filter(model=>!model.releaseDate).length,version};
  },[timelineRequested,timelinePoolIds,measuredModels]);
  const months=useMemo(()=>releaseMonths(timelinePool.models.map(model=>model.releaseDate)),[timelinePool]);
  monthsRef.current=months;
  const timelineOn=timelineRequested&&months.length>1;
  const asOfMonth=timelineOn?(months.includes(options.asOf!)?options.asOf!:months[months.length-1]):null;
  const effectiveState=useMemo(()=>timelineOn?{...state,includeHistory:false,frontier:true,modelIds:timelinePool.models.filter(model=>releasedBy(model.releaseDate,asOfMonth!)).map(model=>model.id)}:state,
    [state,timelineOn,timelinePool,asOfMonth]);
  const shownIds=useMemo(()=>new Set(effectiveState.modelIds),[effectiveState]);
  // A visitor's own vertical axis: their weighting, or their scores. Weights win when both are set.
  const blend=useMemo(()=>{
    if(!scatterView||!options.weights)return null;
    // The timeline rescales across every record it will ever show, so points hold still from month to month.
    const scope=timelineOn?timelinePool.models:measuredModels.filter(model=>shownIds.has(model.id)&&model.source==='aa'&&(effectiveState.includeHistory||model.current!==false));
    // Scores from different index versions are not on one scale, so only the newest version shown is blended.
    const version=scope.map(model=>model.indexVersion).filter((value):value is string=>Boolean(value)).sort((a,b)=>a.localeCompare(b,'en',{numeric:true})).at(-1);
    const comparable=scope.filter(model=>model.indexVersion===version);
    const axis=blendAxis(comparable,options.weights);
    return {...axis,missing:axis.missing+(scope.length-comparable.length)};
  },[scatterView,options.weights,measuredModels,shownIds,effectiveState.includeHistory,timelineOn,timelinePool]);
  const blendAvailable=useMemo(()=>new Set(BLEND_MEASURES.filter(measure=>measuredModels.some(model=>shownIds.has(model.id)&&typeof measure.read(model)==='number')).map(measure=>measure.key)),[measuredModels,shownIds]);
  const customY=scatterView?blend??scores?.axis??null:null;
  const seriesOptions=useMemo(()=>({workload:options.workload,customY}),[options.workload,customY]);
  const series=useMemo(()=>buildCompareSeries({models:measuredModels,observations},effectiveState,seriesOptions),[measuredModels,observations,effectiveState,seriesOptions]);
  // Everything the replay will ever show, so the axes hold still and today's Pareto line stays in view.
  const timelineToday=useMemo(()=>timelineOn?buildCompareSeries({models:measuredModels,observations},{...effectiveState,modelIds:timelinePool.models.map(model=>model.id)},seriesOptions):null,
    [timelineOn,measuredModels,observations,effectiveState,timelinePool,seriesOptions]);
  const ghostLine=useMemo(()=>{if(!timelineToday)return undefined;const ids=new Set(Object.values(timelineToday.frontierGroups).flat());
    return timelineToday.points.filter(point=>ids.has(point.id)).sort((a,b)=>a.x-b.x).map(point=>({x:point.x,y:point.y}));},[timelineToday]);
  // Menus are native <details>. Escape and a press outside close them; with none open, Escape releases a pinned point.
  useEffect(()=>{
    const menus=()=>[...(root.current?.querySelectorAll<HTMLDetailsElement>('details.export-menu[open],details.axis-menu[open],details.family-filter-options[open],details.rail-presets[open]')??[])];
    const onKey=(event:KeyboardEvent)=>{
      if(event.key!=='Escape'||event.defaultPrevented)return;
      const open=menus();
      if(open.length){open.forEach(menu=>{menu.open=false;menu.querySelector('summary')?.focus();});return;}
      if(dialog.current?.open)return;
      setPinned(null);setCompareId(null);setArmed(false);setSolo(null);
    };
    const onPress=(event:PointerEvent)=>{for(const menu of menus())if(!(event.target instanceof Node)||!menu.contains(event.target))menu.open=false;};
    document.addEventListener('keydown',onKey);document.addEventListener('pointerdown',onPress);
    return()=>{document.removeEventListener('keydown',onKey);document.removeEventListener('pointerdown',onPress);};
  },[]);
  // The record opens below the fold on a small screen, so bring it into view when a point is pinned. A phone has the numbers under the plot already.
  useEffect(()=>{
    if(!pinned||window.innerWidth>900||detailsRef.current?.parentElement?.querySelector<HTMLElement>('.point-dock')?.offsetParent)return;
    detailsRef.current?.scrollIntoView({block:'nearest',behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});
  },[pinned,compareId]);
  useEffect(()=>{
    if(!playing)return;
    const timer=window.setInterval(()=>{
      const all=monthsRef.current,index=all.indexOf(optionsRef.current.asOf??'');
      if(index<0||index>=all.length-1){setPlaying(false);return;}
      const next={...optionsRef.current,asOf:all[index+1]};optionsRef.current=next;setOptions(next);setPinned(null);setHovered(null);
      const url=new URL(window.location.href);url.search=writeViewOptions(new URLSearchParams(url.search),next).toString();window.history.replaceState(null,'',url);
    },750);
    return()=>window.clearInterval(timer);
  },[playing]);
  const suggestedIdsForChart=delivery?.suggestedModelIds?.[state.chart]??EMPTY_SUGGESTED_IDS;
  const frontierDisplayCount=frontierReferenceDisplayCount({scatterView,customSelection:customSelection.current,suggestedIds:suggestedIdsForChart,frontierReferenceIds});
  const referenceFrontier=useMemo(()=>!timelineOn&&shouldShowFrontierReference(state.frontier,frontierReferenceIds)?buildCompareSeries({models:measuredModels,observations},{...state,modelIds:frontierReferenceIds,frontier:true},seriesOptions):null,[measuredModels,observations,state,frontierReferenceIds,timelineOn,seriesOptions]);
  const displayedScale=series.scale;
  // One de-duplicated, named list of what Log cannot draw: selected records first, then
  // reference-frontier records that are not already part of the selection.
  const logNotice=useMemo(()=>combinedLogOmissions(series,referenceFrontier),[series,referenceFrontier]);
  const displayed=useMemo(()=>displayedComparisonPoints(series,referenceFrontier),[series,referenceFrontier]);
  const displayedById=useMemo(()=>new Map(displayed.points.map(point=>[point.id,point])),[displayed.points]);
  const active=displayedById.get(pinned??hovered??'')??null;
  const linkedFamily=useFamilyLink(active?.family??null);
  const visibleModels=models;
  const conditions=useMemo(()=>benchmarkConditionOptions(observations,state.scoreMetricKey),[observations,state.scoreMetricKey]);
  useEffect(()=>{
    const saved=state.conditionKey;
    if(!saved||conditions.includes(saved))return;
    const current=currentConditionKey(saved,observations[0]?.sourceKey);
    if(conditions.includes(current))setState(previous=>previous.conditionKey===saved?{...previous,conditionKey:current}:previous);
  },[conditions,observations,state.conditionKey]);
  const scoreMetrics=useMemo(()=>[...new Set(observations.map(epochScoreKey))].sort(),[observations]);
  const scoreOptions=scoreMetricOptions(scoreMetrics,state.scoreMetricKey);
  const unverifiedMembership=useMemo(()=>pickerPreview?.unverifiedMembership??visibleModels.some(model=>model.source==='aa'&&model.current===null),[pickerPreview?.unverifiedMembership,visibleModels]);
  const rowOf=(id:string)=>{const model=modelById.get(id);return !model?null:model.source==='aa'?levelRow(model.reasoning):recordRow(model);};
  const linkParams=(next:CompareState,automatic:boolean)=>{const params=writeViewOptions(keepMax(comparisonParams(next,automatic)),optionsRef.current);
    // A selection of the visitor's own names the levels it shows, so a copied address opens the same way.
    if(params.has('max')||params.has('off')||(!automatic&&next.modelIds.some(id=>TOP_LEVELS.has(rowOf(id)??''))))writeLevels(params);
    if(embedRef.current)params.set('embed','1');return params;};
  const updateOptions=(patch:Partial<CompareViewOptions>)=>{
    const next={...optionsRef.current,...patch};
    // Costing a workload changes the horizontal axis from dollars per million tokens to dollars per month.
    if(Object.hasOwn(patch,'workload')&&Boolean(patch.workload)!==Boolean(optionsRef.current.workload))next.budget=null;
    optionsRef.current=next;setOptions(next);
    if(['asOf','workload','weights','view'].some(key=>Object.hasOwn(patch,key)))setZoom(null);
    if(Object.hasOwn(patch,'asOf')){setPinned(null);setHovered(null);setCompareId(null);if(patch.asOf===null)setPlaying(false);}
    // Replace rather than push: dragging the budget or playing the timeline must not flood the history.
    const url=new URL(window.location.href);url.search=writeViewOptions(new URLSearchParams(url.search),next).toString();window.history.replaceState(null,'',url);
  };
  // The records a level took out of the visitor's own selection, which come back with it.
  const pressed=useRef<{leftOut:ReadonlySet<string>;off:LevelsOff}|null>(null),taken=useRef<ReadonlySet<string>>(new Set<string>());
  const [unfit,setUnfit]=useState<{count:number;ids:readonly string[]}|null>(null);
  const update=(patch:Partial<CompareState>,automatic=false)=>{
    if(patch.modelIds)taken.current=automatic?new Set():stillTaken(taken.current,state.modelIds,patch.modelIds,modelById);
    // A budget is a number in the horizontal axis's unit. A different view means a different unit, so it cannot carry over.
    if(patch.chart&&patch.chart!==state.chart&&optionsRef.current.budget!==null){const cleared={...optionsRef.current,budget:null};optionsRef.current=cleared;setOptions(cleared);}if(Object.hasOwn(patch,'modelIds'))customSelection.current=!automatic;if(['modelIds','metricId','scoreMetricKey','conditionKey','chart','includeHistory'].some(key=>Object.hasOwn(patch,key)))pendingBenchmarkChoice.current=null;setPresetDescription('');const next={...state,...patch,...(patch.chart&&patch.chart!==state.chart&&['price','benchmark'].includes(patch.chart)&&patch.scale===undefined?{scale:'linear' as const}:{})};setState(next);setPinned(null);setHovered(null);
    const keepAutomatic=automatic||(!Object.hasOwn(patch,'modelIds')&&!customSelection.current);const url=new URL(window.location.href);url.search=linkParams(next,keepAutomatic).toString();window.history.pushState(null,'',url);setZoom(null);setCompareId(null);setArmed(false);if(Object.hasOwn(patch,'chart')||Object.hasOwn(patch,'modelIds'))setSolo(null);};
  // A press on a level edits the visitor's own selection: its records at that level go, or the models in it bring theirs.
  // The same while the timeline shows other models, or the selection would come back at the old levels.
  const ownSelection=customSelection.current;
  useEffect(()=>onLevelPress(()=>{if(customSelection.current)pressed.current??={leftOut:actionsRef.current.leftOut,off:actionsRef.current.off};}),[]);
  useEffect(()=>{
    // Not before the address has been read for these levels: on Back and Forward the levels come first, and the selection is still the last one.
    if(!levelsReady||readFor!==applied||(epochSlug&&!observations.length))return;
    const was=pressed.current;pressed.current=null;
    if(!ownSelection)return;
    if(!was){
      // A link or a tick in the Models list can hold a record whose level is off. That level comes on, for this page alone.
      const rows=new Set(state.modelIds.filter(id=>leftOut.has(id)).flatMap(id=>rowOf(id)??[]));
      if(!rows.size)return;
      showLevels(rows);
      if(new URLSearchParams(window.location.search).has('max'))markEntry(levelsOff());
      return;
    }
    const edit=editSelection({selected:state.modelIds,models,was:was.leftOut,out:leftOut,taken:taken.current,rowOf,includeHistory:state.includeHistory});
    // The press wrote the new levels into this entry. When another one follows, Back has to find the old ones here.
    if(edit.changed){markEntry(was.off);update({modelIds:edit.modelIds});}
    taken.current=edit.taken;setUnfit(edit.unfit?{count:edit.unfit,ids:edit.changed?edit.modelIds:state.modelIds}:null);
  },[applied,readFor,leftOut,levelsReady,ownSelection,state.modelIds]);
  // Nothing for the button to do: a benchmark that ran no Max, or a view where it stands for nothing lower.
  const maxPressed=still||(catalogReady?maxState(off,levelRows):false);
  const maxRecords=useMemo(()=>epochSlug?hiddenRuns(models,viewRows):new Set([chosenFor(state.chart),measure].flatMap(name=>[...hiddenMaxIds(fullDelivery,name)])),[epochSlug,models,viewRows,fullDelivery,state.chart,measure]);
  const maxIdle=!maxRecords.size&&!(epochSlug&&!observations.length);
  const toggle=(id:string)=>update({modelIds:state.modelIds.includes(id)?state.modelIds.filter(value=>value!==id):[...state.modelIds,id].slice(0,100)});
  const chooseSuggested=(chart:CompareChart)=>{
    const ids=chart==='benchmark'?(epochSlug?benchmarkStartingSelection(models,observations,state.scoreMetricKey,applied.off).modelIds:
      benchmarkOpening(delivery,fullDelivery,state.metricId,state.includeHistory)??selectAaBenchmarkModels(measuredModels,state.metricId,8,state.includeHistory)):
      suggestedFor(chart);
    if(ids){update({chart,modelIds:ids,missingModelIds:[]},true);setPresetDescription(chosenFor(chart)!==chart?'Automatic selection: the same models as Cost per task. Free models are left out.':SCATTER_CHARTS.includes(chart)?'Automatic selection: the models on the Pareto line and the strongest current models. Free models are left out.':'Automatic selection. Free models are left out.');}
  };
  const changeChart=(chart:CompareChart)=>{if(!catalogReady)return;if(customSelection.current){update({chart});return;}if(chart==='benchmark'){const metric='aa_intelligence_index';const ids=benchmarkOpening(delivery,fullDelivery,metric,state.includeHistory)??selectAaBenchmarkModels(measuredModels,metric,8,state.includeHistory);update({chart,metricId:metric,modelIds:ids,missingModelIds:[]},true);return;}if(delivery?.suggestedModelIds?.[chart])chooseSuggested(chart);else update({chart});};
  // Phones swap the tab row for a menu; arrows and a sideways swipe on the heading move one view at a time.
  // The levels left nothing, as opposed to a selection the visitor cleared.
  const noneLeft=!displayed.points.length&&!pendingIds.length&&leftOut.size>0&&!state.modelIds.length&&(!ownSelection||taken.current.size>0);
  const pickerTitle=useId();
  const swipe=useRef<{x:number;y:number}|null>(null);
  const stepChart=(direction:number)=>{const next=charts[charts.findIndex(chart=>chart.id===state.chart)+direction];if(next)changeChart(next.id);};
  const [familyQuery,setFamilyQuery]=useState('');
  // One sort choice shared by the desktop rail and the mobile dialog.
  const [browseSort,setBrowseSort]=useState<FamilyBrowseSort>('recommend');
  const epochBenchmarkName=epochSlug?benchmarks.find(benchmark=>benchmark.slug===epochSlug)?.name:undefined;
  const loadedEpochRows=epochSlug?readBenchmarkCache(benchmarkCache,epochSlug)??null:null;
  // Ranks come from release metadata (AA) or the complete benchmark asset (Epoch), never from
  // whichever measurement chunks happen to be loaded for the current selection.
  const browseRanking=useMemo(()=>pickerPreview?{keys:pickerPreview.browseOrder,basis:pickerPreview.browseBasis}:browseRankingFor({models,ranks:delivery?.catalog?.browseRanks??null,chart:state.chart,metricId:state.metricId,
    observations:loadedEpochRows,scoreMetricKey:state.scoreMetricKey,conditionKey:state.conditionKey,benchmarkName:epochBenchmarkName}),
    [pickerPreview,models,delivery,state.chart,state.metricId,loadedEpochRows,state.scoreMetricKey,state.conditionKey,epochBenchmarkName]);
  const undoClear=()=>{
    if(!cleared)return;
    const back=restoreSelection(cleared,{models,out:leftOut,rowOf,includeHistory:state.includeHistory});
    update({modelIds:back.modelIds,missingModelIds:cleared.missingModelIds});taken.current=back.taken;setCleared(null);
  };
  const actionsRef=useRef({update,toggle,chooseSuggested,defaultIdsFor,setCleared,setPresetDescription,undoClear,state,leftOut,off});
  actionsRef.current={update,toggle,chooseSuggested,defaultIdsFor,setCleared,setPresetDescription,undoClear,state,leftOut,off};
  const onSelectorHistory=useCallback((includeHistory:boolean)=>{
    const {update:u,defaultIdsFor:d,state:s}=actionsRef.current;
    u({includeHistory,...(!customSelection.current&&s.chart==='benchmark'&&!s.metricId.startsWith('epoch_')?{modelIds:d(s.chart,s.metricId,includeHistory)}:{})},!customSelection.current);
  },[]);
  const onSelectorReset=useCallback(()=>{
    const {update:u,setCleared:sc,state:s}=actionsRef.current;
    sc({modelIds:s.modelIds,missingModelIds:s.missingModelIds,taken:taken.current});u({modelIds:[],missingModelIds:[]});
  },[]);
  const onSelectorUndoClear=useCallback(()=>actionsRef.current.undoClear(),[]);
  const onSelectorSuggested=useCallback(()=>{actionsRef.current.chooseSuggested(actionsRef.current.state.chart);},[]);
  const onSelectorPreset=useCallback((preset:typeof presets[number])=>{
    const {update:u,setPresetDescription:spd}=actionsRef.current;
    u({modelIds:preset.modelIds,missingModelIds:[],chart:preset.chart,metricId:preset.metricId,includeHistory:false,conditionKey:null,scoreMetricKey:null});spd(preset.description);
  },[]);
  const onSelectorToggleFamily=useCallback((ids:string[],checked:boolean)=>{
    const {update:u,state:s,leftOut:left}=actionsRef.current;
    u({modelIds:toggleCompareFamilySelection(s.modelIds,checked?ids.filter(id=>!left.has(id)):ids,checked)});
  },[]);
  const onSelectorToggle=useCallback((id:string)=>actionsRef.current.toggle(id),[]);
  const suggestedSelection=useMemo(()=>suggestedFor(state.chart)??EMPTY_SUGGESTED_IDS,[applied,models,state.chart]);
  const listMeasures=useMemo(()=>catalogMeasures(delivery?.catalog??compactCatalog(initialModels),delivery?.taskTime?.seconds),[delivery,initialModels]);
  const selectorProps=useMemo(()=>({preview:pickerPreview,measures:listMeasures,leftOut,models:visibleModels,selected:state.modelIds,suggestedIds:suggestedSelection,
    browseOrder:browseRanking.keys,browseBasis:browseRanking.basis,browseSort,onBrowseSort:setBrowseSort,includeHistory:state.includeHistory,chart:state.chart,metricId:state.metricId,
    onHistory:onSelectorHistory,query:familyQuery,onQuery:setFamilyQuery,
    presets,onReset:onSelectorReset,onUndoClear:cleared?onSelectorUndoClear:undefined,onSuggested:onSelectorSuggested,selectionNotice:presetDescription,
    onPreset:onSelectorPreset,onToggleFamily:onSelectorToggleFamily,onToggle:onSelectorToggle}),[
    pickerPreview,listMeasures,leftOut,visibleModels,state.modelIds,suggestedSelection,state.chart,browseRanking.keys,browseRanking.basis,browseSort,state.includeHistory,state.metricId,
    onSelectorHistory,familyQuery,presets,onSelectorReset,cleared,onSelectorUndoClear,onSelectorSuggested,presetDescription,
    onSelectorPreset,onSelectorToggleFamily,onSelectorToggle]);
  const chooseMeasured=()=>update(benchmarkStartingSelection(visibleModels,observations.filter(row=>!state.conditionKey||epochConditionKey(row.conditions, row.sourceKey)===state.conditionKey),state.scoreMetricKey,applied.off),true);
  const chooseBenchmark=(metricId:string)=>{const slug=metricId.startsWith('epoch_')?metricId.slice(6):null;const rows=slug?readBenchmarkCache(benchmarkCache,slug):null;if(!slug){update({metricId,conditionKey:null,scoreMetricKey:null,modelIds:benchmarkOpening(delivery,fullDelivery,metricId,state.includeHistory)??selectAaBenchmarkModels(measuredModels,metricId,8,state.includeHistory),missingModelIds:[]},true);return;}update({metricId,conditionKey:null,scoreMetricKey:null,...(rows?{...benchmarkStartingSelection(models,rows,null,applied.off),missingModelIds:[]}: {})},true);pendingBenchmarkChoice.current=rows?null:slug;};
  // A shared link names the choice, so it opens on this chart whatever the other person last picked.
  const sharedParams=()=>{const params=writeViewOptions(comparisonParams(state,!customSelection.current),optionsRef.current);return writeLevels(params);};
  const share=async()=>{try{const url=new URL(window.location.href);url.search=sharedParams().toString();
    await navigator.clipboard.writeText(url.href);setNotice(COPIED_NOTICE);setLinkCopied(true);window.clearTimeout(copiedTimer.current);
    copiedTimer.current=window.setTimeout(()=>{setLinkCopied(false);setNotice(current=>current===COPIED_NOTICE?'':current);},2000);}catch{setNotice('Copy the address bar to share this comparison.');}};
  const metricName=state.chart==='benchmark'?(epochSlug?benchmarks.find(item=>item.slug===epochSlug)?.name??state.metricId:
    AA_METRIC_LABELS[state.metricId]??state.metricId)+(state.scoreMetricKey?' · '+JSON.parse(state.scoreMetricKey).join(' · '):''):COMPARE_VIEW_LABELS.find(item=>item.id===state.chart)?.label??state.chart;
  const chartCaption=()=>chartExportCaption(exported,metricName,{scale:series.scale,axisLabel:series.kind==='scatter'?series.xLabel:series.yLabel,omitted:logNotice?[...logNotice.selected,...(exported===displayed.points?logNotice.reference:[])]:[]})+
    (asOfMonth?' · models released by '+asOfMonth.slice(0,7):'')+(customY?' · vertical axis: '+customY.label+' (the visitor’s own numbers)':'')+(options.workload?' · monthly cost for a stated workload':'')+(state.chart===TASK_TIME?' · time is '+TASK_TIME_METHOD:'');
  // A picture shows the whole chart at rest, so an open reading is put away for it and then comes back.
  const atRest=async(draw:()=>Promise<void>)=>{const held=pinned;setPinned(null);setHovered(null);
    // The other lines fade back in, which takes --dur-base.
    if(active)await new Promise(done=>window.setTimeout(done,350));
    try{await draw();}finally{setPinned(held);}};
  const exportSvg=async(copy:boolean)=>{if(!svg.current){setNotice('No chart can be exported in this state. Switch to the chart view or choose measured models.');return;}
    try{if(copy){await atRest(()=>copyChartSvg(svg.current!,chartCaption()));setNotice('Chart copied as SVG.');}else await atRest(()=>downloadChartSvg(svg.current!,chartCaption()));}
    catch{setNotice(copy?'This browser blocked the clipboard. Use “SVG chart” to download it instead.':'SVG export is unavailable in this browser. CSV export is still available.');}};
  const copyEmbed=async()=>{try{const url=new URL(window.location.href);url.search=sharedParams().toString();
    await navigator.clipboard.writeText(chartOnlyUrl(url.href));setNotice('Chart-only link copied. It opens this chart without the site navigation.');}catch{setNotice('This browser blocked the clipboard. Add embed=1 to the address to get the chart-only view.');}};
  const plotted=useMemo(()=>plottableSeriesPoints(series),[series]);
  // Dollars across the chart, which is what a budget and score per dollar need. Less time is better too, but it is not money.
  const costAxis=series.kind==='scatter'&&!series.higherXIsBetter&&state.chart!==TASK_TIME;
  // Start the budget in the middle of the plotted costs (geometric middle, since costs span orders of magnitude).
  const budgetStart=useMemo(()=>{
    if(!costAxis)return null;
    const positiveX=plotted.map(point=>point.x).filter(value=>value>0);
    return positiveX.length?Number(Math.sqrt(Math.min(...positiveX)*Math.max(...positiveX)).toPrecision(2)):null;
  },[costAxis,plotted]);
  const budgetText=useCallback((value:number)=>'$'+(value>=100?Math.round(value).toLocaleString('en-US'):value>=.1?value.toFixed(2):String(Number(value.toPrecision(2)))),[]);
  // One answer for the note, the ring on the chart and the slider's spoken text: every record drawn, whatever the zoom.
  const budgetBest=useMemo(()=>costAxis&&options.budget!==null?bestUnderBudget([...plotted,...displayed.referencePoints],options.budget):null,[costAxis,options.budget,plotted,displayed.referencePoints]);
  const monthName=(month:string)=>new Intl.DateTimeFormat('en-US',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(month));
  const monthEnd=(month:string)=>{const start=new Date(month);return new Date(Date.UTC(start.getUTCFullYear(),start.getUTCMonth()+1,0,23,59,59)).toISOString();};
  // "Today" for a static page is the newest observation on the chart, or the month the timeline is showing.
  const today=useMemo(()=>asOfMonth?monthEnd(asOfMonth):newestDate(displayed.points.map(point=>point.receipt.observedAt)),[asOfMonth,displayed.points]);
  const staleCount=useMemo(()=>displayed.points.filter(point=>stalenessTier(point.receipt.observedAt,today)>0).length,[displayed.points,today]);
  // A range needs a cost axis. On any other view the choice falls back to the scatter.
  const rangeAvailable=state.chart==='task-cost'||state.chart==='total-cost';
  const view=series.kind==='scatter'?options.view==='range'&&!rangeAvailable?'chart':options.view:options.view==='table'?'table':'chart';
  // Bars and Range draw the selection alone, without the Pareto line's other models.
  const exported=view==='bars'||view==='range'?series.points:displayed.points;
  // Bars rank the horizontal measure (cost or speed), best first; the scatter already shows the score.
  const barsSeries=useMemo(()=>series.kind!=='scatter'?series:{...series,kind:'bars' as const,yLabel:series.xLabel,frontierGroups:{},
    points:[...series.points].sort((a,b)=>(series.higherXIsBetter?b.x-a.x:a.x-b.x)||a.id.localeCompare(b.id)).map((point,index)=>({...point,x:index,y:point.x,unit:series.xLabel}))},[series]);
  const beatenBy=useMemo(()=>series.kind==='scatter'&&view==='chart'&&active?dominators(active,displayed.points,series.higherXIsBetter):undefined,[series.kind,series.higherXIsBetter,view,active,displayed.points]);
  const pairFirst=pinned&&compareId?displayedById.get(pinned)??null:null;
  const pairSecond=pairFirst&&compareId?displayedById.get(compareId)??null:null;
  // Each source once, with its link and the newest date among the records drawn.
  const sourceLinks=useMemo(()=>{const bySource=new Map<string,{url:string|null;date:string;time:number}>();
    for(const {receipt} of series.points){const held=bySource.get(receipt.source),date=receipt.observedAt??receipt.fetchedAt??'',time=date?Date.parse(date):NaN;
      if(!held)bySource.set(receipt.source,{url:receipt.sourceUrl,date,time});
      else if(Number.isFinite(time)?(!Number.isFinite(held.time)||time>held.time):(!Number.isFinite(held.time)&&date>held.date)){held.date=date;held.time=time;}}
    return [...bySource].map(([source,{url,date}],index)=><span key={source}>{index?', ':''}{url?<a href={url} target="_blank" rel="noreferrer">{source}</a>:source}{date?' '+formatDay(date):''}</span>);},[series.points]);
  const exactTableRows=useMemo(()=>displayed.points.map(point=><tr key={point.id} data-active={pinned===point.id}><th scope="row"><button type="button" onClick={()=>setPinned(point.id)}>{point.label}</button></th>
    <td>{displayed.referenceIds.has(point.id)?'Pareto reference':'Selected'}</td><td>{reasoningLabel(point.reasoning)}</td><td>{series.kind==='scatter'?formatChartNumber(point.x):point.series}</td><td>{formatChartNumber(point.y)} {point.unit}</td>
    {epochSlug?<td>{point.receipt.conditions?Object.entries(point.receipt.conditions).map(([key,value])=>key+': '+value).join(' · '):'Not recorded'}</td>:null}
    <td>{point.receipt.sourceUrl?<a href={point.receipt.sourceUrl} target="_blank" rel="noreferrer">{point.receipt.source}</a>:point.receipt.source}</td>
    <td>{point.receipt.observedAt?formatDay(point.receipt.observedAt):'Not recorded'}</td></tr>),[displayed,pinned,series.kind,epochSlug]);
  // A chart that shares its models with another names the ones it cannot draw. The timeline picks its own models.
  const dropped=useMemo(()=>timelineOn?null:droppedNote(state.chart,measuredModels.filter(model=>selectedIdSet.has(model.id)&&model.current!==false)),[timelineOn,state.chart,measuredModels,selectedIdSet]);
  const excluded=useMemo(()=>series.excluded.filter(item=>!dropped?.named.has(item.modelId)),[series.excluded,dropped]);
  const excludedItems=useMemo(()=>excluded.map((item,index)=><li key={item.modelId+index}>{modelById.get(item.modelId)?.name??item.modelId}: {item.reason}</li>),[excluded,modelById]);
  // Every current model with a score, and which of them have no time to plot.
  const untimed=useMemo(()=>{if(state.chart!==TASK_TIME)return null;const scored=models.filter(model=>model.source==='aa'&&model.current===true&&typeof listMeasures.get(model.id)?.intelligence==='number');
    return {total:scored.length,models:scored.filter(model=>listMeasures.get(model.id)!.seconds===undefined)};},[state.chart,models,listMeasures]);
  const onChartShowLinear=useCallback(()=>actionsRef.current.update({scale:'linear'}),[]);
  const onChartBudget=useCallback((value:number)=>updateOptions({budget:Number(value.toPrecision(4))}),[]);
  const chartOverlays=useMemo(()=>({budget:costAxis?options.budget:null,budgetBestId:budgetBest?.id??null,budgetBestLabel:budgetBest?.label,onBudget:onChartBudget,budgetLabel:budgetText,valueLines:costAxis&&options.valueLines,sizeBySpeed:options.sizeBySpeed,
    zoom,onZoom:setZoom,soloFamily:solo,onSolo:setSolo,compareId,today,ghostLine,ghostLabel:ghostLine?'Pareto line today':undefined,domainPoints:timelineToday?.points,frontierFocus:timelineOn,held:pinned!==null}),[
    costAxis,options.budget,budgetBest?.id,budgetBest?.label,onChartBudget,budgetText,options.valueLines,options.sizeBySpeed,
    zoom,solo,compareId,today,ghostLine,timelineToday?.points,timelineOn,pinned]);
  const dismiss=useCallback(()=>{setPinned(null);setHovered(null);setArmed(false);setCompareId(null);},[]);
  const pin=useCallback((id:string,extend?:boolean)=>{
    if((extend||armed)&&pinned&&pinned!==id){setCompareId(id);setArmed(false);return;}
    setCompareId(null);setArmed(false);setPinned(pinned===id?null:id);
  },[armed,pinned]);
  const loadScores=async(file:File|null)=>{
    if(!catalogReady)return;
    if(!file){setScores(null);return;}
    if(file.size>2_000_000){setNotice('That file is larger than 2 MB. Use a CSV with one row per model.');return;}
    try{
      const parsed=parseScoreCsv(await file.text());
      const axis=matchScores(parsed.rows,models.filter(model=>model.source==='aa'&&model.current!==false),'Your score ('+file.name+')');
      setScores({axis,file:{fileName:file.name,matched:axis.matched,unmatched:axis.unmatched,problems:parsed.problems}});
      if(optionsRef.current.weights)updateOptions({weights:null});
      setNotice(axis.matched?'Your scores are on the vertical axis for the selected models. They stay in this browser.':'No row matched a model record exactly. Check the names against the Models list.');
    }catch{setNotice('That file could not be read as text.');}
  };
  const timelineNote=!timelineRequested?'':pendingIds.length?'Loading release dates…':!timelineOn?'Release dates are not recorded for enough of these records to replay.':
    `${effectiveState.modelIds.length} of ${timelinePool.models.length} models measured under index version ${timelinePool.version} had been released by the end of ${monthName(asOfMonth!)}.`+
    (timelinePool.undated?` ${timelinePool.undated} with no release date are left out.`:'');
  const togglePlay=()=>{if(playing){setPlaying(false);return;}
    if(months.indexOf(asOfMonth??'')>=months.length-1)updateOptions({asOf:months[0]});setPlaying(true);};
  const chartNotes=[
    unfit&&unfit.ids===state.modelIds?`${unfit.count} more ${unfit.count===1?'record':'records'} at this level did not fit. A selection holds ${MOST_SELECTED} at most.`:null,
    dropped?.text??null,
    budgetBest?`Under ${budgetText(options.budget!)} (${series.xLabel}), the highest ${series.yLabel} shown is ${budgetBest.label} at ${formatChartNumber(budgetBest.y)}.`:
      costAxis&&options.budget!==null?`Nothing shown costs ${budgetText(options.budget)} or less. Drag the budget line right.`:null,
    costAxis&&options.valueLines&&view==='chart'?'Each value line joins points with the same score per dollar.':null,
    options.sizeBySpeed&&series.kind==='scatter'&&view==='chart'?'Point size is output speed. Points with no speed keep the standard size.':null,
    customY?`Vertical axis: ${customY.label}. These are your numbers, not an AI Stats score.`:null,
    options.workload&&state.chart==='cost-intelligence'?`Horizontal axis: 30 days at ${formatChartNumber(options.workload.inputTokensPerDay/1e6)}M input and ${formatChartNumber(options.workload.outputTokensPerDay/1e6)}M output tokens a day, at each record’s list price.`:null,
    staleCount&&series.kind==='scatter'&&view==='chart'?`${staleCount} faded ${staleCount===1?'point is':'points are'} over two weeks older than the newest record.`:null,
  ].filter((note):note is string=>Boolean(note));
  // Every publisher benchmark with runs, and every AA measure with a current value, has its own page.
  const benchmarkPage=state.chart!=='benchmark'?null:epochSlug?(benchmarks.some(item=>item.slug===epochSlug)?benchmarkPath(epochSlug):null):!state.includeHistory&&aaMetrics.some(([key])=>key===state.metricId)?benchmarkPath(state.metricId):null;
  // While the numbers for new levels are away, or did not come, what is held here is the last choice's chart.
  const nothingToExport=waitsForLevels||!displayed.points.length||pendingIds.length>0;
  const exportPng=async()=>{if(!svg.current){setNotice('No chart can be exported in this state. Switch to Linear or choose measured models.');return;}try{await atRest(()=>downloadChartPng(svg.current!,chartCaption()));}
    catch{setNotice('Image export is unavailable in this browser. CSV export is still available.');}};
  return <section ref={root} className="compare-explorer" aria-label="Model explorer" data-embed={embed?'true':undefined} data-view={view}>
    <div className="explorer-title"><h1>Explore</h1><span className="chart-actions"><button type="button" className="copy-link" onClick={share}><svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d={linkCopied?'m3 8.5 3.2 3.2L13 4.8':'M6.7 9.3a2.7 2.7 0 0 0 3.9 0l2.1-2.1a2.7 2.7 0 0 0-3.9-3.9l-.7.7M9.3 6.7a2.7 2.7 0 0 0-3.9 0L3.3 8.8a2.7 2.7 0 0 0 3.9 3.9l.7-.7'} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/></svg><span>{linkCopied?'Link copied':'Copy link'}</span></button>
        <details className="export-menu"><summary>Export</summary><div>{byTaskSource?<button type="button" onClick={()=>{if(taskCsv.current)downloadText(taskCsv.current(),'ai-stats-per-task-by-source.csv');}}>CSV with sources</button>:<><button type="button" disabled={nothingToExport} onClick={()=>downloadText(seriesCsv(exported,{includeX:series.kind==='scatter',xLabel:series.xLabel,yLabel:series.yLabel,metricId:state.chart==='benchmark'?state.metricId:state.chart,metricName,scale:series.scale,omittedIds:series.omittedFromLog.map(point=>point.id),referenceIds:[...displayed.referenceIds],sizedBySpeed:view==='chart'&&options.sizeBySpeed}),'ai-stats-comparison.csv')}>CSV with sources</button>
          <button type="button" disabled={nothingToExport||view==='table'} onClick={exportPng}>PNG chart</button>
          <button type="button" disabled={nothingToExport||view==='table'} onClick={()=>void exportSvg(false)}>SVG chart</button>
          <button type="button" disabled={nothingToExport||view==='table'} onClick={()=>void exportSvg(true)}>Copy SVG</button></>}
          <button type="button" onClick={()=>void copyEmbed()}>Copy chart-only link</button></div></details></span>{byTaskSource?null:<button type="button" className="add-models-button" inert={!catalogReady} ref={filterButton} onClick={()=>setFiltersOpen(true)}>Models · {state.modelIds.length}</button>}</div>
    <div className="mobile-chart-row" inert={!catalogReady}>
    <label className="mobile-chart-choice"><span className="sr-only">Compare by</span><select value={charts.some(chart=>chart.id===state.chart)?state.chart:''} onChange={event=>changeChart(event.target.value as CompareChart)}>{!charts.some(chart=>chart.id===state.chart)?<option value="">Choose a chart</option>:null}{charts.map(chart=><option key={chart.id} value={chart.id}>{chart.label}</option>)}</select></label>
      <button type="button" className="chart-step" aria-label="Previous view" disabled={charts.findIndex(chart=>chart.id===state.chart)<=0} onClick={()=>stepChart(-1)}>
        <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M10 3 5 8l5 5" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round"/></svg></button>
      <button type="button" className="chart-step" aria-label="Next view" disabled={charts.findIndex(chart=>chart.id===state.chart)>=charts.length-1} onClick={()=>stepChart(1)}>
        <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="m6 3 5 5-5 5" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round"/></svg></button>
    </div>
    <nav className="chart-tabs" aria-label="Chart type" inert={!catalogReady}>{charts.map(chart=><button type="button" key={chart.id}
      data-label={chart.label} aria-pressed={state.chart===chart.id} onClick={()=>changeChart(chart.id)}>{chart.label}</button>)}</nav>
    {catalogError?<p className="explorer-warning" role="status">Model catalog could not load. <button type="button" onClick={onRetryCatalog}>Retry</button></p>:null}
    {!charts.some(chart=>chart.id===state.chart)?<p className="explorer-warning">This saved view has no recorded data. Choose another chart.</p>:null}
    {byTaskSource?<Suspense fallback={<div className="explorer-workspace task-workspace"><div className="chart-panel task-loading"><p role="status">Loading sources…</p></div></div>}>
      <p className="share-notice sr-only" role="status">{notice}</p>
      <TaskSources url={taskSourcesUrl!} read={read} options={options.task} onOptions={patch=>updateOptions({task:{...optionsRef.current.task,...patch}})} csvRef={taskCsv}/></Suspense>:
    <div className="explorer-workspace"><div className="chart-panel">
      <div className="chart-toolbar" onTouchStart={event=>{const touch=event.touches[0];swipe.current={x:touch.clientX,y:touch.clientY};}}
          onTouchEnd={event=>{const start=swipe.current,touch=event.changedTouches[0];swipe.current=null;if(!start)return;const dx=touch.clientX-start.x,dy=touch.clientY-start.y;
            if(Math.abs(dx)>56&&Math.abs(dx)>Math.abs(dy)*2)stepChart(dx<0?1:-1);}}>
        {/* The tab above already names every other view. A benchmark has a name of its own, and often a page. */}
        <h2 className={state.chart==='benchmark'?'chart-name':'sr-only'}>{benchmarkPage?<a href={benchmarkPage}>{metricName}</a>:metricName}</h2>
        <div className="chart-controls">
        {state.chart==='benchmark'?<label htmlFor="benchmark-selector">Benchmark<select id="benchmark-selector" value={epochSlug||aaMetrics.some(([key])=>key===state.metricId)?state.metricId:''} onChange={event=>chooseBenchmark(event.target.value)}>
          {!epochSlug&&!aaMetrics.some(([key])=>key===state.metricId)?<option value="">Choose a benchmark</option>:null}<optgroup label="Artificial Analysis">{aaMetrics.map(([key,label])=><option key={key} value={key}>{label}</option>)}</optgroup>
          <optgroup label="Benchmark publishers">{benchmarks.filter(benchmark=>!benchmark.experimental).map(benchmark=><option key={benchmark.slug} value={'epoch_'+benchmark.slug}>{benchmark.name}</option>)}</optgroup>
          {benchmarks.some(benchmark=>benchmark.experimental)?<optgroup label="Experimental">{benchmarks.filter(benchmark=>benchmark.experimental).map(benchmark=><option key={benchmark.slug} value={'epoch_'+benchmark.slug}>{benchmark.name}</option>)}</optgroup>:null}</select></label>:null}
        {epochSlug&&scoreOptions.visible?<label htmlFor="score-metric-selector">Score metric<select id="score-metric-selector" value={state.scoreMetricKey??''} onChange={event=>update(event.target.value?{...changeScoreMetric(event.target.value),...benchmarkStartingSelection(models,observations,event.target.value,applied.off)}:changeScoreMetric(''),true)}>
          <option value="">Choose a score metric</option>{scoreOptions.missing?<option value={state.scoreMetricKey!}>Unavailable saved metric</option>:null}{scoreMetrics.map(key=><option key={key} value={key}>{JSON.parse(key).join(' · ')}</option>)}</select></label>:null}
        {epochSlug&&(conditions.some(key=>key!=='[]')||(state.conditionKey&&!conditions.includes(state.conditionKey)))?<label htmlFor="condition-selector">Conditions<select id="condition-selector" value={state.conditionKey??''} onChange={event=>{const conditionKey=event.target.value||null;const automatic=!customSelection.current;update({...(automatic?benchmarkStartingSelection(models,observations.filter(row=>!conditionKey||epochConditionKey(row.conditions, row.sourceKey)===conditionKey),state.scoreMetricKey,applied.off):{}),conditionKey},automatic);}}>
          <option value="">All recorded runs</option>{state.conditionKey&&!conditions.includes(state.conditionKey)?<option value={state.conditionKey}>Unavailable saved conditions</option>:null}{conditions.map(key=><option value={key} key={key}>{key==='unknown'?'Not recorded':key==='[]'?'None recorded':JSON.parse(key).map(([name,value]:[string,unknown])=>name+': '+value).join(' · ')}</option>)}</select></label>:null}
        <div className="scale-buttons view-switch" role="group" aria-label="Show as">
          <button type="button" aria-pressed={view==='chart'} onClick={()=>updateOptions({view:'chart'})}>{series.kind==='scatter'?'Scatter':'Bars'}</button>
          {series.kind==='scatter'?<button type="button" aria-pressed={view==='bars'} onClick={()=>updateOptions({view:'bars'})}>Bars</button>:null}
          {rangeAvailable&&series.kind==='scatter'?<button type="button" aria-pressed={view==='range'} onClick={()=>updateOptions({view:'range'})}>Range</button>:null}
          <button type="button" aria-pressed={view==='table'} onClick={()=>updateOptions({view:'table'})}>Table</button></div>
        <div className="scale-buttons" role="group" aria-label="Horizontal axis scale"><button type="button" aria-pressed={displayedScale==='linear'} onClick={()=>update({scale:'linear'})}>Linear</button>
          <button type="button" aria-pressed={displayedScale==='log'} onClick={()=>update({scale:'log'})}>Log</button></div>
        {state.chart==='price'?null:<div className="level-tools"><MaxReasoningButton pressed={maxPressed} disabled={catalogReady&&maxIdle}/>{levelRows.length>1?<LevelsMenu rows={levelRows} onOpen={()=>setMenuOpened(true)}/>:null}</div>}
      </div>
      {view==='chart'?<ChartLayers options={options} onOptions={patch=>{if(catalogReady||!patch.asOf)updateOptions(patch);}} scatter={series.kind==='scatter'} costAxis={costAxis} canCostWorkload={state.chart==='cost-intelligence'}
        frontier={state.frontier} labels={state.labels} onFrontier={()=>update({frontier:!state.frontier})} onLabels={()=>update({labels:!state.labels})}
        budgetStart={budgetStart} months={months} timelineLoading={timelineRequested&&pendingIds.length>0} asOfMonth={asOfMonth} fallbackMonth={(today??new Date().toISOString()).slice(0,7)+'-01'} playing={playing} onPlay={togglePlay} timelineNote={timelineNote}
        zoomed={zoom!==null} onResetZoom={()=>setZoom(null)} scores={scores?.file??null} onScoreFile={file=>void loadScores(file)} blendMissing={blend?.missing??0} blendAvailable={blendAvailable}/>:null}</div>
      {armed&&active?<p className="compare-armed" role="status">Select a second point to set beside {active.label}. <button type="button" onClick={()=>setArmed(false)}>Cancel</button></p>:null}
      {/* The button already says the link was copied, so that one notice is for screen readers only and moves nothing. */}
      <p className={notice===COPIED_NOTICE?'share-notice sr-only':'share-notice'} role="status">{notice}</p>
      {chartNotes.length?<ul className="chart-notes" aria-live="polite">{chartNotes.map(note=><li key={note}>{note}</li>)}</ul>:null}
      {state.missingModelIds.length?<p className="explorer-warning">Unavailable models in this link: {state.missingModelIds.join(', ')}</p>:null}
      {measurementStatus?<p className={pendingIds.length?'explorer-warning is-loading':'explorer-warning'} role="status">{measurementStatus}</p>:null}
      {failedSelectedIds.length||failedReferenceIds.length?<button type="button" onClick={()=>setFailedMeasurementIds(previous=>previous.filter(id=>!state.modelIds.includes(id)&&!frontierReferenceIds.includes(id)))}>Retry measurements</button>:null}
      {loadState?<p className="explorer-warning" role="status">{loadState}</p>:null}
      {epochSlug&&scoreOptions.missing&&observations.length?<p className="explorer-warning">The saved score metric is no longer available. Choose a recorded score metric above.</p>:null}
      {loadFailed?<button type="button" onClick={()=>setRetryAttempt(value=>value+1)}>Retry benchmark</button>:null}
      {unverifiedMembership?<p className="explorer-warning">AA membership could not be verified. Records labeled Membership unverified may be retired.</p>:null}
      {logNotice?<div className="explorer-warning" role="status">
        {logNotice.selected.length?<p>{logOmissionHeading(logNotice.selected,logNotice.axis,'selected')}:</p>:null}
        {logNotice.selected.length?<ul className="omitted-log-list" aria-label="Selected records not plotted on Log">{logNotice.selected.map(item=><li key={item.id}>{item.label}: {item.valueLabel}</li>)}</ul>:null}
        {logNotice.reference.length?<p>{logOmissionHeading(logNotice.reference,logNotice.axis,'reference')}; positive Pareto points stay logarithmic:</p>:null}
        {logNotice.reference.length?<ul className="omitted-log-list" aria-label="Pareto reference records not plotted on Log">{logNotice.reference.map(item=><li key={item.id}>{item.label}: {item.valueLabel}</li>)}</ul>:null}
        <button type="button" className="scale-notice-action" onClick={()=>update({scale:'linear'})}>Show all on Linear</button>
      </div>:null}
      {series.mixedConditions?<p className="explorer-warning">These runs used different test settings. Choose conditions for a like-for-like view.</p>:null}
      {referenceFrontier?.points.length&&!series.points.length?<p className="explorer-warning">No selected records have measurements for this view. The current Pareto line is shown for reference.</p>:null}
      {frontierCoverage?.truncated?<p className="explorer-warning">Current Pareto line reference is limited to {frontierDisplayCount} of {frontierCoverage.total} compatible records by the 100-record selection limit.</p>:null}
      {epochSlug&&!series.points.length&&observations.length?<button className="choose-measured" type="button" onClick={chooseMeasured}>Select measured models</button>:null}
      <div className="chart-hold" data-wait={waitsForLevels&&!lostLevels||undefined} data-lost={lostLevels||undefined}>{lostLevels||noneLeft?<LevelsNotice off={off} onRetry={lostLevels?retryLevels:undefined}/>:
      view==='table'?<CompareTable series={series} points={displayed.points} referenceIds={displayed.referenceIds} activeId={active?.id??null} onPin={setPinned}/>:
      view==='range'?<RangeBars series={series} scale={displayedScale} activeId={active?.id??null} onPreview={setHovered} onPin={pin} svgRef={svg} onShowLinear={onChartShowLinear}/>:
      <ComparisonChart series={view==='bars'?barsSeries:series} referenceFrontier={view==='chart'?referenceFrontier??undefined:undefined} scale={displayedScale} labels={state.labels} endpointLane activeId={active?.id??null} linkedFamily={linkedFamily} onPreview={setHovered}
        onPin={pin} onDismiss={dismiss} svgRef={svg} onShowLinear={onChartShowLinear} overlays={chartOverlays}/>}</div>
      {pairFirst&&pairSecond?<PinnedPair series={series} first={pairFirst} second={pairSecond} onClose={()=>setCompareId(null)} onSwap={()=>{setPinned(compareId);setCompareId(pinned);}}/>:
      <div ref={detailsRef} className="observation-dock"><ObservationDetails series={series} point={pinned?active:null} pinned={Boolean(pinned)} onPin={()=>setPinned(pinned?null:active?.id??null)} onClose={()=>{setPinned(null);setHovered(null);setArmed(false);}}
        beatenBy={beatenBy} onInspect={id=>setPinned(id)} onCompare={view==='chart'&&series.kind==='scatter'?()=>setArmed(!armed):undefined} comparing={armed}/></div>}
      {pinned&&active&&displayed.referenceIds.has(active.id)?<p className="reference-inspection-note">On the Pareto line for reference. Not in your selection. <button type="button" onClick={()=>toggle(active.modelId)}>Add to selection</button></p>:null}
      <div className="source-strip"><span>{sourceLinks.length?<>Source: {sourceLinks}</>:'No measurements selected'}</span>
        {state.chart===TASK_TIME?<span className="time-method">Time is {TASK_TIME_METHOD}{delivery?.taskTime?.readAt?`, read ${formatDay(delivery.taskTime.readAt)}`:''}</span>:null}
        {series.omittedFromLog.length?<span>{series.omittedFromLog.length} omitted on Log</span>:null}
        {untimed?.models.length?<details><summary>No time for {untimed.models.length} of {untimed.total} current models</summary><ul>{untimed.models.map(model=><li key={model.id}>{displayName(model.name)}</li>)}</ul></details>:null}
        {excluded.length?<details><summary>{excluded.length} selected {excluded.length===1?'record has':'records have'} no value here</summary><ul>{excludedItems}</ul></details>:null}</div>
    </div><div className="desktop-family-rail" inert={!catalogReady}><ModelSelector {...selectorProps}/></div></div>}
    {embed?<p className="embed-credit"><a href="/explore" target="_blank" rel="noopener" onClick={event=>{const url=new URL(window.location.href);url.searchParams.delete('embed');event.currentTarget.href=url.href;}}>AI Stats</a> · sources and exact data on the full page</p>:null}
    <details className="explorer-methodology"><summary>Sources and calculations</summary>
      {byTaskSource?<><p>Each publisher runs its own tasks, so their numbers are never averaged or put on one axis. A cost or token count reported for a whole run is divided by its number of tasks.</p>
      <p>Merged first takes out how costly each source’s own tasks are, using the models the sources share. 1× is the middle model among those measured by two or more sources. The range runs from the lowest source to the highest after that adjustment.</p>
      <p>Models and reasoning levels are matched by a reviewed list of names. A name that is not on it stays apart, with one source.</p></>:<>
      <p>Task cost is Artificial Analysis’s weighted average cost across its Intelligence Index tasks, including input, cache, reasoning and answer tokens. It is a benchmark measure, not a real-world task price. Total evaluation cost is AA’s separate spend on the complete evaluation. Neither comes from token price.</p>
      <p>Time per task is <a href={TASK_TIME_METHOD_URL} target="_blank" rel="noreferrer">Artificial Analysis’s own figure</a>, {TASK_TIME_METHOD}. {TASK_TIME_DETAIL}</p>
      <p>The cost, time and token price charts open on the same models: the Pareto line for cost per task and the strongest current models.</p>
      <p>Blended price weights input and output tokens 3:1. Missing values are excluded and listed. A recorded zero stays zero.</p>
      <p>Automatic selections and Pareto lines leave out free models and zero-cost points. Free models stay in search and the Free text routes preset. A model is on the Pareto line when no other model scores at least as high for less, or higher for the same cost. On the speed and time charts, faster takes the place of cheaper. Pareto lines compare records on the same AA index version and timing settings.</p>
      </>}
    </details>
    {byTaskSource?null:<details className="explorer-data"><summary>Exact chart data ({displayed.points.length} observations)</summary><div className="exact-table-scroll"><table>
      <caption>{series.yLabel} · {series.xLabel}</caption><thead><tr><th>Model</th><th>Shown as</th><th>Reasoning</th><th>{series.kind==='scatter'?series.xLabel:'Series'}</th><th>{series.yLabel}</th>{epochSlug?<th>Conditions</th>:null}<th>Source</th><th>Observed</th></tr></thead>
      <tbody>{exactTableRows}</tbody></table></div>
      {!series.points.length?<p>No measured rows for this selection.</p>:null}
    </details>}
    <dialog className="model-filter-dialog" ref={dialog} onCancel={()=>setFiltersOpen(false)} onClose={()=>{setFiltersOpen(false);filterButton.current?.focus();}} aria-labelledby={pickerTitle}>
      <div className="picker-dialog-heading"><h2 id={pickerTitle}>Choose model families</h2><button type="button" onClick={()=>setFiltersOpen(false)}>Done</button></div>{filtersOpen?<ModelSelector {...selectorProps}/>:null}</dialog>
  </section>;
}
