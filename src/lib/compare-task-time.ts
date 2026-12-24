import {taskTime} from './task-format';
import type {CompareDelivery} from './compare-delivery';
import type {CompareChart} from './compare-state';

export const TASK_TIME='task-time' satisfies CompareChart;
/** The axis label of the time chart. Files keep the seconds; the page writes them as a time. */
export const TASK_TIME_LABEL='Seconds / AA Index task';
/** Artificial Analysis' own words for how it gets the time, from the chart on its Models page. It goes wherever ours goes. */
export const TASK_TIME_METHOD='output tokens divided by end-to-end output speed';
export const TASK_TIME_METHOD_URL='https://artificialanalysis.ai/models';
/** What that speed covers, from the definitions on the same page. */
export const TASK_TIME_DETAIL='A weighted average across the Intelligence Index tasks. End-to-end output speed counts reasoning tokens and covers the whole request, from sending it to the last token, so the wait for the first token is part of the time.';
export const isTimeLabel=(label:string)=>label===TASK_TIME_LABEL;
/** A recorded time of zero sits beside real token use, so it is unreported and never "instant". */
export const recordedSeconds=(value:unknown):number|null=>typeof value==='number'&&Number.isFinite(value)&&value>0?value:null;

/* Ticks ------------------------------------------------------------- */
const MINUTE=60,HOUR=3600,DAY=86400;
/** Where a log axis of time is marked, and the ones it keeps when room is short. */
const MARKS=[.01,.1,1,2,5,10,30,MINUTE,5*MINUTE,10*MINUTE,30*MINUTE,HOUR,2*HOUR,5*HOUR,10*HOUR,DAY,2*DAY,5*DAY,10*DAY,100*DAY];
const MAJOR=new Set([.01,.1,1,10,MINUTE,10*MINUTE,HOUR,10*HOUR,DAY,10*DAY,100*DAY]);
export const isMajorTime=(seconds:number)=>MAJOR.has(seconds);
const STEPS=[1,2,5,10,15,30,MINUTE,2*MINUTE,5*MINUTE,10*MINUTE,15*MINUTE,30*MINUTE,HOUR,2*HOUR,3*HOUR,6*HOUR,12*HOUR,DAY];
/** The step between ticks of a plain axis of time: 30 s, 5 min, 1 h. Null outside a second to a few days, where round numbers do. */
export function timeStep(span:number):number|null{
 const rough=span/5;
 return rough>=.5&&rough<=DAY?STEPS.find(step=>step>=rough*.8)??null:null;
}
/** The marks a log axis runs between, so it starts and ends on a time a reader knows. */
export function timeDomain(min:number,max:number):[number,number]|null{
 const low=MARKS.filter(mark=>mark<=min).at(-1),high=MARKS.find(mark=>mark>=max&&mark!==low);
 return low!==undefined&&high!==undefined?[low,high]:null;
}
/** Tick values between two times, or null when a window is too narrow or too wide for them. */
export function timeTicks([low,high]:[number,number],log:boolean):number[]|null{
 const slack=(high-low)*1e-9;
 if(log){const marks=MARKS.filter(mark=>mark>=low*(1-1e-9)&&mark<=high*(1+1e-9));if(marks.length>2)return marks;}
 const step=timeStep(high-low);if(step===null)return null;
 const ticks:number[]=[];
 for(let at=Math.ceil((low-slack)/step);at*step<=high+slack&&ticks.length<=20;at++)ticks.push(at*step);
 return ticks.filter(tick=>!log||tick>0);
}
/** "30 s", "5 min", "1.5 h": the largest unit that says the tick exactly. */
export function timeTick(seconds:number):string{
 if(seconds===0)return '0';
 const [size,unit]=seconds>=HOUR&&seconds%(HOUR/2)===0?[HOUR,'h']:seconds>=MINUTE&&seconds%(MINUTE/2)===0?[MINUTE,'min']:[1,'s'];
 return `${Number((seconds/size).toPrecision(4))} ${unit}`;
}
/** The gap between two times, which can be shorter than any task. */
export const timeGap=(seconds:number):string=>seconds>0&&seconds<9.95?`${Number(seconds.toPrecision(2))} s`:taskTime(seconds)!;

/* What a release carries for this chart ------------------------------- */
/** Models by their row in the release's catalog. `total` counts the whole Pareto line, which `suggested` may cut at 100. */
export type TimeSelection={suggested:number[];leading:number[];total:number};
/**
 * Everything the time chart needs beyond the measurements. It is one part of its own, outside the lists that a page
 * checks strictly, so both sides of a deploy keep working: a page that was already open skips a part it has never heard
 * of, and a release published before the chart existed has no part and so no tab.
 */
export type TaskTimePart={
 /** When Artificial Analysis' public pages were read. */
 readAt:string|null;
 /** Catalog row and seconds per task of each current record that has a time. */
 seconds:Array<[row:number,seconds:number]>;
 /** The Models list's order: index version and encoded rows, as in the catalog's own browse ranks. */
 rank:[string,string]|null;
 withMax:TimeSelection;withoutMax:TimeSelection;
};
/** The delivery with the time chart in the same places as every other chart, or unchanged when the release has none. */
export function withTaskTime(delivery:CompareDelivery):CompareDelivery{
 const {taskTime:part,catalog}=delivery;
 if(!part?.seconds.length||delivery.charts.some(chart=>chart.id===TASK_TIME))return delivery;
 const chosen=(from:TimeSelection,held:Pick<CompareDelivery,'suggestedModelIds'|'leadingModelIds'|'suggestionFrontierCounts'>)=>({
  suggestedModelIds:{...held.suggestedModelIds,[TASK_TIME]:from.suggested.map(row=>catalog.rows[row][0])},
  leadingModelIds:{...held.leadingModelIds,[TASK_TIME]:from.leading.map(row=>catalog.rows[row][0])},
  suggestionFrontierCounts:{...held.suggestionFrontierCounts,[TASK_TIME]:{total:from.total,truncated:from.total>from.suggested.length}},
 });
 return {...delivery,...chosen(part.withMax,delivery),
  charts:[...delivery.charts,{id:TASK_TIME,label:'Time per task'}],
  ...(delivery.withoutMax?{withoutMax:{...delivery.withoutMax,...chosen(part.withoutMax,delivery.withoutMax)}}:{}),
  catalog:catalog.browseRanks&&part.rank?{...catalog,browseRanks:{...catalog.browseRanks,ranks:{...catalog.browseRanks.ranks,[TASK_TIME]:part.rank}}}:catalog};
}
/** Checks a release's part against the catalog it points into. The rank is checked with the other ranks. */
export function checkTaskTime(value:unknown,rows:readonly unknown[][]):asserts value is TaskTimePart{
 const part=value as TaskTimePart|null;
 const current=(row:unknown)=>Number.isInteger(row)&&rows[row as number]?.[3]===0&&rows[row as number][4]===true;
 const list=(items:unknown,limit:number)=>Array.isArray(items)&&items.length<=limit&&new Set(items).size===items.length&&items.every(current);
 const selection=(chosen:unknown)=>{const {suggested,leading,total}=(chosen??{}) as TimeSelection;
  return list(suggested,100)&&list(leading,20)&&Number.isInteger(total)&&suggested.length===Math.min(total,100);};
 if(!part||typeof part!=='object'||!(part.readAt===null||typeof part.readAt==='string'&&Number.isFinite(Date.parse(part.readAt)))||
  !Array.isArray(part.seconds)||!part.seconds.every(entry=>Array.isArray(entry)&&entry.length===2&&current(entry[0])&&recordedSeconds(entry[1])!==null)||
  new Set(part.seconds.map(([row])=>row)).size!==part.seconds.length||!(part.rank===null||Array.isArray(part.rank))||
  !selection(part.withMax)||!selection(part.withoutMax))throw new Error('Invalid time per task');
}
