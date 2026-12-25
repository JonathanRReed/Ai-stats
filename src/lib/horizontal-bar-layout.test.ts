import {expect,test} from 'bun:test';
import {horizontalBarLayout,numberRoom} from './horizontal-bar-layout';
test('zero bars keep truthful zero width and a readable value, while Log excludes them',()=>{
 const rows=[{id:'zero',x:0,y:0,label:'Free route'},{id:'paid',x:1,y:2,label:'Paid route'}];
 const linear=horizontalBarLayout(rows,'linear');
 expect(linear.points[0].end).toBe(linear.baseline);
 expect(horizontalBarLayout(rows,'log').points.map(p=>p.id)).toEqual(['paid']);
});
test('bar positions are fractions of the axis, so the layout holds at any width',()=>{
 const layout=horizontalBarLayout([{id:'a',x:0,y:5,label:'A'},{id:'b',x:1,y:10,label:'B'}],'linear');
 for(const point of layout.points){expect(point.end).toBeGreaterThanOrEqual(0);expect(point.end).toBeLessThanOrEqual(1);}
 expect(layout.ticks[0].position).toBe(0);
});
test('the axis of a percent score ends at 100, and an error bar past it keeps its real length',()=>{
 const layout=horizontalBarLayout([{id:'a',x:0,y:96.84,label:'A',unit:'percent'},{id:'b',x:1,y:99.5,label:'B',unit:'percent'}],'linear');
 expect(layout.ticks.map(({value,position})=>[value,position])).toEqual([[0,0],[25,.25],[50,.5],[75,.75],[100,1]]);
 expect(layout.points[1].end).toBeCloseTo(.995);
 expect(layout.position(100.7)).toBeCloseTo(1.007);
 const last=(y:number,unit:string)=>horizontalBarLayout([{id:'a',x:0,y,label:'A',unit}],'linear').ticks.at(-1)!.value;
 expect([last(96.84,'Index points'),last(130,'percent'),last(100,'percent'),last(41,'percent')]).toEqual([120,150,100,50]);
});
test('the number after a bar always fits beside the axis, on every width',()=>{
 for(const [reach,text] of [[.98,'96.84 ± 1.23'],[1.007,'99.5 ± 1.2'],[.9,'45.12 ± 3.05'],[.5,'50 ± 2'],[1,'$18.22']] as Array<[number,string]>){
  const room=numberRoom([{reach,text},{reach:0,text:'0'}]);
  for(let plot=288-125;plot<900;plot+=50)expect(reach*(plot-room)+5+text.length*6.6).toBeLessThanOrEqual(plot);
 }
 expect(numberRoom([{reach:.8,text:'$3.48'}])).toBe(48);
});
