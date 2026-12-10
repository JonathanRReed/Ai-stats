import {expect,test} from 'bun:test';
import {horizontalBarLayout} from './horizontal-bar-layout';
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
