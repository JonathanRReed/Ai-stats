import {pointAfterKey} from './point-keys';
import {expect,test} from 'bun:test';
import {exactValue,axisTick,axisValue,axisWords,fittingTicks,tickTier} from './chart-axis';
import {frontierBoundary} from './frontier-boundary';
import {nearestMark} from './nearest-mark';
import {plotGeometry} from './compare-geometry';

test('cost axes carry a dollar sign and never round a small cost to zero',()=>{
 expect(axisTick(.005,'USD / AA Index task')).toBe('$0.005');
 expect(axisTick(20,'USD / AA Index task')).toBe('$20');
 expect(axisTick(5000,'USD to run the complete AA evaluation')).toBe('$5k');
 expect(axisTick(200,'Output tokens / second')).toBe('200');
 expect(axisValue(11.56,'USD / AA Index task')).toBe('$11.56');
 expect(axisValue(.0048,'USD / AA Index task')).toBe('$0.0048');
 expect(axisWords('Something else').title).toBe('Something else');
});
test('a wide log axis names every 1, 2 and 5, and a narrow one only the powers of ten',()=>{
 const plot=plotGeometry([{id:'a',x:.0048,y:9},{id:'b',x:33,y:62},{id:'c',x:11.6,y:65}],'scatter','log',1000,1066,0,0,0,null,true);
 const ticks=plot.xTicks.map(tick=>({at:tick.position/1000,label:axisTick(tick.value,'USD / AA Index task'),tier:tickTier(tick.value,true)}));
 expect(ticks.map(tick=>tick.label)).toEqual(['$0.002','$0.005','$0.01','$0.02','$0.05','$0.1','$0.2','$0.5','$1','$2','$5','$10','$20','$50']);
 expect(fittingTicks(ticks,1000)).toHaveLength(ticks.length);
 expect(fittingTicks(ticks,280).map(index=>ticks[index].label)).toEqual(['$0.01','$0.1','$1','$10']);
 expect(plot.yRange).toEqual([0,70]);
});
test('labels that still collide thin out evenly',()=>{
 const ticks=Array.from({length:9},(_,index)=>({at:index/8,label:'1,000',tier:0 as const}));
 const kept=fittingTicks(ticks,200);
 expect(kept).toEqual([0,2,4,6,8]);
});
const box={xPixel:(x:number)=>x,yPixel:(y:number)=>100-y,left:0,right:100,floor:100};
test('the boundary steps from model to model and runs on at the best score for any larger budget',()=>{
 expect(frontierBoundary([{x:10,y:20},{x:40,y:60}],{...box,higherXIsBetter:false})).toEqual([[10,100],[10,80],[40,80],[40,40],[100,40]]);
});
test('for speed the boundary opens at the best score and steps down to the fastest model',()=>{
 expect(frontierBoundary([{x:30,y:60},{x:80,y:20}],{...box,higherXIsBetter:true})).toEqual([[0,40],[30,40],[30,80],[80,80],[80,100]]);
});
test('a zero-cost record a log axis cannot place still sets the opening level',()=>{
 expect(frontierBoundary([{x:0,y:30},{x:50,y:60}],{...box,higherXIsBetter:false,drawable:x=>x>0})).toEqual([[0,70],[50,70],[50,40],[100,40]]);
 expect(frontierBoundary([{x:0,y:30}],{...box,higherXIsBetter:false,drawable:x=>x>0})).toEqual([]);
});
test('the pointer answers with the closest point, then with a line it touches, then with nothing',()=>{
 const a={id:'a',x:0,y:0},b={id:'b',x:100,y:0},near={id:'near',x:14,y:0};
 expect(nearestMark(9,0,[a,b,near],[])).toBe('near');
 expect(nearestMark(40,4,[a,b],[{points:[a,b]}])).toBe('a');
 expect(nearestMark(60,4,[a,b],[{points:[a,b]}])).toBe('b');
 expect(nearestMark(50,30,[a,b],[{points:[a,b]}])).toBeNull();
});

test('arrow keys walk one model by effort and step between models by score',()=>{
 const at=(id:string,family:string,reasoning:string,x:number,y:number)=>({id,family,provider:'Lab',source:'aa' as const,reasoning,cohortKey:null,x,y});
 const points=[at('a-high','A','high',3,60),at('a-low','A','low',1,40),at('a-max','A','max',9,60),at('b-low','B','low',1,30),at('c-low','C','low',2,50)];
 const move=(key:string,from:string)=>pointAfterKey(key,points.find(point=>point.id===from)!,points)?.id??null;
 expect(move('ArrowRight','a-low')).toBe('a-high');
 expect(move('ArrowRight','a-max')).toBeNull();
 expect(move('ArrowLeft','a-low')).toBeNull();
 // A tie on score goes to the cheaper level.
 expect(move('ArrowUp','c-low')).toBe('a-high');
 expect(move('ArrowDown','a-low')).toBe('c-low');
 expect(move('End','a-low')).toBe('b-low');
 expect(move('Home','b-low')).toBe('a-high');
 expect(move('Home','a-low')).toBeNull();
 expect(move('x','a-low')).toBeNull();
});

test('bars and tables print a small cost without rounding it away',()=>{
 expect(exactValue(11.557,'USD / AA Index task')).toBe('$11.56');
 expect(exactValue(.0048,'USD / AA Index task')).toBe('$0.0048');
 expect(exactValue(.5,'USD / 1M tokens')).toBe('$0.50');
 expect(exactValue(128,'Output tokens / second')).toBe('128');
});
