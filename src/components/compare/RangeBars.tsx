import {useId,useMemo,type CSSProperties,type KeyboardEvent,type RefObject} from 'react';
import {plotGeometry} from '../../lib/compare-geometry';
import {labFamilyColor} from '../../lib/family-color';
import {providerIcon} from '../../lib/provider-icons';
import {buildRangeRows,hasRange,type RangeLevel,type RangeRow} from '../../lib/range-rows';
import {plottableSeriesPoints,type CompareSeries} from '../../lib/compare-series';
import {cq,inRun,pct,scopeClass,widthRuns} from '../../lib/chart-responsive';

type Props={series:CompareSeries;scale:'linear'|'log';activeId:string|null;onPreview:(id:string|null)=>void;onPin:(id:string,extend?:boolean)=>void;svgRef:RefObject<SVGSVGElement|null>;onShowLinear?:()=>void};

const money=(value:number)=>{
 const digits=value>=100?0:value>=1?2:value>=.01?3:4;
 return new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',minimumFractionDigits:Math.min(2,digits),maximumFractionDigits:digits}).format(value);
};
const TEXT_WIDTH=6.4;
/** The frame's measures at a given width. Keep in step with the .rbars rules in compare-explorer.css. */
const frameAt=(width:number)=>{
 const narrow=width<520;
 const left=narrow?12:Math.min(250,Math.max(130,width*.3))+12,right=narrow?12:24;
 return {left,axis:width-left-right};
};
type Place='right'|'left'|'under';

/**
 * One row per model family. A bar runs from the cheapest to the dearest measured reasoning level, a tick marks each
 * level, and the two end values are printed. The horizontal axis is the cost the explorer is already showing.
 * Positions are percentages of the axis; where the end values go and which marks have room is decided per
 * frame width in CSS, so the drawing is final before any script runs.
 */
export default function RangeBars({series,scale,activeId,onPreview,onPin,svgRef,onShowLinear}:Props){
 const scope=scopeClass(useId());
 const points=useMemo(()=>plottableSeriesPoints({...series,scale}),[series,scale]);
 const rows=useMemo(()=>buildRangeRows(points),[points]);
 const note='Each bar runs from a model’s cheapest to its dearest reasoning level.';

 if(!series.available)return <div className="comparison-plot range-bars" data-chart-frame><div className="plot-empty"><h2>Awaiting data access</h2><p>{series.unavailableReason}</p></div></div>;
 if(!points.length)return <div className="comparison-plot range-bars" data-chart-frame><div className="plot-empty">{series.points.length&&scale==='log'?<>
  <h2>Nothing to plot on Log</h2><p>Every selected measurement ({series.points.length}) is zero or negative on this axis, so none can sit on a log scale.</p>
  {onShowLinear?<button type="button" className="scale-notice-action" onClick={onShowLinear}>Show all on Linear</button>:null}</>:
  <><h2>No comparable measurements selected</h2><p>Choose models with measurements for this view.</p></>}</div></div>;
 if(!hasRange(rows))return <div className="comparison-plot range-bars" data-chart-frame><div className="plot-empty"><h2>No range to draw</h2>
  <p>No selected family has two measured reasoning levels. Choose one with several.</p></div></div>;

 // Positions as 0..1 of the axis.
 const geometry=plotGeometry(points.map(point=>({id:point.id,x:point.x,y:0})),'scatter',scale,1000,300,20,0,0);
 const at=(value:number)=>geometry.xPixel(value)/1000;
 const step=geometry.xTicks.length>1?Math.abs(geometry.xTicks[1].position-geometry.xTicks[0].position)/1000:0;
 const xTitle=series.xLabel+(series.higherXIsBetter?' · higher is better':' · lower is better')+(scale==='log'?' · log scale':'');

 const texts=rows.map(row=>{
  const valueText=row.single?money(row.min):money(row.min)+' to '+money(row.max);
  const noteText=row.single?'One level measured':'';
  return {valueText,noteText,width:(valueText.length+(noteText?noteText.length+1:0))*TEXT_WIDTH};
 });
 /** What fits in a row at one frame width: where the end values go, whether the levels fold, and which initials step aside. */
 const rowState=(row:RangeRow,rowIndex:number,width:number)=>{
  const {left,axis}=frameAt(width),textWidth=texts[rowIndex].width;
  const startX=left+at(row.min)*axis,endX=left+at(row.max)*axis;
  const folded=!row.single&&endX-startX<(row.levels.length-1)*7;
  const place:Place=endX+10+textWidth<=width-4?'right':startX-10-textWidth>=left-4?'left':'under';
  const closeAbove:number[]=[],crowded:number[]=[];
  row.levels.forEach((level,index)=>{
   const x=left+at(level.x)*axis;
   if(closeAbove.some(other=>Math.abs(other-x)<22))crowded.push(index);else if(level.initial!=='?')closeAbove.push(x);
  });
  return {place,folded,crowded};
 };
 const rules=[
  step?widthRuns(240,2000,width=>Math.max(1,Math.ceil(55/Math.max(step*frameAt(width).axis,1)))).map(run=>{
   const hidden=geometry.xTicks.map((_tick,index)=>index).filter(index=>index%run.value!==0);
   return hidden.length?inRun('chart',run,hidden.map(index=>`.${scope} [data-tick="${index}"]`).join(',')+'{display:none}'):'';
  }).join(''):'',
  ...rows.map((row,rowIndex)=>widthRuns(240,2000,width=>rowState(row,rowIndex,width)).map(run=>{
   const own=`.${scope} [data-row="${rowIndex}"]`,{place,folded,crowded}=run.value;
   return inRun('chart',run,[
    place!=='right'?`${own} .rv-right{display:none}${own} .rv-${place}{display:inline}`:'',
    folded?`${own}{--fold-min:8px}${own} .range-tick:not(.is-active):not(:focus-visible):not(:hover) .range-tick-mark{opacity:0}${own} .range-initial{visibility:hidden}`:'',
    crowded.length?crowded.map(index=>`${own} [data-range-tick="${index}"] .range-initial`).join(',')+'{visibility:hidden}':'',
   ].join(''));
  }).join('')),
 ].join('');

 const focusTick=(target:Element|null|undefined)=>{if(target instanceof SVGGElement)target.focus();};
 const move=(event:KeyboardEvent<SVGGElement>,rowIndex:number,tickIndex:number,level:RangeLevel)=>{
  if(event.key==='Enter'||event.key===' '){event.preventDefault();onPin(level.id,event.shiftKey);return;}
  const root=event.currentTarget.closest('[data-chart-canvas]');if(!root)return;
  const find=(row:number,tick:number)=>root.querySelector(`[data-range-row="${row}"][data-range-tick="${tick}"]`);
  if(event.key==='ArrowRight'||event.key==='ArrowLeft'){
   event.preventDefault();
   const next=event.key==='ArrowRight'?tickIndex+1:tickIndex-1;
   focusTick(find(rowIndex,Math.max(0,Math.min(rows[rowIndex].levels.length-1,next))));
  }
  if(event.key==='ArrowDown'||event.key==='ArrowUp'){
   event.preventDefault();
   const target=Math.max(0,Math.min(rows.length-1,rowIndex+(event.key==='ArrowDown'?1:-1)));
   if(target===rowIndex)return;
   // Land on the tick nearest in cost, so moving down a column keeps the reader's place.
   const levels=rows[target].levels;
   let nearest=0;
   levels.forEach((candidate,index)=>{if(Math.abs(at(candidate.x)-at(level.x))<Math.abs(at(levels[nearest].x)-at(level.x)))nearest=index;});
   focusTick(find(target,nearest));
  }
 };

 const renderRow=(row:RangeRow,rowIndex:number)=>{
  const color=labFamilyColor(row.family,row.provider);
  const start=at(row.min),end=at(row.max);
  // Split the bar at cost midpoints. Reasoning order can differ from price order.
  const costs=[...new Set(row.levels.map(level=>level.x))].sort((a,b)=>a-b);
  const {valueText,noteText,width:textWidth}=texts[rowIndex];
  const value=(place:Place)=><text className={'bar-value range-value rv-'+place} textAnchor={place==='right'?'start':'end'}
   x={place==='right'?pct(end):place==='left'?pct(start):0} dx={place==='right'?10:place==='left'?-10:0}
   y={place==='under'?undefined:4}
   style={place==='under'?{transform:`translate(min(calc(100cqw + var(--ar) - 4px),max(calc(${Math.round(textWidth+4)}px - var(--al)),${cq(end,'w')})),var(--uy))`}:undefined}>
   {valueText}{noteText?<tspan className="range-note-text" dx="6">{noteText}</tspan>:null}</text>;
  return <g key={row.key} className="range-row" data-row={rowIndex} data-single={row.single?'true':undefined} style={{'--i':rowIndex} as CSSProperties}>
   <line className="plot-grid range-row-rule" x1="0" x2="100%" y1="0" y2="0"/>
   <g className="range-bar-line">
    {row.single?null:<rect className="range-bar" x={pct(start)} y="-4" height="8" rx="2" fill={color} style={{width:`max(var(--fold-min,2px),${pct(end-start)})`}}/>}
    {value('right')}{value('left')}{value('under')}
    {row.levels.map((level,tickIndex)=>{
     const index=costs.indexOf(level.x),x=at(level.x);
     const left=index===0?'-12px':cq((at(costs[index-1])-x)/2,'w');
     const right=index===costs.length-1?'12px':cq((at(costs[index+1])-x)/2,'w');
     const tied=row.levels.filter(other=>other.x===level.x),height=44/tied.length;
     const name=`${level.label}, ${level.levelLabel}: ${money(level.x)} ${series.xLabel}, ${series.yLabel} ${level.y}`;
     return <g key={level.id} className={'chart-point range-tick'+(activeId===level.id?' is-active':'')} role="button" tabIndex={0} aria-label={name}
      data-range-row={rowIndex} data-range-tick={tickIndex}
      onPointerEnter={()=>onPreview(level.id)} onPointerLeave={()=>onPreview(null)} onFocus={()=>onPreview(level.id)} onBlur={()=>onPreview(null)} onClick={event=>onPin(level.id,event.shiftKey)}
      onKeyDown={event=>move(event,rowIndex,tickIndex,level)}>
      <title>{name}</title>
      <svg x={pct(at(level.x))} overflow="visible">
       <rect className="range-hit" y={-22+tied.indexOf(level)*height} height={height} fill="transparent"
        style={{x:left,width:`calc(${right} - ${left})`}}/>
       <rect className="point-mark range-tick-mark" x="-1.75" y="-9" width="3.5" height="18" rx="1" fill={color}/>
       <text className="range-initial" x="0" y="-13" textAnchor="middle" aria-hidden="true">{level.initial==='?'?'':level.initial}</text>
      </svg>
     </g>;})}
   </g>
  </g>;
 };

 return <div className="comparison-plot range-bars" data-chart-frame>
  <p className="range-view-note">{note}</p>
  <div className={'rbars '+scope} data-chart-canvas style={{'--n':rows.length} as CSSProperties}>
   {rules?<style dangerouslySetInnerHTML={{__html:rules}}/>:null}
   <div className="rbars-labels">
    {rows.map((row,rowIndex)=>{const mark=providerIcon(row.provider,row.family);
     return <div key={row.key} className={'rbars-label'+(mark?' has-mark':'')} style={{'--i':rowIndex} as CSSProperties}>
      {mark?<img className={'lab-mark'+(mark.mono?' is-mono':'')} src={mark.src} alt="" width="14" height="14"/>:null}
      <span className="bar-identity" title={row.label}>{row.label}</span>
     </div>;})}
   </div>
   <div className="rbars-axis">
    <svg ref={svgRef} role="group" aria-label={series.xLabel+' range by reasoning level'}>
     <title>{series.xLabel+' range by reasoning level'}</title>
     {geometry.xTicks.map((tick,index)=><g key={tick.label} data-tick={index}><line className="plot-grid" x1={pct(tick.position/1000)} x2={pct(tick.position/1000)} y1="0" y2="100%"/>
      <text className="plot-tick" x={pct(tick.position/1000)} y="100%" dy="16" textAnchor="middle">{tick.label}</text></g>)}
     <line className="plot-axis" x1="0" x2="100%" y1="100%" y2="100%"/>
     {rows.map(renderRow)}
     <text className="plot-label" x="50%" y="100%" dy="38" textAnchor="middle">{xTitle}</text>
    </svg>
   </div>
  </div>
 </div>;
}
