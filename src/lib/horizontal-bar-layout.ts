import {plotGeometry} from './compare-geometry';
type BarPoint={id:string;x:number;y:number;label:string;unit?:string};
/**
 * Bars by row, with every horizontal position as a 0..1 fraction of the bar axis so the chart holds at any
 * width. The axis runs from the label column to numberRoom short of the frame's right edge (HorizontalBars and
 * compare-explorer.css); a row grows with its label and its bars. The axis of a percent score ends at 100, and an
 * error bar that reaches past it is drawn at its real length, in that room.
 */
export function horizontalBarLayout<T extends BarPoint>(points:T[],scale:'linear'|'log'){
 const visible=points.filter(p=>Number.isFinite(p.y)&&(scale!=='log'||p.y>0));
 const percent=visible.length>0&&visible.every(p=>p.unit==='percent');
 const domain=plotGeometry(visible.map(p=>({...p,x:p.y,y:0})),'scatter',scale,1000,300,20,0,0,null,false,false,percent?100:Infinity);
 const fraction=(pixel:number)=>pixel/1000;
 // The marks the benchmark pages have, so 100 keeps its label on a phone.
 const toHundred=scale==='linear'&&percent&&domain.xTicks[0]?.value===0&&domain.xTicks.at(-1)?.value===100;
 const ticks=toHundred
  ?[0,25,50,75,100].map(value=>({value,label:String(value),position:domain.xPixel(value)})):domain.xTicks;
 const byId=new Map(domain.points.map(p=>[p.id,p]));
 const zero=domain.points.find(p=>p.x===0)?.cx??domain.xTicks.find(t=>t.value===0)?.position;
 const baseline=scale==='log'||zero===undefined?0:fraction(zero);
 const groups=[...new Map(visible.map(p=>[p.x,p])).values()];
 const rows=groups.map(group=>{
  const members=visible.filter(p=>p.x===group.x);
  return {x:group.x,label:group.label,members};
 });
 return {baseline,rows,toHundred,ticks:ticks.map(t=>({...t,position:fraction(t.position)})),
  /** Position of any value on the bar axis, for marks drawn around a bar such as error whiskers. */
  position:(value:number)=>fraction(domain.xPixel(value)),
  points:rows.flatMap(row=>row.members.map((point,index)=>({...point,end:fraction(byId.get(point.id)!.cx),
   /** Px from the middle of the row. */
   offset:(index-(row.members.length-1)/2)*19})))};
}
/** What the axis and its room share on the narrowest phone and on a wide screen, in px. */
const SHARED=[288-125,900];
/**
 * Px to leave beside the axis for the number after each bar, so none runs off the frame: 48, or what the longest one
 * needs. `reach` is where the bar or its error bar ends, as a fraction of the axis.
 */
export const numberRoom=(numbers:Array<{reach:number;text:string}>):number=>
 Math.ceil(Math.max(48,...numbers.filter(({reach})=>reach>0).flatMap(({reach,text})=>SHARED.map(px=>px-(px-5-text.length*6.6)/reach))));
