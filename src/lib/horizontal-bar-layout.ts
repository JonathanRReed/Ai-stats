import {plotGeometry} from './compare-geometry';
type BarPoint={id:string;x:number;y:number;label:string};
/**
 * Bars by row, with every horizontal position as a 0..1 fraction of the bar axis so the chart holds at any
 * width. The axis runs from the label column to 48px short of the frame's right edge (HorizontalBars and
 * compare-explorer.css); a row is at least 44px tall and grows with its label and its bars.
 */
export function horizontalBarLayout<T extends BarPoint>(points:T[],scale:'linear'|'log'){
 const visible=points.filter(p=>Number.isFinite(p.y)&&(scale!=='log'||p.y>0));
 const domain=plotGeometry(visible.map(p=>({...p,x:p.y,y:0})),'scatter',scale,1000,300,20,0,0);
 const fraction=(pixel:number)=>pixel/1000;
 const byId=new Map(domain.points.map(p=>[p.id,p]));
 const zero=domain.points.find(p=>p.x===0)?.cx??domain.xTicks.find(t=>t.value===0)?.position;
 const baseline=scale==='log'||zero===undefined?0:fraction(zero);
 const groups=[...new Map(visible.map(p=>[p.x,p])).values()];
 const rows=groups.map(group=>{
  const members=visible.filter(p=>p.x===group.x);
  return {x:group.x,label:group.label,members,minHeight:Math.max(44,members.length*19+14)};
 });
 return {baseline,rows,ticks:domain.xTicks.map(t=>({...t,position:fraction(t.position)})),
  /** Position of any value on the bar axis, for marks drawn around a bar such as error whiskers. */
  position:(value:number)=>fraction(domain.xPixel(value)),
  points:rows.flatMap(row=>row.members.map((point,index)=>({...point,end:fraction(byId.get(point.id)!.cx),
   /** Px from the middle of the row. */
   offset:(index-(row.members.length-1)/2)*19})))};
}
