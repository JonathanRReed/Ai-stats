import HorizontalBars from './HorizontalBars';
import {memo,useEffect,useId,useMemo,useRef,useState,type CSSProperties,type PointerEvent as ReactPointerEvent,type RefObject} from 'react';
import {plotGeometry,formatChartNumber,type PlotZoom} from '../../lib/compare-geometry';
import {axisTick,axisValue,axisWords,fittingTicks,tickTier} from '../../lib/compare-axis';
import {paretoLine} from '../../lib/pareto-line';
import {nearestMark} from '../../lib/nearest-mark';
import {bringIntoView,LEAVES_DOCK,TAP_REACH} from '../../lib/point-dock';
import {byEffort,chartFamilyKey,pointAfterKey,standingFirst} from '../../lib/point-keys';
import {reasoningLabel} from '../../lib/compare-family-lines';
import {levelStep} from '../../lib/model-name';
import {isTimeLabel} from '../../lib/compare-task-time';
import {compatibleVariantLines,plottableSeriesPoints,EXPLORER_SOURCE_LABELS,type CompareSeries,type SeriesPoint} from '../../lib/compare-series';
import {familyColor,labFamilyColor} from '../../lib/family-color';
import {endpointLabels} from '../../lib/endpoint-labels';
import {providerIcon} from '../../lib/provider-icons';
import PointReading,{PointDock,readingHeight} from './PointReading';
import {bestUnderBudget,dominators,isoValueLevels,sizeScale,stalenessTier} from '../../lib/chart-overlays';
import {cq,inRun,pct,round3,scopeClass,stackedLabelY,stepLength,widthRuns} from '../../lib/chart-responsive';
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
  /** The inspected record was chosen, not only pointed at: outline what beats it. */
  held?:boolean;
};
type Props={series:CompareSeries;referenceFrontier?:CompareSeries;scale?:'linear'|'log';labels:boolean;endpointLane?:boolean;compact?:boolean;activeId:string|null;/** A family pointed at in a list elsewhere on the page. */linkedFamily?:string|null;onPreview:(id:string|null)=>void;onPin:(id:string,extend?:boolean)=>void;/** Lets go of the selected point. Safe to call twice. */onDismiss?:()=>void;svgRef:RefObject<SVGSVGElement|null>;onShowLinear?:()=>void;/** The active record was chosen, not only pointed at. */pinned?:boolean;/** The point was tapped before this chart ran, and the page stays where it is (first-press.ts). */dockSeen?:boolean;overlays?:ChartOverlays};

/**
 * The plot is drawn in units of a 1000 by 1000 box and placed with percentages, so one drawing fits every width.
 * The frame's size, the margins and every choice that depends on width live in compare-explorer.css.
 */
const U=1000;
const PLOT_LEFT=52,PLOT_BOTTOM=58,PLOT_TOP=34;
/** The lane of family names shows from this frame width up. Keep in step with compare-explorer.css. */
const LANE_MIN_WIDTH=720;
/** From here up the lane also prints each family's two values. */
const LANE_VALUES_WIDTH=820;
const LANE_GAP=19,LANE_TOP=6,LANE_BOTTOM=4;
const at=(value:number)=>pct(value/U);
const atW=(value:number)=>cq(value/U,'w');
const familyKey=chartFamilyKey;
const clip=(text:string,limit:number)=>text.length>limit?text.slice(0,limit-1)+'…':text;
/** The frame height compare-explorer.css gives a scatter at this width. */
const frameHeight=(width:number,compact:boolean)=>width<600?380:compact?Math.min(500,Math.max(440,width*.5)):Math.min(640,Math.max(500,width*.76));
/** Segments of a polyline, so a line made of percentages can still bend. */
const segments=<T extends {cx:number;cy:number}>(points:readonly T[])=>points.slice(1).map((point,index)=>[points[index],point] as const);

/** Stretched over the plot as one path, so its dashes run on through every point and keep their length at any width. */
const ParetoPath=({line}:{line:Array<[number,number]>})=><svg viewBox={`0 0 ${U} ${U}`} preserveAspectRatio="none" width="100%" height="100%" overflow="visible">
  <polyline className="frontier-line" points={line.map(([x,y])=>round3(x)+','+round3(y)).join(' ')} vectorEffect="non-scaling-stroke"/></svg>;

const EMPTY_OVERLAYS:ChartOverlays={};

/** The level a printed score was measured at, as the tables draw it: a rising scale of six. */
function LevelBars({level,...place}:{level:string|undefined;className:string;x?:number;y?:number}){
  const step=levelStep(level);
  if(step===null)return null;
  const bar=(index:number)=>`M${index*3} 9v${-(3+index*1.2)}h2v${3+index*1.2}z`;
  const bars=(from:number,to:number)=>Array.from({length:to-from},(_,index)=>bar(from+index)).join('');
  return <svg {...place} width="17" height="9" viewBox="0 0 17 9" aria-hidden="true"><path className="level-rest" d={bars(step,6)}/><path d={bars(0,step)}/></svg>;
}

function ComparisonChart({series,referenceFrontier,scale,labels,endpointLane=false,compact=false,activeId,linkedFamily=null,onPreview,onPin,onDismiss,svgRef,onShowLinear,pinned=false,dockSeen=false,overlays=EMPTY_OVERLAYS}:Props){
  const id=useId(),scope=scopeClass(id),clipId=id+'clip',inkId=id+'ink';
  const [brush,setBrush]=useState<{x0:number;y0:number;x1:number;y1:number}|null>(null);
  const draggingBudget=useRef(false),drewZoom=useRef(false),hoveredId=useRef<string|null>(null);
  const [keyPoint,setKeyPoint]=useState<string|null>(null);
  const chartScale=scale??series.scale;
  const selectedPlottable=useMemo(()=>plottableSeriesPoints({...series,scale:chartScale}),[series,chartScale]);
  const isBars=series.kind==='bars'&&series.available&&selectedPlottable.length>0;

  const {budget=null,onBudget,budgetLabel,budgetBestId,budgetBestLabel,valueLines=false,sizeBySpeed=false,zoom=null,onZoom,soloFamily=null,onSolo,compareId=null,today=null,ghostLine,ghostLabel,domainPoints,frontierFocus=false,held=false}=overlays;
  const docked=pinned||held,dock=useRef<HTMLDivElement>(null);
  // Only a phone shows the dock. It opens under the plot, so it may be just below the screen. The next point leaves the page where it is.
  useEffect(()=>{if(docked&&!dockSeen&&dock.current?.offsetParent)bringIntoView(dock.current,'nearest');},[docked]);
  // While it shows, Escape or a tap on nothing in particular closes it. A control still does its own job and leaves it open.
  useEffect(()=>{
    if(!docked||!onDismiss)return;
    const shown=()=>Boolean(dock.current?.offsetParent);
    const key=(event:KeyboardEvent)=>{if(event.key==='Escape'&&shown()&&!document.querySelector('[role="dialog"]'))onDismiss();};
    const tap=(event:MouseEvent)=>{const {target}=event;
      if(event.defaultPrevented||!(target instanceof Element)||!shown()||target.closest(LEAVES_DOCK))return;
      onDismiss();};
    document.addEventListener('keydown',key);document.addEventListener('click',tap);
    return()=>{document.removeEventListener('keydown',key);document.removeEventListener('click',tap);};
  },[docked,onDismiss]);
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

    const families=[...new Map(series.points.map(point=>[familyKey(point),point])).values()];
    // Names that collide across labs or sources carry the lab so two lines never share one label.
    const nameCounts=new Map<string,number>();
    families.forEach(point=>nameCounts.set(point.family,(nameCounts.get(point.family)??0)+1));
    const laneName=(point:SeriesPoint)=>nameCounts.get(point.family)!>1?`${point.family} · ${point.provider??EXPLORER_SOURCE_LABELS[point.source]}`:point.family;
    const nameWidth=Math.max(0,...families.map(point=>Math.min(26,laneName(point).length)))*6.9;
    const laneWidth=laneAllowed?Math.round(Math.min(246,Math.max(140,nameWidth+52))):null;
    const laneWideWidth=laneWidth!==null?laneWidth+(families.some(point=>levelStep(point.reasoning)!==null)?112:90):null;

    const extraDomain=(domainPoints??[]).filter(point=>chartScale!=='log'||point.x>0);
    // The plot box itself is 1000 by 1000; the frame's margins are CSS.
    const plot=plotGeometry([...geometryInput,...extraDomain.map(point=>({...point,id:'domain:'+point.id}))],series.kind,chartScale,U,U+66,0,0,0,zoom,true,isTimeLabel(series.xLabel));
    const inPlot=(point:{cx:number;cy:number})=>point.cx>=-.5&&point.cx<=U+.5&&point.cy>=-.5&&point.cy<=U+.5;
    const drawn=plot.points.filter(point=>!point.id.startsWith('domain:')) as Array<typeof plot.points[number]&SeriesPoint>;
    const byId=new Map(drawn.map(point=>[point.id,point]));
    const selectedIds=new Set(selectedPlottable.map(point=>point.id));
    const inspectablePoints=drawn.filter(point=>(selectedIds.has(point.id)||currentFrontierIds.has(point.id))&&inPlot(point));
    const frontierFamilies=new Set(inspectablePoints.filter(point=>frontierIds.has(point.id)).map(familyKey));
    const selectedFamilies=new Set(inspectablePoints.filter(point=>selectedIds.has(point.id)).map(familyKey));

    // Reasoning switched off is another way to run the model, so it stays off the line from least effort to most.
    const lines=compatibleVariantLines(selectedPlottable.filter(point=>point.reasoning!=='none')).map(points=>[...points]
      .sort(byEffort)
      .map(point=>byId.get(point.id)).filter((point):point is NonNullable<typeof point>=>Boolean(point))).filter(points=>points.length>1&&(!frontierFocus||frontierFamilies.has(familyKey(points[0]))));

    const endpointCandidates=inspectablePoints.filter(point=>!frontierFocus||frontierFamilies.has(familyKey(point))).sort(standingFirst).map(point=>({id:point.id,group:familyKey(point),label:laneName(point),cx:point.cx,cy:point.cy}));
    const endpointGroups=new Set(endpointCandidates.map(point=>point.group)).size;
    const laneCapacity=(width:number)=>Math.floor((frameHeight(width,compact)-PLOT_TOP-PLOT_BOTTOM-LANE_TOP-LANE_BOTTOM)/LANE_GAP)+1;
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
    const placed={xPixel:plot.xPixel,yPixel:plot.yPixel,drawable:(x:number)=>!plot.logX||x>0};
    const paretoLines=Object.entries((displayReference??series).frontierGroups).map(([key,ids])=>
      ({key,line:paretoLine((displayReference??series).points.filter(point=>ids.includes(point.id)),placed)})).filter(({line})=>line.length>1);
    // The name sits over the best score on the line, where nothing can be plotted above it.
    const top=paretoLines.flatMap(({line})=>line).sort((a,b)=>a[1]-b[1])[0];
    const paretoLabelAt=top&&inPlot({cx:top[0],cy:top[1]})?top:null;
    const ghostPath=paretoLine(ghostLine??[],placed);
    const pointMeta=inspectablePoints.map(point=>{
      const key=familyKey(point),stale=stalenessTier(point.receipt.observedAt,today);
      return {
        point,key,stale,cx:at(point.cx),cy:at(point.cy),
        color:labFamilyColor(point.family,point.provider),
        isFrontier:frontierIds.has(point.id),
        ariaLabel:point.label+': '+axisValue(point.y,series.yLabel)+' '+axisWords(series.yLabel).title+', '+axisValue(point.x,series.xLabel)+' '+axisWords(series.xLabel).title.toLowerCase()+(selectedIds.has(point.id)?'':' · Pareto reference model'),
      };
    // Drawn last, so a faded mark never covers a point on the line.
    }).sort((a,b)=>Number(a.isFrontier)-Number(b.isFrontier));

    const xTicks=plot.xTicks.map(tick=>({at:tick.position/U,label:axisTick(tick.value,series.xLabel),tier:tickTier(tick.value,plot.logX,series.xLabel)}));
    const rightMargin=(width:number)=>laneWidth===null||width<LANE_MIN_WIDTH?16:width<LANE_VALUES_WIDTH?laneWidth:laneWideWidth!;
    // Every tick keeps its mark; which ones keep their label depends on the room.
    const tickRules=widthRuns(240,1400,width=>fittingTicks(xTicks,width-PLOT_LEFT-rightMargin(width))).map(run=>{
      const hidden=xTicks.map((_,index)=>index).filter(index=>!run.value.includes(index));
      return hidden.length?inRun('chart',run,hidden.map(index=>`.${scope} [data-xt="${index}"]`).join(',')+'{display:none}'):'';
    }).join('');
    const ends=endpointLabels(endpointCandidates,{top:0,bottom:endpointGroups*LANE_GAP,gap:LANE_GAP,activeId:null})
      .map(item=>({group:item.group,point:byId.get(item.id)!})).sort((a,b)=>b.point.y-a.point.y||a.point.x-b.point.x||a.group.localeCompare(b.group));
    return {
      currentFrontierIds,families,
      laneName,laneWidth,laneWideWidth,plot,byId,selectedIds,inspectablePoints,selectedFamilies,lines,
      endpointCandidates,endpointGroups,laneWidths,baseLaneSets,laneRules,costAxis,radiusFor,speeds,valuePaths,
      paretoLines,paretoLabelAt,ghostPath,pointMeta,xTicks,tickRules,ends,
    };
  },[isBars,series,referenceFrontier,displayReference,chartScale,selectedPlottable,laneAllowed,domainPoints,zoom,frontierFocus,compact,scope,sizeBySpeed,valueLines,today,ghostLine]);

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

  const {currentFrontierIds,families,laneName,laneWidth,laneWideWidth,plot,byId,inspectablePoints,selectedFamilies,lines,laneRules,costAxis,radiusFor,speeds,valuePaths,
    paretoLines,paretoLabelAt,ghostPath,pointMeta,xTicks,tickRules,ends}=base!;

  const activePoint=activeId?(byId.get(activeId)??null):null;
  const activeInspectable=activePoint&&inspectablePoints.some(point=>point.id===activePoint.id)?activePoint:null;
  // The points are one tab stop: the arrows walk along a model and between models from there.
  const tabStop=(activeInspectable??inspectablePoints.find(point=>point.id===keyPoint)??ends[0]?.point??inspectablePoints[0])?.id;
  const activeFamily=activeInspectable?familyKey(activeInspectable):null;
  const linkedPoint=linkedFamily?families.find(point=>point.family===linkedFamily):undefined;
  const focusFamily=activeFamily??(linkedPoint?familyKey(linkedPoint):null)??soloFamily;
  // One emphasis rule for lines, points and labels: inspection wins, then a row pointed at, then a held family.
  // While the Pareto line is drawn, its points lead and every other mark steps back. Names and numbers are always `onLine`, so they never fade.
  const emphasis=(key:string,onLine=true)=>key===focusFamily?'focus':paretoLines.length?(onLine?'lead':'back'):focusFamily?'dim':selectedFamilies.has(key)?'plain':'rest';
  const paretoRule=(displayReference?'no other current model':'no other model shown')+(series.higherXIsBetter?' scores at least as high and is faster, or scores higher at the same speed':isTimeLabel(series.xLabel)?' scores at least as high in less time, or higher in the same time':' scores at least as high for less, or higher for the same cost');
  const radius=(point:SeriesPoint)=>radiusFor?.(point.outputSpeed)??(activeId===point.id?6.5:4.75);
  const beaten=held&&activeInspectable?new Set(dominators(activeInspectable,inspectablePoints,series.higherXIsBetter).map(point=>point.id)):new Set<string>();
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
  /** The record the pointer means, in the pixels the browser laid out. Of two in one place, the one drawn on top. */
  const pointed=(event:{clientX:number;clientY:number},reach?:number)=>{
    const {x,y,box}=plotPoint(event);if(!box)return null;
    const mark=(point:{id:string;cx:number;cy:number})=>({id:point.id,x:point.cx*box.width/U,y:point.cy*box.height/U});
    return nearestMark(x*box.width/U,y*box.height/U,pointMeta.map(({point})=>mark(point)),lines.map(points=>({points:points.map(mark)})),reach);
  };
  const point=(event:ReactPointerEvent<SVGRectElement>)=>{
    if(brush){moveBrush(event);return;}
    if(event.pointerType==='touch')return;
    const id=pointed(event);if(id!==hoveredId.current){hoveredId.current=id;onPreview(id);}
  };
  const startBrush=(event:ReactPointerEvent<SVGRectElement>)=>{
    drewZoom.current=false;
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
    if(wide>12&&tall>12&&onZoom)drewZoom.current=true;
    if(wide>12&&tall>12&&onZoom)onZoom({x:[plot.xValueAt(Math.min(brush.x0,brush.x1)),plot.xValueAt(Math.max(brush.x0,brush.x1))],
      y:[plot.yValueAt(Math.max(brush.y0,brush.y1)),plot.yValueAt(Math.min(brush.y0,brush.y1))]});
    setBrush(null);
  };
  const dragBudget=(event:ReactPointerEvent<HTMLDivElement>)=>{if(draggingBudget.current&&onBudget)onBudget(plot.xValueAt(clampUnit(plotPoint(event).x)));};
  const nudgeBudget=(direction:number)=>{if(onBudget&&budgetX!==null)onBudget(plot.xValueAt(clampUnit(budgetX+direction*U*.03)));};

  /** A tick label the reading's flag would cover. Phones have less room, so more labels step aside there. */
  const underFlag=(position:number)=>{const gap=activeInspectable?Math.abs(position-activeInspectable.cx):U;return gap<70?'':gap<135?'narrow':undefined;};
  const xWords=axisWords(series.xLabel),yWords=axisWords(series.yLabel);
  const readingRows=activeInspectable?inspectablePoints.filter(point=>familyKey(point)===activeFamily&&point.cohortKey===activeInspectable.cohortKey)
      .sort(byEffort):[];
  const budgetText=budget!==null?(budgetLabel?.(budget)??formatChartNumber(budget)):'';
  const canvasStyle={'--lane-narrow':laneWidth!==null?laneWidth+'px':undefined,'--lane-wide':laneWideWidth!==null?laneWideWidth+'px':undefined} as CSSProperties;
  // Too many families for the lane, or no lane at all: the key under the plot names every one of them.
  const keyAlways=!laneAllowed||laneSets.some(set=>set.hidden>0);

  return <div className={'comparison-plot is-scatter'+(compact?' is-compact':'')} data-chart-frame>
    {!series.available?<div className="plot-empty"><h2>Awaiting data access</h2><p>{series.unavailableReason}</p></div>:
    !selectedPlottable.length&&!currentFrontierIds.size?<div className="plot-empty">{series.points.length&&chartScale==='log'?<>
      <h2>Nothing to plot on Log</h2><p>Every selected measurement ({series.points.length}) is zero or negative on this axis, so none can sit on a log scale.</p>
      {onShowLinear?<button type="button" className="scale-notice-action" onClick={onShowLinear}>Show all on Linear</button>:null}</>:
      <><h2>No comparable measurements selected</h2><p>Choose models with measurements for this view.</p></>}</div>:
    <><div className={'plot-canvas '+scope} data-chart-canvas data-lane={laneAllowed?'':undefined} data-inspecting={focusFamily?'true':undefined} style={canvasStyle}>
      {laneRules||tickRules?<style dangerouslySetInnerHTML={{__html:laneRules+tickRules}}/>:null}
      <svg className="plot-frame-layer">
        <text className="plot-label plot-label-y" x="0" y="17">{yWords.title}</text>
        <g className="plot-right-anchor">
          {speeds.length?<g className="plot-wide-key" aria-label="Point size shows output speed">
            <circle className="size-key" cx="-306" cy="13" r="3.5"/><circle className="size-key" cx="-288" cy="13" r="8"/>
            <text className="plot-legend" x="-274" y="17">{formatChartNumber(Math.min(...speeds))} to {formatChartNumber(Math.max(...speeds))} tokens/s</text></g>:null}
          {ghostLine&&ghostLine.length>1&&ghostLabel?<text className="plot-legend ghost-frontier-label" x="0" y="17" textAnchor="end">{ghostLabel}</text>:null}
        </g>
        <text className="plot-label plot-x-title" textAnchor="middle">{xWords.title}</text>
      </svg>

      <div className="plot-box">
        <svg ref={svgRef} className="plot-layer" role="group" aria-label={series.yLabel+' versus '+series.xLabel}>
          <title>{series.yLabel+' versus '+series.xLabel}</title>
          <defs>
            <clipPath id={clipId}><rect className="plot-clip" x="0" y="-8" width="100%"/></clipPath>
          </defs>
          {plot.yTicks.map(tick=><g key={tick.label+':'+tick.position}><line className="plot-grid" x1="0" x2="100%" y1={at(tick.position)} y2={at(tick.position)}/>
            <text className="plot-tick" data-under={activeInspectable&&Math.abs(tick.position-activeInspectable.cy)<45?'':undefined} x="0" dx="-10" y={at(tick.position)} dy="4" textAnchor="end">{tick.label}</text></g>)}
          {xTicks.map((tick,index)=>tick.tier===0&&plot.logX?<line key={'grid:'+index} className="plot-grid" x1={pct(tick.at)} x2={pct(tick.at)} y1="0" y2="100%"/>:null)}
          {xTicks.map((tick,index)=><svg key={tick.label+':'+tick.at} x={pct(tick.at)} y="100%" overflow="visible"><line className="plot-tick-mark" x1="0" x2="0" y1="0" y2={tick.tier===0?6:4}/>
            <text className="plot-tick" data-xt={index} data-under={underFlag(tick.at*U)} x="0" y="21" textAnchor="middle">{tick.label}</text></svg>)}
          <line className="plot-axis" x1="0" x2="100%" y1="100%" y2="100%"/>

          {valuePaths.map(path=>{const end=path.samples[path.samples.length-1];const top=end.cy<=2;
            return <g key={'value:'+path.level} className="value-line" aria-hidden="true">
              {segments(path.samples).map(([from,to],index)=><line key={index} x1={at(from.cx)} y1={at(from.cy)} x2={at(to.cx)} y2={at(to.cy)}/>)}
              <text x={at(end.cx)} dx={top?4:-4} y={top?0:at(end.cy)} dy={top?11:-5} textAnchor={top?'start':'end'}>{formatChartNumber(path.level)} pts per $</text>
            </g>;})}
          {laneSets.map(set=><g key={'leaders:'+set.index} className="plot-lane-part" data-lane-set={laneSets.length>1?set.index:undefined}>
            {set.labels.map((item,index)=>{const point=byId.get(item.id);if(!point)return null;
              const t=item.cx/U,u=item.cy/U,y=stackedLabelY(set.fractions,index,{gap:LANE_GAP,top:LANE_TOP,bottom:LANE_BOTTOM});
              const dx=`calc(${cq(1-t,'w')} + 2px)`,dy=`calc(${y} - ${cq(u,'h')})`;
              return <g key={item.group} className="family-endpoint-leader" data-emphasis={emphasis(item.group,false)}
                style={{transform:`translate(calc(${cq(t,'w')} + 7px),${cq(u,'h')}) rotate(atan2(${dy},${dx}))`}}>
                <rect y="-.5" height="1" fill={labFamilyColor(point.family,point.provider)} style={{width:`hypot(${dx},${dy})`}}/></g>;})}
          </g>)}
          <g clipPath={`url(#${clipId})`}>
            {lines.map(points=><g key={'line:'+familyKey(points[0])+':'+points[0].cohortKey} className="variant-link" data-emphasis={emphasis(familyKey(points[0]),false)}
              stroke={labFamilyColor(points[0].family,points[0].provider)}>
              {segments(points).map(([from,to])=><line key={from.id+':'+to.id} x1={at(from.cx)} y1={at(from.cy)} x2={at(to.cx)} y2={at(to.cy)}/>)}</g>)}
            {ghostPath.length?<g className="frontier-boundary is-ghost" aria-label={ghostLabel}><ParetoPath line={ghostPath}/></g>:null}
            {paretoLines.length?<g className="frontier-boundary" aria-label={displayReference?'Current Pareto line':'Pareto line'}>
              <title>{'Pareto line: for each model on it, '+paretoRule}</title>
              {paretoLines.map(({key,line})=><ParetoPath key={key} line={line}/>)}</g>:null}
          </g>

          {activeInspectable?<g className="point-guide" aria-hidden="true">
            <line x1={at(activeInspectable.cx)} x2={at(activeInspectable.cx)} y1={at(activeInspectable.cy)} y2="100%"/>
            <line x1="0" x2={at(activeInspectable.cx)} y1={at(activeInspectable.cy)} y2={at(activeInspectable.cy)}/>
          </g>:null}

          {pointMeta.map(({point,key,stale,cx,cy,color,isFrontier,ariaLabel})=>{const size=radius(point);
            return <g key={point.id} data-point={point.id} role="button" tabIndex={point.id===tabStop?0:-1} aria-label={ariaLabel}
            className={'chart-point'+(activeId===point.id?' is-active':'')+(isFrontier?' is-frontier':'')+(compareId===point.id?' is-compared':'')+(budgetBest?.id===point.id?' is-budget-best':'')}
            data-emphasis={emphasis(key,isFrontier)} data-off={point.reasoning==='none'?'':undefined} data-beats={beaten.has(point.id)?'true':undefined} data-stale={stale||undefined}
            onFocus={()=>onPreview(point.id)}
            onBlur={()=>onPreview(null)} onClick={event=>onPin(point.id,event.shiftKey)}
            onKeyDown={event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();onPin(point.id,event.shiftKey);return;}
              const next=pointAfterKey(event.key,point,inspectablePoints);if(!next)return;
              event.preventDefault();setKeyPoint(next.id);
              event.currentTarget.parentElement!.querySelector<SVGGElement>(`[data-point="${CSS.escape(next.id)}"]`)?.focus();}}>
            {budgetBest?.id===point.id||compareId===point.id?<circle className="callout-ring" cx={cx} cy={cy} r={Math.round((size+4.5)*100)/100}/>:null}
            <circle className="point-mark" cx={cx} cy={cy} r={Math.round(size*100)/100} style={{'--mark':color} as CSSProperties}/>
          </g>;})}

          {budgetX!==null?<rect className="budget-shade" aria-hidden="true" style={{x:at(budgetX),y:'-8px',width:at(U-budgetX),height:'calc(100% + 8px)'}}/>:null}
          {/* The mark again, over any other that shares its place. */}
          {activeInspectable?<g className="chart-point is-active" data-off={activeInspectable.reasoning==='none'?'':undefined} aria-hidden="true">
            <circle className="point-mark" cx={at(activeInspectable.cx)} cy={at(activeInspectable.cy)} r={radius(activeInspectable)} style={{'--mark':labFamilyColor(activeInspectable.family,activeInspectable.provider)} as CSSProperties}/>
            <circle className="inspection-ring" cx={at(activeInspectable.cx)} cy={at(activeInspectable.cy)} r={radius(activeInspectable)+3}/></g>:null}
          {brush?<rect className="zoom-brush" aria-hidden="true" x={at(Math.min(brush.x0,brush.x1))} y={at(Math.min(brush.y0,brush.y1))}
            width={at(Math.abs(brush.x1-brush.x0))} height={at(Math.abs(brush.y1-brush.y0))}/>:null}
          {paretoLabelAt?<text className="frontier-label" x={at(paretoLabelAt[0])} y={at(paretoLabelAt[1])} dy="-12" textAnchor={paretoLabelAt[0]<U*.15?'start':paretoLabelAt[0]>U*.85?'end':'middle'}>Pareto line</text>:null}
          {/* One surface answers for every mark, so a near miss still finds the closest point. */}
          <rect className="plot-surface" data-on={activeInspectable?'':undefined} x="-8" y="-8" fill="transparent"
            onPointerDown={startBrush} onPointerMove={point} onPointerUp={endBrush} onPointerCancel={()=>setBrush(null)}
            onPointerLeave={()=>{if(hoveredId.current){hoveredId.current=null;onPreview(null);}}}
            onClick={event=>{if(drewZoom.current){drewZoom.current=false;return;}const id=pointed(event,TAP_REACH);if(id){event.preventDefault();onPin(id,event.shiftKey);}}} onDoubleClick={()=>onZoom?.(null)}/>
        </svg>

        {laneSets.length?<svg className="plot-lane plot-lane-part" aria-label="Families">
          {/* A one-color lab mark takes the color of the text. WebKit ignores CSS filter functions on an SVG image, so this is a filter element. */}
          <defs><filter id={inkId} colorInterpolationFilters="sRGB"><feFlood className="lab-mark-ink"/><feComposite in2="SourceAlpha" operator="in"/></filter></defs>
          <g className="family-endpoint-heads" aria-hidden="true"><text className="plot-legend" x={laneWideWidth!-64} y="-17" textAnchor="end">{yWords.short}</text>
            <text className="plot-legend" x={laneWideWidth!-2} y="-17" textAnchor="end">{xWords.short}</text></g>
          {laneSets.map(set=><g key={'lane:'+set.index} data-lane-set={laneSets.length>1?set.index:undefined}>
            {set.labels.map((item,index)=>{const point=byId.get(item.id);if(!point)return null;
              const mark=providerIcon(point.provider,point.family),color=labFamilyColor(point.family,point.provider),name=laneName(point);
              const activate=()=>onSolo?onSolo(soloFamily===item.group?null:item.group):onPin(item.id);
              return <g key={item.group} className="family-endpoint" data-emphasis={emphasis(item.group)} data-reference={selectedFamilies.has(item.group)?undefined:'true'} data-pin={onSolo?undefined:item.id} aria-label={name+(levelStep(point.reasoning)===null?'':', '+reasoningLabel(point.reasoning))+' endpoint'}
                role="button" tabIndex={0} aria-pressed={onSolo?soloFamily===item.group:undefined}
                style={{transform:`translate(16px,${stackedLabelY(set.fractions,index,{gap:LANE_GAP,top:LANE_TOP,bottom:LANE_BOTTOM})})`}}
                onPointerEnter={()=>onPreview(item.id)} onPointerLeave={()=>onPreview(null)}
                onFocus={()=>onPreview(item.id)} onBlur={()=>onPreview(null)} onClick={activate}
                onKeyDown={event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();activate();}}}>
                <rect className="family-endpoint-hit" x="-12" y="-9.5" height="19" fill="transparent"/>
                <circle cx="0" cy="0" r="3.5" fill={color}/>
                {mark?<image className="lab-mark" filter={mark.mono?`url(#${inkId})`:undefined} href={mark.src} x="11" y="-7" width="14" height="14"/>:null}
                <text className="family-endpoint-label" x={mark?31:11} y="4"><title>{`${name}${levelStep(point.reasoning)===null?'':' '+reasoningLabel(point.reasoning)} · ${point.provider??''} · ${EXPLORER_SOURCE_LABELS[point.source]}`}</title>{clip(name,26)}</text>
                <LevelBars className="family-endpoint-level level-bars" level={point.reasoning} x={laneWideWidth!-129} y={-4.5}/>
                <text className="family-endpoint-value is-score" x={laneWideWidth!-80} y="4" textAnchor="end">{axisValue(point.y,series.yLabel)}</text>
                <text className="family-endpoint-value" x={laneWideWidth!-18} y="4" textAnchor="end">{axisValue(point.x,series.xLabel)}</text>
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

        {activeInspectable?<>
          <span className="axis-flag is-x" aria-hidden="true" style={{left:at(activeInspectable.cx)}}>{axisValue(activeInspectable.x,series.xLabel)}</span>
          <span className="axis-flag is-y" aria-hidden="true" style={{top:at(activeInspectable.cy)}}>{axisValue(activeInspectable.y,series.yLabel)}</span>
          <PointReading rows={readingRows} active={activeInspectable} xLabel={series.xLabel} yLabel={series.yLabel} left={activeInspectable.cx/U} top={activeInspectable.cy/U} docked={docked}
            above={activeInspectable.cy/U*(380-PLOT_TOP-PLOT_BOTTOM)+PLOT_TOP>readingHeight(readingRows.length)+16}/>
        </>:null}
      </div>
    </div>
    {docked&&activeInspectable?<PointDock dockRef={dock} rows={readingRows} active={activeInspectable} xLabel={series.xLabel} yLabel={series.yLabel}
      onDetails={button=>{const record=button.closest('.chart-panel,.overview-chart-wrap')?.querySelector<HTMLElement>('.observation-details');
        if(record){bringIntoView(record,'start');record.querySelector('button')?.focus({preventScroll:true});}}}
      onClose={byKey=>{const {id}=activeInspectable;onDismiss?.();
        if(byKey)svgRef.current?.querySelector<SVGGElement>(`[data-point="${CSS.escape(id)}"]`)?.focus();}}/>:null}
    {ends.length?<ul className="family-key" data-always={keyAlways||undefined} data-score={yWords.short} data-value={xWords.short} aria-label="Visible model families">
      {ends.map(({group,point})=>{const activate=()=>onSolo?onSolo(soloFamily===group?null:group):onPin(point.id);
        return <li key={group}><button type="button" data-pin={onSolo?undefined:point.id} data-emphasis={emphasis(group)} aria-pressed={onSolo?soloFamily===group:undefined} onClick={activate}
          onPointerEnter={event=>{if(event.pointerType!=='touch')onPreview(point.id);}} onPointerLeave={event=>{if(event.pointerType!=='touch')onPreview(null);}}>
          <i style={{background:labFamilyColor(point.family,point.provider)}}/><span>{laneName(point)}</span><b>{axisValue(point.y,series.yLabel)}<LevelBars className="level-bars" level={point.reasoning}/>{levelStep(point.reasoning)===null?null:<span className="sr-only">{reasoningLabel(point.reasoning)}</span>}</b><small>{axisValue(point.x,series.xLabel)}</small></button></li>;})}
    </ul>:null}</>}
  </div>;
}

export default memo(ComparisonChart);
