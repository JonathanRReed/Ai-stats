import {formatDay as day} from '../../lib/format-utils';
import type {CSSProperties,Ref} from 'react';
import {axisValue,axisWords} from '../../lib/compare-axis';
import {formatChartNumber} from '../../lib/compare-geometry';
import type {SeriesPoint} from '../../lib/compare-series';
import {reasoningLabel} from '../../lib/compare-family-lines';
import {labFamilyColor} from '../../lib/family-color';

type Reading={rows:SeriesPoint[];active:SeriesPoint;xLabel:string;yLabel:string};
type Props=Reading&{/** Where the point sits, as 0..1 of the plot. */left:number;top:number;/** On a phone: over the point, not under it. */above:boolean;/** Chosen, so a phone shows it in the dock instead. */docked:boolean};
/** The card's height for a number of rows. Keep in step with .point-reading in compare-explorer.css. */
export const readingHeight=(rows:number)=>62+rows*20;
const level=(point:SeriesPoint)=>point.reasoning==='none'?'Off':point.reasoning==='unknown'?'Not stated':reasoningLabel(point.reasoning);

const Name=({active}:{active:SeriesPoint})=><><i style={{background:labFamilyColor(active.family,active.provider)}}/><strong>{active.family}</strong>{active.releasedAt?<span>{day(active.releasedAt)}</span>:null}</>;
function Levels({rows,active,xLabel,yLabel}:Reading){
 const x=axisWords(xLabel),y=axisWords(yLabel);
 const speeds=xLabel!=='Output tokens / second'&&rows.some(row=>row.outputSpeed!==undefined);
 return <table><thead><tr><th>Reasoning</th><th>{y.short}</th><th>{x.short}</th>{speeds?<th>Tokens/s</th>:null}</tr></thead>
  <tbody>{rows.map(row=><tr key={row.id} data-on={row.id===active.id?'':undefined}><th>{level(row)}</th><td>{axisValue(row.y,yLabel)}</td><td>{axisValue(row.x,xLabel)}</td>
   {speeds?<td>{row.outputSpeed===undefined?'–':formatChartNumber(row.outputSpeed)}</td>:null}</tr>)}</tbody></table>;
}

/** Every measured level of the model under the pointer, with the one pointed at lit. The point itself carries the same words for screen readers. */
export default function PointReading({left,top,above,docked,...reading}:Props){
 return <div className="point-reading" aria-hidden="true" data-side={left>.5?'left':'right'} data-over={above?'':undefined} data-docked={docked?'':undefined}
  style={{'--x':left,'--y':top,'--h':readingHeight(reading.rows.length)+'px'} as CSSProperties}>
  <p><Name active={reading.active}/></p><Levels {...reading}/>
 </div>;
}

/** The same reading under the plot, where a phone shows the point someone tapped: a card over a plot that small hides the point and its neighbors. */
export function PointDock({onDetails,onClose,dockRef,...reading}:Reading&{onDetails:(button:HTMLElement)=>void;/** `byKey`: closed from a keyboard. */onClose:(byKey:boolean)=>void;dockRef:Ref<HTMLDivElement>}){
 return <div ref={dockRef} className="point-dock" role="group" aria-label={reading.active.label+', selected'}>
  <div className="point-dock-heading"><p><Name active={reading.active}/></p>
   <button type="button" onClick={event=>onDetails(event.currentTarget)}>Details</button>
   <button type="button" aria-label="Close" onClick={event=>onClose(event.detail===0)}>×</button></div>
  <Levels {...reading}/>
 </div>;
}
