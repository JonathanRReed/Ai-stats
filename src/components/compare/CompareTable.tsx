import {useMemo,useState} from 'react';
import {formatChartNumber} from '../../lib/compare-geometry';
import type {CompareSeries,SeriesPoint} from '../../lib/compare-series';
import {reasoningLabel,reasoningRank} from '../../lib/compare-family-lines';
import {axisWords,exactValue} from '../../lib/compare-axis';
import {labFamilyColor} from '../../lib/family-color';
import {formatDay} from '../../lib/format-utils';

type SortKey='label'|'reasoning'|'x'|'y'|'speed'|'released'|'observed';
type Props={series:CompareSeries;points:SeriesPoint[];referenceIds:ReadonlySet<string>;activeId:string|null;onPin:(id:string)=>void};
const text=(value:string|null|undefined)=>value??'';

/** The chart as a table: the same records, sortable, with nothing rounded away. */
export default function CompareTable({series,points,referenceIds,activeId,onPin}:Props){
  const scatter=series.kind==='scatter';
  const [sort,setSort]=useState<{key:SortKey;descending:boolean}>({key:'y',descending:true});
  const rows=useMemo(()=>{
    const read=(point:SeriesPoint):string|number=>sort.key==='label'?point.label:sort.key==='reasoning'?reasoningRank(point.reasoning):sort.key==='x'?point.x:sort.key==='y'?point.y:sort.key==='speed'?point.outputSpeed??'':
      sort.key==='released'?text(point.releasedAt):text(point.receipt.observedAt);
    return [...points].sort((a,b)=>{
      const left=read(a),right=read(b);
      // A record with no date or speed stays at the bottom whichever way the column is sorted.
      if(left===''&&right!=='')return 1;if(right===''&&left!=='')return -1;
      const order=typeof left==='number'&&typeof right==='number'?left-right:String(left).localeCompare(String(right),'en',{numeric:true});
      return (sort.descending?-order:order)||a.id.localeCompare(b.id);
    });
  },[points,sort]);
  const header=(key:SortKey,label:string,numeric=false)=><th scope="col" className={numeric?'num':undefined} aria-sort={sort.key===key?(sort.descending?'descending':'ascending'):'none'}>
    <button type="button" onClick={()=>setSort(previous=>({key,descending:previous.key===key?!previous.descending:numeric}))}>{label}{sort.key===key?<span aria-hidden="true">{sort.descending?' ↓':' ↑'}</span>:null}</button></th>;
  if(!points.length)return <div className="plot-empty"><h2>No comparable measurements selected</h2><p>Choose models with measurements for this view.</p></div>;
  const y=axisWords(series.yLabel),x=axisWords(series.xLabel);
  const speeds=scatter&&series.xLabel!=='Output tokens / second'&&points.some(point=>point.outputSpeed!==undefined);
  return <div className="compare-table-scroll" role="region" aria-label="Chart data" tabIndex={0}><table className="compare-table">
    <caption className="sr-only">{scatter?y.title+' and '+x.title.toLowerCase():y.title}, {rows.length} {rows.length===1?'record':'records'}</caption>
    <thead><tr>{header('label','Model')}{header('reasoning','Reasoning')}{scatter?null:<th scope="col">Series</th>}{header('y',scatter?y.short:y.title,true)}{scatter?header('x',x.short,true):null}
      {speeds?header('speed','Tokens/s',true):null}{header('released','Released',true)}{header('observed','Measured',true)}<th scope="col">Source</th></tr></thead>
    <tbody>{rows.map(point=><tr key={point.id} data-active={activeId===point.id} data-family={point.family}>
      <th scope="row"><button type="button" title={point.label} onClick={()=>onPin(point.id)}><i style={{background:labFamilyColor(point.family,point.provider)}}/>{point.family}</button>{referenceIds.has(point.id)?<small>Pareto reference</small>:null}</th>
      <td>{point.reasoning==='unknown'?'–':reasoningLabel(point.reasoning)}</td>
      {scatter?null:<td>{point.series}</td>}
      <td className="num is-score">{exactValue(point.y,series.yLabel)}</td>
      {scatter?<td className="num">{exactValue(point.x,series.xLabel)}</td>:null}
      {speeds?<td className="num">{point.outputSpeed===undefined?'–':formatChartNumber(point.outputSpeed)}</td>:null}
      <td className="num">{point.releasedAt??'–'}</td>
      <td className="num">{point.receipt.observedAt?formatDay(point.receipt.observedAt):'–'}</td>
      <td>{point.receipt.sourceUrl?<a href={point.receipt.sourceUrl} target="_blank" rel="noreferrer">{point.receipt.source}</a>:point.receipt.source}</td>
    </tr>)}</tbody>
  </table></div>;
}
