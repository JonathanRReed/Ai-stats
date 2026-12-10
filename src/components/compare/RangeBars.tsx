import {useMemo,useRef,type KeyboardEvent,type RefObject} from 'react';
import {plotGeometry} from '../../lib/compare-geometry';
import {labFamilyColor} from '../../lib/family-color';
import {providerIcon} from '../../lib/provider-icons';
import {buildRangeRows,hasRange,type RangeLevel,type RangeRow} from '../../lib/range-rows';
import {plottableSeriesPoints,type CompareSeries} from '../../lib/compare-series';
import {useChartWidth} from '../../lib/use-chart-width';

type Props={series:CompareSeries;scale:'linear'|'log';activeId:string|null;onPreview:(id:string|null)=>void;onPin:(id:string)=>void;svgRef:RefObject<SVGSVGElement|null>;onShowLinear?:()=>void};

const money=(value:number)=>{
 const digits=value>=100?0:value>=1?2:value>=.01?3:4;
 return new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',minimumFractionDigits:Math.min(2,digits),maximumFractionDigits:digits}).format(value);
};
const TEXT_WIDTH=6.4;
const clip=(text:string,limit:number)=>text.length>limit?text.slice(0,Math.max(1,limit-1))+'…':text;

/**
 * One row per model family. A bar runs from the cheapest to the dearest measured reasoning level, a tick marks each
 * level, and the two end values are printed. The horizontal axis is the cost the explorer is already showing.
 */
export default function RangeBars({series,scale,activeId,onPreview,onPin,svgRef,onShowLinear}:Props){
 const frame=useRef<HTMLDivElement>(null);
 const [width,measured]=useChartWidth(frame,1000,300);
 const points=useMemo(()=>plottableSeriesPoints({...series,scale}),[series,scale]);
 const rows=useMemo(()=>buildRangeRows(points),[points]);
 const note='Each bar runs from a model’s cheapest to its dearest reasoning level.';

 if(!series.available)return <div className="comparison-plot range-bars" ref={frame} data-chart-frame data-measured={measured||undefined}><div className="plot-empty"><h2>Awaiting data access</h2><p>{series.unavailableReason}</p></div></div>;
 if(!points.length)return <div className="comparison-plot range-bars" ref={frame} data-chart-frame data-measured={measured||undefined}><div className="plot-empty">{series.points.length&&scale==='log'?<>
  <h2>Nothing to plot on Log</h2><p>Every selected measurement ({series.points.length}) is zero or negative on this axis, so none can sit on a log scale.</p>
  {onShowLinear?<button type="button" className="scale-notice-action" onClick={onShowLinear}>Show all on Linear</button>:null}</>:
  <><h2>No comparable measurements selected</h2><p>Choose models with measurements for this view.</p></>}</div></div>;
 if(!hasRange(rows))return <div className="comparison-plot range-bars" ref={frame} data-chart-frame data-measured={measured||undefined}><div className="plot-empty"><h2>No range to draw</h2>
  <p>No selected family has two measured reasoning levels. Choose one with several.</p></div></div>;

 const narrow=width<520;
 const labelColumn=narrow?0:Math.min(250,Math.max(130,Math.round(width*.3)));
 const left=narrow?12:labelColumn+12,rightPad=narrow?12:24;
 const rowHeight=narrow?76:60,top=10;
 const geometry=plotGeometry(points.map(point=>({id:point.id,x:point.x,y:0})),'scatter',scale,width,300,20,rightPad,left);
 const bottom=top+rows.length*rowHeight;
 const spacing=geometry.xTicks.length>1?Math.abs(geometry.xTicks[1].position-geometry.xTicks[0].position):55;
 const ticks=geometry.xTicks.filter((_tick,index)=>index%Math.max(1,Math.ceil(55/Math.max(spacing,1)))===0);
 const height=bottom+48;
 const xTitle=series.xLabel+(series.higherXIsBetter?' · higher is better':' · lower is better')+(scale==='log'?' · log scale':'');
 const labelChars=Math.max(12,Math.floor((narrow?width-24:labelColumn-34)/6.6));

 const focusTick=(target:Element|null|undefined)=>{if(target instanceof SVGGElement)target.focus();};
 const move=(event:KeyboardEvent<SVGGElement>,rowIndex:number,tickIndex:number,level:RangeLevel)=>{
  if(event.key==='Enter'||event.key===' '){event.preventDefault();onPin(level.id);return;}
  const root=event.currentTarget.ownerSVGElement;if(!root)return;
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
   levels.forEach((candidate,index)=>{if(Math.abs(geometry.xPixel(candidate.x)-geometry.xPixel(level.x))<Math.abs(geometry.xPixel(levels[nearest].x)-geometry.xPixel(level.x)))nearest=index;});
   focusTick(find(target,nearest));
  }
 };

 const renderRow=(row:RangeRow,rowIndex:number)=>{
  const rowTop=top+rowIndex*rowHeight,barY=narrow?rowTop+52:rowTop+36;
  const color=labFamilyColor(row.family,row.provider);
  const mark=narrow?null:providerIcon(row.provider,row.family);
  const startX=geometry.xPixel(row.min),endX=geometry.xPixel(row.max);
  // Levels closer together than a tick is wide would draw a solid block, so the row shows one mark and the range text instead.
  const folded=!row.single&&endX-startX<(row.levels.length-1)*7;
  const valueText=row.single?money(row.min):money(row.min)+' to '+money(row.max);
  const noteText=row.single?'One level measured':'';
  const textWidth=(valueText.length+(noteText?noteText.length+1:0))*TEXT_WIDTH;
  const right=geometry.right;
  // The end values sit right of the bar, or left of it, or under it when neither side has room.
  const place=endX+10+textWidth<=width-4?{x:endX+10,anchor:'start' as const,y:barY+4}
   :startX-10-textWidth>=left-4?{x:startX-10,anchor:'end' as const,y:barY+4}
   :{x:Math.min(width-4,Math.max(textWidth+4,endX)),anchor:'end' as const,y:barY+(narrow?20:21)};
  const closeAbove:number[]=[];
  return <g key={row.key} className="range-row" data-single={row.single?'true':undefined}>
   <line className="plot-grid" x1={left} x2={right} y1={rowTop+rowHeight} y2={rowTop+rowHeight}/>
   {mark?<image className={'lab-mark'+(mark.mono?' is-mono':'')} href={mark.src} x="4" y={barY-7} width="14" height="14"/>:null}
   <text className="bar-identity" x={narrow?12:mark?26:8} y={narrow?rowTop+22:barY+4}><title>{row.label}</title>{clip(row.label,labelChars)}</text>
   {row.single?null:<rect className="range-bar" x={startX} y={barY-4} width={Math.max(folded?8:2,endX-startX)} height="8" rx="2" fill={color}/>}
   <text className="bar-value range-value" x={place.x} y={place.y} textAnchor={place.anchor}>{valueText}{noteText?<tspan className="range-note-text" dx="6">{noteText}</tspan>:null}</text>
   {row.levels.map((level,tickIndex)=>{
    const x=geometry.xPixel(level.x),crowded=closeAbove.some(other=>Math.abs(other-x)<22);
    if(!crowded&&level.initial!=='?')closeAbove.push(x);
    const name=`${level.label}, ${level.levelLabel}: ${money(level.x)} ${series.xLabel}, ${series.yLabel} ${level.y}`;
    return <g key={level.id} className={'chart-point range-tick'+(activeId===level.id?' is-active':'')} role="button" tabIndex={0} aria-label={name}
     data-range-row={rowIndex} data-range-tick={tickIndex}
     onPointerEnter={()=>onPreview(level.id)} onPointerLeave={()=>onPreview(null)} onFocus={()=>onPreview(level.id)} onBlur={()=>onPreview(null)} onClick={()=>onPin(level.id)}
     onKeyDown={event=>move(event,rowIndex,tickIndex,level)}>
     <title>{name}</title>
     <rect x={x-12} y={barY-22} width="24" height="44" fill="transparent"/>
     <rect className="point-mark range-tick-mark" x={x-1.75} y={barY-9} width="3.5" height="18" rx="1" fill={color} opacity={folded&&activeId!==level.id?0:undefined}/>
     <text className="range-initial" x={x} y={barY-13} textAnchor="middle" aria-hidden="true">{folded||crowded||level.initial==='?'?'':level.initial}</text>
    </g>;})}
  </g>;
 };

 return <div className="comparison-plot range-bars" ref={frame} data-chart-frame data-measured={measured||undefined}>
  <p className="range-view-note">{note}</p>
  <svg ref={svgRef} viewBox={`0 0 ${width} ${height}`} style={{height}} role="group" aria-label={series.xLabel+' range by reasoning level'}>
   <title>{series.xLabel+' range by reasoning level'}</title>
   {ticks.map(tick=><g key={tick.label}><line className="plot-grid" x1={tick.position} x2={tick.position} y1={top} y2={bottom}/>
    <text className="plot-tick" x={tick.position} y={bottom+16} textAnchor="middle">{tick.label}</text></g>)}
   <line className="plot-axis" x1={left} x2={geometry.right} y1={bottom} y2={bottom}/>
   {rows.map(renderRow)}
   <text className="plot-label" x={(left+geometry.right)/2} y={bottom+38} textAnchor="middle">{xTitle}</text>
  </svg>
 </div>;
}
