import type {CSSProperties} from 'react';
import {axisValue,axisWords} from '../../lib/chart-axis';
import {formatChartNumber} from '../../lib/compare-geometry';
import type {SeriesPoint} from '../../lib/compare-series';
import {reasoningLabel} from '../../lib/compare-family-lines';
import {labFamilyColor} from '../../lib/family-color';

type Props={rows:SeriesPoint[];active:SeriesPoint;xLabel:string;yLabel:string;/** Where the point sits, as 0..1 of the plot. */left:number;top:number;/** On a phone: over the point, not under it. */above:boolean};
/** The card's height for a number of rows. Keep in step with .point-reading in compare-explorer.css. */
export const readingHeight=(rows:number)=>62+rows*20;
const day=(value:string)=>new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',year:'numeric',timeZone:'UTC'}).format(new Date(value));
const level=(point:SeriesPoint)=>point.reasoning==='none'?'Off':point.reasoning==='unknown'?'Not stated':reasoningLabel(point.reasoning);

/** Every measured level of the model under the pointer, with the one pointed at lit. The point itself carries the same words for screen readers. */
export default function PointReading({rows,active,xLabel,yLabel,left,top,above}:Props){
 const x=axisWords(xLabel),y=axisWords(yLabel);
 const speeds=xLabel!=='Output tokens / second'&&rows.some(row=>row.outputSpeed!==undefined);
 return <div className="point-reading" aria-hidden="true" data-side={left>.5?'left':'right'} data-over={above?'':undefined}
  style={{'--x':left,'--y':top,'--h':readingHeight(rows.length)+'px'} as CSSProperties}>
  <p><i style={{background:labFamilyColor(active.family,active.provider)}}/><strong>{active.family}</strong>{active.releasedAt?<span>{day(active.releasedAt)}</span>:null}</p>
  <table><thead><tr><th>Effort</th><th>{y.short}</th><th>{x.short}</th>{speeds?<th>Tokens/s</th>:null}</tr></thead>
   <tbody>{rows.map(row=><tr key={row.id} data-on={row.id===active.id?'':undefined}><th>{level(row)}</th><td>{axisValue(row.y,yLabel)}</td><td>{axisValue(row.x,xLabel)}</td>
    {speeds?<td>{row.outputSpeed===undefined?'–':formatChartNumber(row.outputSpeed)}</td>:null}</tr>)}</tbody></table>
 </div>;
}
