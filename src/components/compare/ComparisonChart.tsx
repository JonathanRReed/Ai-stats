import HorizontalBars from './HorizontalBars';
import {memo,useId,useMemo,useRef,useState,type CSSProperties,type PointerEvent as ReactPointerEvent,type RefObject} from 'react';
import {plotGeometry,formatChartNumber,type PlotZoom} from '../../lib/compare-geometry';
import {compatibleVariantLines,frontierSegments,plottableSeriesPoints,EXPLORER_SOURCE_LABELS,type CompareSeries,type SeriesPoint} from '../../lib/compare-series';
import {familyColor,labFamilyColor} from '../../lib/family-color';
import {endpointLabels} from '../../lib/endpoint-labels';
import {providerIcon} from '../../lib/provider-icons';
import {reasoningRank} from '../../lib/compare-family-lines';
import {compactLegendStartY} from '../../lib/chart-legend-layout';
import {bestUnderBudget,dominators,isoValueLevels,isRecentRelease,sizeScale,stalenessTier} from '../../lib/chart-overlays';
import {cq,inRun,pct,scopeClass,stackedLabelY,stepLength,widthRuns} from '../../lib/chart-responsive';
export {familyColor,labFamilyColor};

/** Optional layers. Each one explains the measurements; none of them moves a point. */
export type ChartOverlays={
  /** A cost ceiling on the horizontal axis, with the best record under it ringed. */
  budget?:number|null;onBudget?:(value:number)=>void;budgetLabel?:(value:number)=>string;
  /** The answer the page states in words. When given, the chart rings exactly this record instead of working it out again. */
  budgetBestId?:string|null;budgetBestLabel?:string;
  /** Lines of equal score points per dollar. */
  valueLines?:boolean;
  sizeBySpeed?:boolean;
  zoom?:PlotZoom|null;onZoom?:(zoom:PlotZoom|null)=>void;
  /** A family kept in focus until released, as opposed to the passing focus of a hover. */
  soloFamily?:string|null;onSolo?:(key:string|null)=>void;
  /** A second pinned record, shown beside the first. */
  compareId?:string|null;
  /** The date the data is read as of: the newest observation shown, or the timeline month. */
  today?:string|null;
  /** A faint reference line, used by the timeline to keep today's Pareto line in view. */
  ghostLine?:Array<{x:number;y:number}>;ghostLabel?:string;
  /** Extra coordinates that hold the axes steady while the plotted set changes. */
  domainPoints?:Array<{id:string;x:number;y:number}>;
  /** With many records on screen, draw lines and labels only for families on the Pareto line. */
  frontierFocus?:boolean;
};
type Props={series:CompareSeries;referenceFrontier?:CompareSeries;scale?:'linear'|'log';labels:boolean;endpointLane?:boolean;showFamilyLegend?:boolean;compact?:boolean;activeId:string|null;onPreview:(id:string|null)=>void;onPin:(id:string,extend?:boolean)=>void;svgRef:RefObject<SVGSVGElement|null>;onShowLinear?:()=>void;overlays?:ChartOverlays};

/**
 * The plot is drawn in units of a 1000 by 1000 box and placed with percentages, so one drawing fits every width.
 * The frame's size, the margins and every choice that depends on width live in compare-explorer.css.
 */
const U=1000;
const PLOT_BOTTOM=66,PLOT_TOP=40;
/** The lane of family names shows from this frame width up. Keep in step with compare-explorer.css. */
const LANE_MIN_WIDTH=720;
const LANE_GAP=19,LANE_TOP=6,LANE_BOTTOM=4;
const at=(value:number)=>pct(value/U);
const atW=(value:number)=>cq(value/U,'w'),atH=(value:number)=>cq(value/U,'h');
export const chartFamilyKey=(point:Pick<SeriesPoint,'source'|'provider'|'family'>)=>JSON.stringify([point.source,point.provider??point.family,point.family]);
const familyKey=chartFamilyKey;
const clip=(text:string,limit:number)=>text.length>limit?text.slice(0,limit-1)+'…':text;
/** The frame height compare-explorer.css gives a scatter at this width. */
const frameHeight=(width:number,compact:boolean)=>width<600?420:Math.min(compact?500:640,Math.max(compact?440:500,width*.5));
/** Segments of a polyline, so a line made of percentages can still bend. */
const segments=<T extends {cx:number;cy:number}>(points:readonly T[])=>points.slice(1).map((point,index)=>[points[index],point] as const);

const EMPTY_OVERLAYS:ChartOverlays={};

function ComparisonChart({series,referenceFrontier,scale,labels,endpointLane=false,showFamilyLegend=false,compact=false,activeId,onPreview,onPin,svgRef,onShowLinear,overlays=EMPTY_OVERLAYS}:Props){
  const id=useId(),scope=scopeClass(id),clipId=id+'clip';
  const [brush,setBrush]=useState<{x0:number;y0:number;x1:number;y1:number}|null>(null);
  const draggingBudget=useRef(false);
  const chartScale=scale??series.scale;
  const selectedPlottable=useMemo(()=>plottableSeriesPoints({...series,scale:chartScale}),[series,chartScale]);
  const isBars=series.kind==='bars'&&series.available&&selectedPlottable.length>0;

  const {budget=null,onBudget,budgetLabel,budgetBestId,budgetBestLabel,valueLines=false,sizeBySpeed=false,zoom=null,onZoom,soloFamily=null,onSolo,compareId=null,today=null,ghostLine,ghostLabel,domainPoints,frontierFocus=false}=overlays;
  const displayReference=series.kind==='scatter'?referenceFrontier:null;
  const laneAllowed=endpointLane&&labels&&series.kind==='scatter';

  const base=useMemo(()=>{
    if(isBars)return null;
    const referencePlottable=referenceFrontier?plottableSeriesPoints({...referenceFrontier,scale:chartScale}):[];
    const geometryInput=[...new Map([...selectedPlottable,...referencePlottable].map(point=>[point.id,point])).values()];
    // Only frontier members that can actually be drawn on this axis count as visible reference geometry.
    const referencePlottableIds=new Set(referencePlottable.map(point=>point.id));
    const currentFrontierIds=new Set(Object.values(displayReference?.frontierGroups??{}).flat().filter(item=>referencePlottableIds.has(item)));
    const ownFrontierIds=new Set(displayReference?[]:Object.values(series.frontierGroups).flat());
    const frontierIds=new Set([...currentFrontierIds,...ownFrontierIds]);
    const hasFrontier=frontierIds.size>0;

    const families=[...new Map(series.points.map(point=>[familyKey(point),point])).values()];
    const familyKeyItems=showFamilyLegend||endpointLane?families.slice(0,6):[];
    const legendOverflow=familyKeyItems.length?Math.max(0,families.length-familyKeyItems.length):0;
    const legendRows=(columns:number)=>Math.ceil(familyKeyItems.length/columns)+(legendOverflow?1:0);
    const legendStartY=compactLegendStartY(false,true)+8;
    const keyPadding=(columns:number)=>familyKeyItems.length?PLOT_TOP+legendRows(columns)*15+6:PLOT_TOP;

    // Names that collide across labs or sources carry the lab so two lines never share one label.
    const nameCounts=new Map<string,number>();
    families.forEach(point=>nameCounts.set(point.family,(nameCounts.get(point.family)??0)+1));
    const laneName=(point:SeriesPoint)=>nameCounts.get(point.family)!>1?`${point.family} · ${point.provider??EXPLORER_SOURCE_LABELS[point.source]}`:point.family;
    const laneWidth=laneAllowed?Math.min(236,Math.max(132,Math.max(0,...families.map(point=>Math.min(26,laneName(point).length)))*6.7+40)):null;

    const extraDomain=(domainPoints??[]).filter(point=>chartScale!=='log'||point.x>0);
    // The plot box itself is 1000 by 1000; the frame's margins are CSS.
    const plot=plotGeometry([...geometryInput,...extraDomain.map(point=>({...point,id:'domain:'+point.id}))],series.kind,chartScale,U,U+PLOT_BOTTOM,0,0,0,zoom);
    const inPlot=(point:{cx:number;cy:number})=>point.cx>=-.5&&point.cx<=U+.5&&point.cy>=-.5&&point.cy<=U+.5;
    const drawn=plot.points.filter(point=>!point.id.startsWith('domain:')) as Array<typeof plot.points[number]&SeriesPoint>;
    const byId=new Map(drawn.map(point=>[point.id,point]));
    const selectedIds=new Set(selectedPlottable.map(point=>point.id));
    const inspectablePoints=drawn.filter(point=>(selectedIds.has(point.id)||currentFrontierIds.has(point.id))&&inPlot(point));
    const frontierFamilies=new Set(inspectablePoints.filter(point=>frontierIds.has(point.id)).map(familyKey));
    const selectedFamilies=new Set(inspectablePoints.filter(point=>selectedIds.has(point.id)).map(familyKey));

    const lines=compatibleVariantLines(selectedPlottable).map(points=>[...points]
      .sort((a,b)=>reasoningRank(a.reasoning)-reasoningRank(b.reasoning)||a.x-b.x||a.id.localeCompare(b.id))
      .map(point=>byId.get(point.id)).filter((point):point is NonNullable<typeof point>=>Boolean(point))).filter(points=>points.length>1&&(!frontierFocus||frontierFamilies.has(familyKey(points[0]))));

    const endpointCandidates=inspectablePoints.filter(point=>!frontierFocus||frontierFamilies.has(familyKey(point))).map(point=>({id:point.id,group:familyKey(point),label:laneName(point),cx:point.cx,cy:point.cy}));
    const endpointGroups=new Set(endpointCandidates.map(point=>point.group)).size;
    const widePadding=showFamilyLegend?keyPadding(3):PLOT_TOP;
    const laneCapacity=(width:number)=>Math.floor((frameHeight(width,compact)-widePadding-PLOT_BOTTOM-LANE_TOP-LANE_BOTTOM)/LANE_GAP)+1;
    const laneWidths=laneAllowed&&endpointCandidates.length?widthRuns(LANE_MIN_WIDTH,1400,width=>Math.min(endpointGroups,laneCapacity(width))):[];
    const baseLaneSets=laneWidths.map((run,index)=>{
      const setLabels=endpointLabels(endpointCandidates,{top:0,bottom:(run.value-1)*LANE_GAP,gap:LANE_GAP,activeId:null});
      return {...run,index,labels:setLabels,hidden:Math.max(0,endpointGroups-setLabels.length),fractions:setLabels.map(item=>byId.get(item.id)!.cy/U)};
    });
    const laneRules=laneWidths.length>1?laneWidths.map((set,index)=>inRun('chart',set,laneWidths.map((_,other)=>other).filter(other=>other!==index).map(other=>`.${scope} [data-lane-set="${other}"]`).join(',')+'{display:none}')).join(''):'';

    const costAxis=!series.higherXIsBetter;
    const radiusFor=sizeBySpeed?sizeScale(inspectablePoints.map(point=>point.outputSpeed??NaN)):null;
    const speeds=sizeBySpeed?inspectablePoints.map(point=>point.outputSpeed).filter((value):value is number=>typeof value==='number'):[];
    const valueLevels=valueLines&&costAxis?isoValueLevels(inspectablePoints):[];
    const valuePaths=valueLevels.map(level=>{
      const samples:Array<{cx:number;cy:number}>=[];
      for(let step=0;step<=48;step++){
        const cx=U*step/48,value=plot.xValueAt(cx)*level;
        if(value>=plot.yRange[0]&&value<=plot.yRange[1])samples.push({cx,cy:plot.yPixel(value)});
      }
      return {level,samples};
    }).filter(path=>path.samples.length>1);
    const recentIds=new Set(inspectablePoints.filter(point=>isRecentRelease(point.releasedAt,today)).map(point=>point.id));
    const frontierStretches=(runs:Array<typeof drawn>)=>runs.flatMap(segments);
    const ownFrontierSegs=!displayReference?Object.entries(series.frontierGroups).flatMap(([key,ids])=>frontierStretches(frontierSegments(ids,byId)).map(([from,to])=>({key:key+':'+from.id+':'+to.id,from,to}))):[];
    const refFrontierGroups=displayReference?Object.entries(displayReference.frontierGroups).map(([key,ids])=>({
      key,ids,segs:frontierStretches(frontierSegments(ids,byId)),
    })):[];
    const ghostSegs=ghostLine&&ghostLine.length>1?segments(ghostLine.filter(point=>chartScale!=='log'||point.x>0).map(point=>({cx:plot.xPixel(point.x),cy:plot.yPixel(point.y)}))):[];
    const pointMeta=inspectablePoints.map(point=>{
      const key=familyKey(point),stale=stalenessTier(point.receipt.observedAt,today);
      return {
        point,key,stale,cx:at(point.cx),cy:at(point.cy),
        color:labFamilyColor(point.family,point.provider),
        isFrontier:frontierIds.has(point.id),
        isRecent:recentIds.has(point.id),
        ariaLabel:point.label+': '+formatChartNumber(point.x)+' '+series.xLabel+' · '+formatChartNumber(point.y)+' '+point.unit+(selectedIds.has(point.id)?'':' · Pareto reference model'),
      };
    });

    return {
      currentFrontierIds,frontierIds,hasFrontier,familyKeyItems,legendOverflow,legendStartY,keyPadding,widePadding,
      laneName,laneWidth,plot,byId,selectedIds,inspectablePoints,frontierFamilies,selectedFamilies,lines,
      endpointCandidates,endpointGroups,laneWidths,baseLaneSets,laneRules,costAxis,radiusFor,speeds,valuePaths,recentIds,
      ownFrontierSegs,refFrontierGroups,ghostSegs,pointMeta,
    };
  },[isBars,series,referenceFrontier,displayReference,chartScale,selectedPlottable,showFamilyLegend,endpointLane,laneAllowed,domainPoints,zoom,frontierFocus,compact,scope,sizeBySpeed,valueLines,today,ghostLine]);

  // Only recompute endpoint labels on hover when the hovered point is hidden in a clipped lane set.
  const laneSets=useMemo(()=>{
    if(!base)return [];
    if(!activeId||!base.baseLaneSets.some(set=>set.hidden>0&&!set.labels.some(item=>item.id===activeId)))return base.baseLaneSets;
    return base.laneWidths.map((run,index)=>{
      const setLabels=endpointLabels(base.endpointCandidates,{top:0,bottom:(run.value-1)*LANE_GAP,gap:LANE_GAP,activeId});
      return {...run,index,labels:setLabels,hidden:Math.max(0,base.endpointGroups-setLabels.length),fractions:setLabels.map(item=>base.byId.get(item.id)!.cy/U)};
    });
  },[base,activeId]);

  if(isBars)return <div className="comparison-plot horizontal-bars" data-chart-frame>
    {selectedPlottable.every(point=>point.y===0)?<p className="zero-price-note">Every selected value is 0. Zero values are shown without a bar.</p>:null}
    <HorizontalBars series={series} points={selectedPlottable} scale={chartScale} activeId={activeId} onPreview={onPreview} onPin={onPin} svgRef={svgRef}/>
  </div>;

  const {currentFrontierIds,frontierIds,hasFrontier,familyKeyItems,legendOverflow,legendStartY,keyPadding,widePadding,
    laneName,laneWidth,plot,byId,inspectablePoints,frontierFamilies,selectedFamilies,lines,laneRules,costAxis,radiusFor,speeds,valuePaths,recentIds,
    ownFrontierSegs,refFrontierGroups,ghostSegs,pointMeta}=base!;

  const activePoint=activeId?(byId.get(activeId)??null):null;
  const activeInspectable=activePoint&&inspectablePoints.some(point=>point.id===activePoint.id)?activePoint:null;
  const activeFamily=activeInspectable?familyKey(activeInspectable):null;
  const focusFamily=activeFamily??soloFamily;
  // One emphasis rule for lines, points and labels: inspection wins, then a held family, then the Pareto line.
  const emphasis=(key:string)=>focusFamily?(key===focusFamily?'focus':'dim'):hasFrontier?(frontierFamilies.has(key)?'lead':'rest'):'plain';
  const radius=(point:SeriesPoint)=>radiusFor?.(point.outputSpeed)??(activeId===point.id?6.5:frontierIds.has(point.id)?5.5:4.25);
  const beaten=activeInspectable?new Set(dominators(activeInspectable,inspectablePoints,series.higherXIsBetter).map(point=>point.id)):new Set<string>();
  const showBudget=budget!==null&&costAxis;
  const budgetX=showBudget?Math.min(U,Math.max(0,plot.xPixel(budget!))):null;
  const budgetBest=!showBudget?null:budgetBestId!==undefined?(budgetBestId?{id:budgetBestId,label:budgetBestLabel??byId.get(budgetBestId)?.label??''}:null):bestUnderBudget(inspectablePoints,budget!);

  /** Pointer position in plot units, from the plot box the browser laid out. */
  const plotPoint=(event:{clientX:number;clientY:number})=>{
    const box=svgRef.current?.getBoundingClientRect();
    if(!box||!box.width||!box.height)return {x:0,y:0,box:null};
    return {x:(event.clientX-box.left)*U/box.width,y:(event.clientY-box.top)*U/box.height,box};
  };
  const clampUnit=(value:number)=>Math.min(U,Math.max(0,value));
  const startBrush=(event:ReactPointerEvent<SVGRectElement>)=>{
    // Touch keeps its normal job of scrolling the page; a mouse or pen draws the zoom window.
    if(!onZoom||event.pointerType==='touch'||event.button!==0)return;
    const point=plotPoint(event);event.currentTarget.setPointerCapture(event.pointerId);
    setBrush({x0:point.x,y0:point.y,x1:point.x,y1:point.y});
  };
  const moveBrush=(event:ReactPointerEvent<SVGRectElement>)=>{if(!brush)return;const point=plotPoint(event);setBrush({...brush,x1:clampUnit(point.x),y1:clampUnit(point.y)});};
  const endBrush=()=>{
    if(!brush)return;
    const box=svgRef.current?.getBoundingClientRect();
    const wide=Math.abs(brush.x1-brush.x0)*(box?.width??0)/U,tall=Math.abs(brush.y1-brush.y0)*(box?.height??0)/U;
    if(wide>12&&tall>12&&onZoom)onZoom({x:[plot.xValueAt(Math.min(brush.x0,brush.x1)),plot.xValueAt(Math.max(brush.x0,brush.x1))],
      y:[plot.yValueAt(Math.max(brush.y0,brush.y1)),plot.yValueAt(Math.min(brush.y0,brush.y1))]});
    setBrush(null);
  };
  const dragBudget=(event:ReactPointerEvent<HTMLDivElement>)=>{if(draggingBudget.current&&onBudget)onBudget(plot.xValueAt(clampUnit(plotPoint(event).x)));};
  const nudgeBudget=(direction:number)=>{if(onBudget&&budgetX!==null)onBudget(plot.xValueAt(clampUnit(budgetX+direction*U*.03)));};

  // A compact readout beside the inspected point, flipped to stay inside the frame. The full record sits below the chart.
  const tip=activeInspectable?(()=>{
    const name=clip(activeInspectable.label,38),values=formatChartNumber(activeInspectable.y)+' '+activeInspectable.unit+' · '+formatChartNumber(activeInspectable.x)+' '+clip(series.xLabel,26);
    const estimate=Math.round(Math.max(name.length*6.9,values.length*6.3)+22);
    // Never wider than the frame less 8px each side.
    const boxWidth=`min(${estimate}px,calc(100cqw + var(--pl) + var(--pr) - 16px))`;
    const x=atW(activeInspectable.cx),y=atH(activeInspectable.cy);
    const right=`calc(${x} + 14px)`,left=`max(calc(8px - var(--pl)),calc(${x} - 14px - ${boxWidth}))`;
    const roomRight=`100cqw + var(--pr) - 8px - (${x} + 14px) - ${boxWidth}`;
    const above=`calc(${y} - 52px)`,below=`calc(${y} + 14px)`;
    const roomAbove=`${y} + var(--pt) - 56px`;
    return {name,values,boxWidth,transform:`translate(${stepLength(roomRight,right,left)},${stepLength(`-1 * (${roomAbove})`,below,above)})`};
  })():null;
  const xTitle=series.xLabel+(series.kind==='scatter'?series.higherXIsBetter?' · higher is better':' · lower is better':'')+(chartScale==='log'?' · log scale':'');
  const budgetText=budget!==null?(budgetLabel?.(budget)??formatChartNumber(budget)):'';
  const canvasStyle={'--lane':laneWidth!==null?laneWidth+'px':undefined,'--pt-wide':widePadding+'px',
    '--pt-mid':keyPadding(3)+'px','--pt-small':keyPadding(2)+'px'} as CSSProperties;

  return <div className={'comparison-plot is-scatter'+(compact?' is-compact':'')} data-chart-frame>
    {!series.available?<div className="plot-empty"><h2>Awaiting data access</h2><p>{series.unavailableReason}</p></div>:
    !selectedPlottable.length&&!currentFrontierIds.size?<div className="plot-empty">{series.points.length&&chartScale==='log'?<>
      <h2>Nothing to plot on Log</h2><p>Every selected measurement ({series.points.length}) is zero or negative on this axis, so none can sit on a log scale.</p>
      {onShowLinear?<button type="button" className="scale-notice-action" onClick={onShowLinear}>Show all on Linear</button>:null}</>:
      <><h2>No comparable measurements selected</h2><p>Choose models with measurements for this view.</p></>}</div>:
    <div className={'plot-canvas '+scope} data-chart-canvas data-lane={laneAllowed?'':undefined} data-inspecting={focusFamily?'true':undefined} style={canvasStyle}>
      {laneRules?<style dangerouslySetInnerHTML={{__html:laneRules}}/>:null}
      <svg className="plot-frame-layer">
        <text className="plot-label plot-label-y" x="12" y="17">{series.yLabel}</text>
        <g className="plot-right-anchor">
          {hasFrontier?<g aria-label={displayReference?'Current Pareto line':'Pareto line'}>
            <line className="frontier-key" x1="-96" x2="-70" y1="13" y2="13"/>
            <text className="plot-legend" x="0" y="17" textAnchor="end">Pareto line</text></g>:null}
          {recentIds.size?<g className="plot-wide-key" aria-label="A dotted ring marks a release in the last 30 days">
            <circle className="release-ring" cx={-(speeds.length?486:300)} cy="13" r="6"/>
            <text className="plot-legend" x={-(speeds.length?474:288)} y="17">Released in the last 30 days</text></g>:null}
          {speeds.length?<g className="plot-wide-key" aria-label="Point size shows output speed">
            <circle className="size-key" cx="-306" cy="13" r="3.5"/><circle className="size-key" cx="-288" cy="13" r="8"/>
            <text className="plot-legend" x="-274" y="17">{formatChartNumber(Math.min(...speeds))} to {formatChartNumber(Math.max(...speeds))} tokens/s</text></g>:null}
          {ghostLine&&ghostLine.length>1&&ghostLabel?<text className="plot-legend ghost-frontier-label" x="-110" y="17" textAnchor="end">{ghostLabel}</text>:null}
        </g>
        {familyKeyItems.length?<g className="plot-family-key" data-always={showFamilyLegend||undefined} style={{'--key-y':legendStartY+'px'} as CSSProperties}>
          {familyKeyItems.map((point,index)=><g key={familyKey(point)} className="plot-family-key-item" data-emphasis={emphasis(familyKey(point))} style={{'--c3':index%3,'--r3':Math.floor(index/3),'--c2':index%2,'--r2':Math.floor(index/2)} as CSSProperties}>
            <circle cx="4" cy="-4" r="3.5" fill={labFamilyColor(point.family,point.provider)}/>
            <text className="plot-legend" x="12" y="0"><title>{`${EXPLORER_SOURCE_LABELS[point.source]} · ${point.provider} · ${point.family}`}</title>
              <tspan className="key-name-3">{clip(point.family,16)}</tspan><tspan className="key-name-2">{clip(point.family,18)}</tspan></text>
          </g>)}
          {legendOverflow?<text className="plot-legend plot-family-key-more" textAnchor="end" style={{'--rows3':Math.ceil(familyKeyItems.length/3),'--rows2':Math.ceil(familyKeyItems.length/2)} as CSSProperties}>+{legendOverflow} in Models</text>:null}
        </g>:null}
        <text className="plot-label plot-x-title" textAnchor="middle">{xTitle}</text>
      </svg>

      <div className="plot-box">
        <svg ref={svgRef} className="plot-layer" role="group" aria-label={series.yLabel+' versus '+series.xLabel}>
          <title>{series.yLabel+' versus '+series.xLabel}</title>
          <defs>
            <clipPath id={clipId}><rect className="plot-clip" x="0" y="-8" width="100%"/></clipPath>
          </defs>
          {plot.yTicks.map(tick=><g key={tick.label+':'+tick.position}><line className="plot-grid" x1="0" x2="100%" y1={at(tick.position)} y2={at(tick.position)}/>
            <text className="plot-tick" x="0" dx="-10" y={at(tick.position)} dy="4" textAnchor="end">{tick.label}</text></g>)}
          {plot.xTicks.map(tick=><svg key={tick.label+':'+tick.position} x={at(tick.position)} y="100%" overflow="visible"><line className="plot-tick-mark" x1="0" x2="0" y1="0" y2="5"/>
            <text className="plot-tick" x="0" y="22" textAnchor="middle">{tick.label}</text></svg>)}
          <line className="plot-axis" x1="0" x2="100%" y1="100%" y2="100%"/>

          {valuePaths.map(path=>{const end=path.samples[path.samples.length-1];const top=end.cy<=2;
            return <g key={'value:'+path.level} className="value-line" aria-hidden="true">
              {segments(path.samples).map(([from,to],index)=><line key={index} x1={at(from.cx)} y1={at(from.cy)} x2={at(to.cx)} y2={at(to.cy)}/>)}
              <text x={at(end.cx)} dx={top?4:-4} y={top?0:at(end.cy)} dy={top?11:-5} textAnchor={top?'start':'end'}>{formatChartNumber(path.level)} pts per $</text>
            </g>;})}
          {activeInspectable&&activeInspectable.cohortKey?<rect className="dominance-region" aria-hidden="true" x={at(series.higherXIsBetter?activeInspectable.cx:0)} y="0"
            width={at(Math.max(0,series.higherXIsBetter?U-activeInspectable.cx:activeInspectable.cx))} height={at(Math.max(0,activeInspectable.cy))}/>:null}
          <rect className="plot-surface" x="0" y="0" width="100%" height="100%" fill="transparent"
            onPointerDown={startBrush} onPointerMove={moveBrush} onPointerUp={endBrush} onPointerCancel={()=>setBrush(null)} onDoubleClick={()=>onZoom?.(null)}/>

          {laneSets.map(set=><g key={'leaders:'+set.index} className="plot-lane-part" data-lane-set={laneSets.length>1?set.index:undefined}>
            {set.labels.map((item,index)=>{const point=byId.get(item.id);if(!point)return null;
              const t=item.cx/U,u=item.cy/U,y=stackedLabelY(set.fractions,index,{gap:LANE_GAP,top:LANE_TOP,bottom:LANE_BOTTOM});
              const dx=`calc(${cq(1-t,'w')} + 2px)`,dy=`calc(${y} - ${cq(u,'h')})`;
              return <g key={item.group} className="family-endpoint-leader" data-emphasis={emphasis(item.group)}
                style={{transform:`translate(calc(${cq(t,'w')} + 7px),${cq(u,'h')}) rotate(atan2(${dy},${dx}))`}}>
                <rect y="-.5" height="1" fill={labFamilyColor(point.family,point.provider)} style={{width:`hypot(${dx},${dy})`}}/></g>;})}
          </g>)}
          <g clipPath={`url(#${clipId})`}>
            {ghostSegs.length?<g className="ghost-frontier" aria-label={ghostLabel}>
              {ghostSegs.map(([from,to],index)=>
                <line key={index} x1={at(from.cx)} y1={at(from.cy)} x2={at(to.cx)} y2={at(to.cy)}/>)}</g>:null}
            {lines.map(points=><g key={'line:'+familyKey(points[0])+':'+points[0].cohortKey} className="variant-link" data-emphasis={emphasis(familyKey(points[0]))}
              stroke={labFamilyColor(points[0].family,points[0].provider)}>
              {segments(points).map(([from,to])=><line key={from.id+':'+to.id} x1={at(from.cx)} y1={at(from.cy)} x2={at(to.cx)} y2={at(to.cy)}/>)}</g>)}
            {!displayReference?<g className="frontier-lines">
              {ownFrontierSegs.map(({key,from,to})=>
                <line key={key} className="frontier-line"
                  x1={at(from.cx)} y1={at(from.cy)} x2={at(to.cx)} y2={at(to.cy)}/>)}</g>:null}
            {displayReference?<g className="frontier-lines">{refFrontierGroups.map(({key,ids,segs})=><g key={'reference:'+key}>
              {segs.map(([from,to])=><line key={from.id+':'+to.id} className="current-frontier-line"
                x1={at(from.cx)} y1={at(from.cy)} x2={at(to.cx)} y2={at(to.cy)}/>)}
              {ids.map(item=>{const point=byId.get(item);return point?<circle key={item} className="current-frontier-mark" cx={at(point.cx)} cy={at(point.cy)} r="7.5"><title>{`${point.label} · Pareto line`}</title></circle>:null;})}
            </g>)}</g>:null}
          </g>

          {activeInspectable?<g className="point-guide" aria-hidden="true">
            <line x1={at(activeInspectable.cx)} x2={at(activeInspectable.cx)} y1={at(activeInspectable.cy)} y2="100%"/>
            <line x1="0" x2={at(activeInspectable.cx)} y1={at(activeInspectable.cy)} y2={at(activeInspectable.cy)}/>
          </g>:null}

          {pointMeta.map(({point,key,stale,cx,cy,color,isFrontier,isRecent,ariaLabel})=>{const size=radius(point);
            return <g key={point.id} role="button" tabIndex={0} aria-label={ariaLabel}
            className={'chart-point'+(activeId===point.id?' is-active':'')+(isFrontier?' is-frontier':'')+(compareId===point.id?' is-compared':'')+(budgetBest?.id===point.id?' is-budget-best':'')}
            data-emphasis={emphasis(key)} data-beats={beaten.has(point.id)?'true':undefined} data-stale={stale||undefined}
            onPointerEnter={()=>onPreview(point.id)} onPointerLeave={()=>onPreview(null)} onFocus={()=>onPreview(point.id)}
            onBlur={()=>onPreview(null)} onClick={event=>onPin(point.id,event.shiftKey)}
            onKeyDown={event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();onPin(point.id,event.shiftKey);}
              if(event.key==='ArrowRight'||event.key==='ArrowLeft'){event.preventDefault();const nodes=[...event.currentTarget.ownerSVGElement!.querySelectorAll<SVGGElement>('.chart-point')];
                nodes[Math.max(0,Math.min(nodes.length-1,nodes.indexOf(event.currentTarget)+(event.key==='ArrowRight'?1:-1)))]?.focus();}}}>
            <circle cx={cx} cy={cy} r={Math.max(12,size+4)} fill="transparent"/>
            {isRecent?<circle className="release-ring" cx={cx} cy={cy} r={Math.round((size+4.5)*100)/100}/>:null}
            {budgetBest?.id===point.id||compareId===point.id?<circle className="callout-ring" cx={cx} cy={cy} r={Math.round((size+4.5)*100)/100}/>:null}
            <circle className="point-mark" cx={cx} cy={cy} r={Math.round(size*100)/100} fill={color}/>
          </g>;})}

          {budgetX!==null?<rect className="budget-shade" aria-hidden="true" style={{x:at(budgetX),y:'-8px',width:at(U-budgetX),height:'calc(100% + 8px)'}}/>:null}
          {activeInspectable?<circle className="inspection-ring" aria-hidden="true" cx={at(activeInspectable.cx)} cy={at(activeInspectable.cy)} r={radius(activeInspectable)+3}/>:null}
          {brush?<rect className="zoom-brush" aria-hidden="true" x={at(Math.min(brush.x0,brush.x1))} y={at(Math.min(brush.y0,brush.y1))}
            width={at(Math.abs(brush.x1-brush.x0))} height={at(Math.abs(brush.y1-brush.y0))}/>:null}
          {laneSets.map(set=>set.hidden?<text key={'more:'+set.index} className="plot-legend plot-lane-part" data-lane-set={laneSets.length>1?set.index:undefined}
            x="100%" y="100%" dy={PLOT_BOTTOM-10} textAnchor="end">{set.hidden} more: hover or select points</text>:null)}
        </svg>

        {laneSets.length?<svg className="plot-lane plot-lane-part" aria-label="Families">
          {laneSets.map(set=><g key={'lane:'+set.index} data-lane-set={laneSets.length>1?set.index:undefined}>
            {set.labels.map((item,index)=>{const point=byId.get(item.id);if(!point)return null;
              const mark=providerIcon(point.provider,point.family),color=labFamilyColor(point.family,point.provider),name=laneName(point);
              const activate=()=>onSolo?onSolo(soloFamily===item.group?null:item.group):onPin(item.id);
              return <g key={item.group} className="family-endpoint" data-emphasis={emphasis(item.group)} data-reference={selectedFamilies.has(item.group)?undefined:'true'} aria-label={name+' endpoint'}
                role="button" tabIndex={0} aria-pressed={onSolo?soloFamily===item.group:undefined}
                style={{transform:`translate(16px,${stackedLabelY(set.fractions,index,{gap:LANE_GAP,top:LANE_TOP,bottom:LANE_BOTTOM})})`}}
                onPointerEnter={()=>onPreview(item.id)} onPointerLeave={()=>onPreview(null)}
                onFocus={()=>onPreview(item.id)} onBlur={()=>onPreview(null)} onClick={activate}
                onKeyDown={event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();activate();}}}>
                <rect x="-4" y="-9" width={laneWidth!-14} height="18" fill="transparent"/>
                {mark?<image className={'lab-mark'+(mark.mono?' is-mono':'')} href={mark.src} x="0" y="-7" width="14" height="14"/>:
                  <circle cx="7" cy="0" r="3.5" fill={color}/>}
                <text className="family-endpoint-label" x="21" y="4" fill={color}><title>{`${name} · ${point.provider??''} · ${EXPLORER_SOURCE_LABELS[point.source]}`}</title>{clip(name,26)}</text>
              </g>;})}
          </g>)}
        </svg>:null}

        {budgetX!==null?<div className="budget-cursor" role="slider" tabIndex={onBudget?0:undefined} aria-label={'Budget on '+series.xLabel} aria-orientation="horizontal"
          aria-valuemin={plot.xRange[0]} aria-valuemax={plot.xRange[1]} aria-valuenow={budget!} aria-valuetext={budgetText+(budgetBest?', best under it: '+budgetBest.label:'')}
          style={{left:at(budgetX)}}
          onPointerDown={event=>{if(!onBudget)return;draggingBudget.current=true;event.currentTarget.setPointerCapture(event.pointerId);}}
          onPointerMove={dragBudget} onPointerUp={()=>{draggingBudget.current=false;}} onPointerCancel={()=>{draggingBudget.current=false;}}
          onKeyDown={event=>{if(event.key==='ArrowLeft'||event.key==='ArrowDown'){event.preventDefault();nudgeBudget(-1);}if(event.key==='ArrowRight'||event.key==='ArrowUp'){event.preventDefault();nudgeBudget(1);}}}>
          <svg aria-hidden="true">
            <line className="budget-line" x1="11" x2="11" y1="16" y2="100%"/>
            <rect className="budget-grip" x="6" y="2" width="10" height="16" rx="2"/>
            {/* Mono digits are 0.6em wide, so the label's width is known without measuring it. */}
            <text className="budget-label" y="14" style={{transform:`translateX(${stepLength(`90px - ${atW(budgetX)}`,'21px',`${Math.round(1-budgetText.length*7.2)}px`)})`}}>{budgetText}</text>
          </svg>
        </div>:null}

        {tip?<svg className="plot-tip-layer" aria-hidden="true"><g className="point-tip" style={{transform:tip.transform}}>
          <rect x="0" y="0" height="42" rx="6" style={{width:tip.boxWidth}}/>
          <text className="point-tip-name" x="11" y="17">{tip.name}</text>
          <text className="point-tip-values" x="11" y="33">{tip.values}</text>
        </g></svg>:null}
      </div>
    </div>}
  </div>;
}

export default memo(ComparisonChart);
