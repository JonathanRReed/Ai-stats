import {expect,test} from 'bun:test';
import {horizontalBarLayout} from './horizontal-bar-layout';
test('zero bars keep truthful zero width and a readable value, while Log excludes them',()=>{
 const rows=[{id:'zero',x:0,y:0,label:'Free route'},{id:'paid',x:1,y:2,label:'Paid route'}];
 const linear=horizontalBarLayout(rows,360,'linear');
 expect(linear.points[0].end).toBe(linear.baseline);
 expect(horizontalBarLayout(rows,360,'log').points.map(p=>p.id)).toEqual(['paid']);
});
