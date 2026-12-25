import {Fragment,useId,type CSSProperties,type RefObject} from 'react';
import {horizontalBarLayout,numberRoom} from '../../lib/horizontal-bar-layout';
import {formatChartNumber} from '../../lib/compare-geometry';
import {axisTick,axisWords,exactValue,fittingTicks,tickTier} from '../../lib/compare-axis';
import {isTimeLabel,timeTicks} from '../../lib/compare-task-time';
import {labFamilyColor} from '../../lib/family-color';
import {providerIcon} from '../../lib/provider-icons';
import {EXPLORER_SOURCE_LABELS,type CompareSeries,type SeriesPoint} from '../../lib/compare-series';
import {inRun,pct,round3,scopeClass,widthRuns} from '../../lib/chart-responsive';
type Props={series:CompareSeries;points:SeriesPoint[];scale:'linear'|'log';activeId:string|null;onPreview:(id:string|null)=>void;onPin:(id:string,extend?:boolean)=>void;svgRef:RefObject<SVGSVGElement|null>};

/** The bar axis starts after the label column and leaves room for the numbers on the right. Keep in step with compare-explorer.css. */
const labelColumn=(width:number)=>Math.min(280,Math.max(125,width*.38));
const axisWidth=(width:number,room:number)=>width-room-labelColumn(width);

/**
 * One row per model, label on the left and its bars to the right. Rows are HTML so long names wrap to the
 * column they have; bars are placed in percentages of the axis. Nothing here depends on the frame's width:
 * the column, the marks and which tick labels fit are all decided in CSS.
 */
export default function HorizontalBars({series,points,scale,activeId,onPreview,onPin,svgRef}:Props){
 const scope=scopeClass(useId());
 const drawn=horizontalBarLayout(points,scale),timed=isTimeLabel(series.yLabel);
 const layout=timed?{...drawn,ticks:timeAxis(drawn,scale)}:drawn;
 const identity=(point:SeriesPoint)=>[point.label,point.provider,EXPLORER_SOURCE_LABELS[point.source]].filter(Boolean).join(' · ');
 const prices=points.some(p=>p.series==='input'||p.series==='output');
 // One standard error either side of the score. On Log the lower end must stay positive to be drawable.
 const whisker=(point:SeriesPoint)=>{
  if(point.stderr===undefined||!(point.stderr>0))return null;
  const low=point.y-point.stderr,high=point.y+point.stderr;
  if(scale==='log'&&low<=0)return null;
  return {low:Math.max(0,layout.position(low)),high:layout.position(high)};
 };
 const errors=points.some(point=>point.stderr!==undefined);
 const reachOf=(point:typeof layout.points[number])=>Math.max(layout.baseline,point.end,whisker(point)?.high??0);
 const numberOf=(point:SeriesPoint)=>exactValue(point.y,series.yLabel)+(point.stderr!==undefined?' ± '+formatChartNumber(point.stderr):'');
 const room=numberRoom(layout.points.map(point=>({reach:reachOf(point),text:numberOf(point)})));
 const inspect=(point:SeriesPoint)=>point.label+(prices?' · '+(point.series==='input'?'Input tokens':'Output tokens'):'')+': '+(timed?exactValue(point.y,series.yLabel)+' per task':formatChartNumber(point.y)+' '+point.unit)+(point.stderr!==undefined?', standard error '+formatChartNumber(point.stderr):'');
 // Tick labels keep 55px apart; on a narrower axis only every second, third or fourth one stays.
 const tickStep=layout.ticks.length>1?Math.abs(layout.ticks[1].position-layout.ticks[0].position):0;
 const kept=(width:number)=>{
  // Times are not evenly spaced on Log, so those labels are fitted one by one.
  if(timed)return fittingTicks(layout.ticks.map(tick=>({at:tick.position,label:axisTick(tick.value,series.yLabel),tier:tickTier(tick.value,scale==='log',series.yLabel)})),axisWidth(width,room));
  const fits=Math.max(1,Math.ceil(55/Math.max(tickStep*axisWidth(width,room),1)));
  // Every third mark would leave 100 without its label.
  const every=layout.toHundred&&fits===3?4:fits;
  return layout.ticks.map((_tick,index)=>index).filter(index=>index%every===0);
 };
 const tickRules=tickStep?widthRuns(240,2000,kept).map(run=>{
  const hidden=layout.ticks.map((_tick,index)=>index).filter(index=>!run.value.includes(index));
  return inRun('bars',run,hidden.map(index=>`.${scope} [data-tick="${index}"]`).join(',')+(hidden.length?'{display:none}':''));
 }).join(''):'';
 const move=(event:React.KeyboardEvent<SVGGElement>,id:string)=>{
  if(event.key==='Enter'||event.key===' '){event.preventDefault();onPin(id,event.shiftKey);}
  if(event.key==='ArrowDown'||event.key==='ArrowUp'){
   event.preventDefault();
   const nodes=[...(event.currentTarget.closest('[data-chart-canvas]')?.querySelectorAll<SVGGElement>('.chart-point')??[])];
   nodes[Math.max(0,Math.min(nodes.length-1,nodes.indexOf(event.currentTarget)+(event.key==='ArrowDown'?1:-1)))]?.focus();
  }
 };
 return <div className={'hbars '+scope} data-chart-canvas style={{'--room':room+'px'} as CSSProperties}>
  {tickRules?<style dangerouslySetInnerHTML={{__html:tickRules}}/>:null}
  <svg ref={svgRef} className="hbars-frame-layer" role="group" aria-label={series.yLabel+' by model'}>
   <title>{series.yLabel+' by model'}</title>
   <text className="plot-label hbars-title" y="16">{axisWords(series.yLabel).title}</text>
   {prices?<text className="plot-legend" x="8" y="33">Input tokens (light) · Output tokens (solid)</text>:null}
   {errors?<text className="plot-legend" x="8" y="33">± one standard error</text>:null}
  </svg>
  <div className="hbars-axis">
   <svg aria-hidden="true">
    {layout.ticks.map((tick,index)=><g key={tick.label} data-tick={index}><line className="plot-grid" x1={pct(tick.position)} x2={pct(tick.position)} y1="0" y2="100%"/>
     <text className="plot-tick" x={pct(tick.position)} y="100%" dy="20" textAnchor="middle">{axisTick(tick.value,series.yLabel)}</text></g>)}
    <line className="plot-axis" x1={pct(layout.baseline)} x2={pct(layout.baseline)} y1="0" y2="100%"/>
   </svg>
  </div>
  <div className="hbars-rows">
   {layout.rows.map(row=>{const member=row.members[0],mark=providerIcon(member.provider,member.family),color=labFamilyColor(member.family,member.provider);
    return <div key={row.x} className="hbars-row" data-family={member.family} style={{'--bars':row.members.length} as CSSProperties}>
     {mark?<img className={'hbars-mark lab-mark'+(mark.mono?' is-mono':'')} src={mark.src} alt="" width="14" height="14"/>:
      <svg className="hbars-mark hbars-dot" viewBox="0 0 7 7" width="7" height="7" aria-hidden="true"><circle cx="3.5" cy="3.5" r="3.5" fill={color}/></svg>}
     <span className="bar-identity" aria-label={identity(member)} title={identity(member)}>{wordsKeptWhole(row.label)}</span>
     <div className="hbars-plot">
      <svg>
       {row.members.map((member,index)=>{const point=layout.points.find(item=>item.id===member.id)!,span=whisker(point);
        return <g key={point.id} role="button" tabIndex={0} aria-label={inspect(point)} className={'chart-point'+(activeId===point.id?' is-active':'')}
         onPointerEnter={()=>onPreview(point.id)} onPointerLeave={()=>onPreview(null)} onFocus={()=>onPreview(point.id)} onBlur={()=>onPreview(null)} onClick={event=>onPin(point.id,event.shiftKey)}
         onKeyDown={event=>move(event,point.id)}>
         <title>{inspect(point)}</title>
         <rect className="hbars-hit" x="-4" y={pct(index/row.members.length)} height={pct(1/row.members.length)} fill="transparent"/>
         <svg y="50%" overflow="visible" pointerEvents="none">
          <rect className="point-mark" x={pct(Math.min(layout.baseline,point.end))} y={point.offset-6} width={pct(Math.abs(point.end-layout.baseline))} height="12" rx="2"
           fill={labFamilyColor(point.family,point.provider)} opacity={point.series==='input'?.5:1}/>
          {span?<g className="bar-whisker" aria-hidden="true" style={{'--low':round3(span.low),'--high':round3(span.high)} as CSSProperties}>
           <rect className="bar-whisker-span" y={point.offset-.625} height="1.25"/>
           <rect className="bar-whisker-cap is-low" y={point.offset-4} width="1.25" height="8"/><rect className="bar-whisker-cap is-high" y={point.offset-4} width="1.25" height="8"/></g>:null}
          <text className="bar-value" y={point.offset+4} style={{'--reach':round3(reachOf(point))} as CSSProperties}>{numberOf(point)}</text>
         </svg>
        </g>;})}
      </svg>
     </div>
    </div>;})}
  </div>
 </div>;
}

/** Ticks at times a reader knows, placed on the axis the bars already have. */
function timeAxis({position,ticks}:ReturnType<typeof horizontalBarLayout>,scale:'linear'|'log'){
 const log=scale==='log',from=position(1),perUnit=(log?position(10):position(2))-from;
 const valueAt=(share:number)=>log?10**((share-from)/perUnit):1+(share-from)/perUnit;
 return timeTicks([valueAt(0),valueAt(1)],log)?.map(value=>({value,label:String(value),position:position(value)}))??ticks;
}

// Names wrap only between words, as the SVG labels did: "Non-reasoning" never splits at its hyphen.
function wordsKeptWhole(label:string){
 return label.split(' ').map((word,index)=><Fragment key={index}>{index?' ':''}<span className="bar-word">{word}</span></Fragment>);
}
