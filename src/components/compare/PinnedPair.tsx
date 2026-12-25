import {formatChartNumber} from '../../lib/compare-geometry';
import {axisValue,axisWords} from '../../lib/compare-axis';
import {isTimeLabel,timeGap} from '../../lib/compare-task-time';
import type {CompareSeries,SeriesPoint} from '../../lib/compare-series';
import {reasoningLabel} from '../../lib/compare-family-lines';
import {formatDay} from '../../lib/format-utils';

type Props={series:CompareSeries;first:SeriesPoint;second:SeriesPoint;onClose:()=>void;onSwap:()=>void};
/** "12% of" reads wrong for a difference, so state the gap in the axis's own unit and as a share of the first record. */
const difference=(from:number,to:number,timed=false)=>{
  const gap=to-from;
  if(gap===0)return 'the same';
  const share=from!==0?` (${formatChartNumber(Math.abs(gap/from)*100)}%)`:'';
  return timed?timeGap(Math.abs(gap))+(gap>0?' longer':' shorter')+share:formatChartNumber(Math.abs(gap))+(gap>0?' higher':' lower')+share;
};

/** Two pinned records side by side, with the gap on each axis. It states differences and leaves the judgement to the reader. */
export default function PinnedPair({series,first,second,onClose,onSwap}:Props){
  const scatter=series.kind==='scatter';
  const timed=isTimeLabel(series.xLabel),across=(value:number)=>timed?axisValue(value,series.xLabel):formatChartNumber(value);
  const comparable=first.cohortKey!==null&&first.cohortKey===second.cohortKey;
  return <section className="observation-details pinned-pair" aria-label="Two pinned records compared">
    <div className="observation-heading"><strong>Side by side</strong><div>
      <button type="button" onClick={onSwap}>Swap</button>
      <button type="button" onClick={onClose} aria-label="Close comparison">×</button></div></div>
    <table>
      <thead><tr><td/><th scope="col">{first.label}</th><th scope="col">{second.label}</th><th scope="col">Second against first</th></tr></thead>
      <tbody>
        <tr><th scope="row">{series.yLabel}</th><td>{formatChartNumber(first.y)}</td><td>{formatChartNumber(second.y)}</td><td>{difference(first.y,second.y)}</td></tr>
        {scatter?<tr><th scope="row">{timed?axisWords(series.xLabel).title:series.xLabel}</th><td>{across(first.x)}</td><td>{across(second.x)}</td><td>{difference(first.x,second.x,timed)}</td></tr>:null}
        <tr><th scope="row">Reasoning</th><td>{reasoningLabel(first.reasoning)}</td><td>{reasoningLabel(second.reasoning)}</td><td/></tr>
        <tr><th scope="row">Released</th><td>{first.releasedAt??'Not recorded'}</td><td>{second.releasedAt??'Not recorded'}</td><td/></tr>
        <tr><th scope="row">Observed</th><td>{first.receipt.observedAt?formatDay(first.receipt.observedAt):'Not recorded'}</td><td>{second.receipt.observedAt?formatDay(second.receipt.observedAt):'Not recorded'}</td><td/></tr>
        <tr><th scope="row">Source</th><td>{first.receipt.source}</td><td>{second.receipt.source}</td><td/></tr>
      </tbody>
    </table>
    {!comparable?<p className="pinned-pair-note">Different index version or settings, so these scores do not compare directly.</p>:null}
  </section>;
}
