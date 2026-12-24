import {formatChartNumber} from './compare-geometry';
import {formatUsd} from './measure-format';

/** How a measure reads on an axis and in a reading. The series keeps its full label for files and screen readers. */
export type AxisWords={title:string;short:string;dollars:boolean};
export function axisWords(label:string):AxisWords{
 const dollars=/^USD\b/.test(label);
 if(label==='USD / AA Index task')return {title:'Cost per task',short:'Per task',dollars};
 if(label.startsWith('USD / 1M tokens ('))return {title:'Price per 1M tokens, 3 input to 1 output',short:'Per 1M',dollars};
 if(label==='USD / 1M tokens')return {title:'Price per 1M tokens',short:'Per 1M',dollars};
 if(label.startsWith('USD / month'))return {title:'Cost of your workload a month',short:'A month',dollars};
 if(label==='USD / complete AA evaluation')return {title:'Cost to run the whole Index',short:'Full run',dollars};
 if(label==='Output tokens / second')return {title:'Output tokens per second',short:'Tokens/s',dollars};
 if(label==='AA benchmark value')return {title:'Score',short:'Score',dollars};
 if(label==='AA Intelligence Index')return {title:'Intelligence Index',short:'Index',dollars};
 return {title:dollars?label.replace(/^USD \/ /,'Cost per ').replace(/^USD\s*/,'Cost '):label,short:dollars?'Cost':label.length>12?'Value':label,dollars};
}
/** A measured value as a reader would write it: $11.56, or a plain number. */
export const axisValue=(value:number,label:string):string=>axisWords(label).dollars?formatUsd(value):formatChartNumber(value);
/** The value with nothing rounded away beyond a hundredth of a cent, for tables and bars. */
export const exactValue=(value:number,label:string):string=>{
 if(!axisWords(label).dollars)return formatChartNumber(value);
 return new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',minimumFractionDigits:2,maximumFractionDigits:value>=1?2:4}).format(value);
};
/** A round axis value. $1,000 and up shorten, so a tick stays narrow. */
export const axisTick=(value:number,label:string):string=>{
 const dollars=axisWords(label).dollars;
 const text=dollars&&value>=1000&&value<1e6?formatChartNumber(value/1000)+'k':formatChartNumber(value);
 return (dollars?'$':'')+text;
};

/** 0 for a power of ten (and every tick of a linear axis), 1 for the 2s and 5s between them. */
export const tickTier=(value:number,log:boolean):0|1=>{
 if(!log||!(value>0))return 0;
 const power=Math.log10(value);
 return Math.abs(power-Math.round(power))<1e-9?0:1;
};
export type FitTick={/** 0..1 along the axis. */at:number;label:string;tier:0|1};
const CHARACTER=6.7;
/**
 * Which tick labels to print on an axis this many pixels long. The powers of ten come first; the 2s and 5s
 * join only when every one of them has room, so the labels never form an uneven pattern.
 */
export function fittingTicks(ticks:readonly FitTick[],length:number,gap=12):number[]{
 const fits=(indexes:readonly number[])=>indexes.every((index,position)=>{
  if(!position)return true;
  const previous=ticks[indexes[position-1]],own=ticks[index];
  return Math.abs(own.at-previous.at)*length>=(own.label.length+previous.label.length)*CHARACTER/2+gap;
 });
 const all=ticks.map((_,index)=>index);
 if(fits(all))return all;
 const major=all.filter(index=>ticks[index].tier===0),base=major.length>1?major:all;
 for(let step=1;step<base.length;step++){const kept=base.filter((_,index)=>index%step===0);if(fits(kept))return kept;}
 return base.slice(0,1);
}
