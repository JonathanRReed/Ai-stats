import {expect,test} from 'bun:test';
import {PARETO_BEFORE,PARETO_ROWS} from './pareto-line.fixture';
import {paretoLine} from './pareto-line';
import {buildCompareSeries,paretoFrontiers,type ExplorerModel} from './compare-series';
import {parseCompareState} from './compare-state';
import {dominates,paretoIds,positionPopulations,toPositionRecord} from './model-position';

const same={xPixel:(x:number)=>x,yPixel:(y:number)=>y};
const models:ExplorerModel[]=PARETO_ROWS.map(([id,intelligence,aaTaskCost,priceBlended,aaTaskSeconds])=>({id,name:id,family:id,provider:'Lab',source:'aa',sourceModelId:id,
 current:true,intelligence,aaTaskCost,priceBlended,aaTaskSeconds,indexVersion:'5.1',performancePrompt:'v3'}));
const chosen=(chart:string)=>Object.values(buildCompareSeries({models,observations:[]},
 {...parseCompareState(new URLSearchParams('chart='+chart),models),modelIds:models.map(model=>model.id),frontier:true}).frontierGroups).flat();
const seconds=models.filter(model=>(model.aaTaskSeconds??0)>0).map(model=>({id:model.id,x:model.aaTaskSeconds!,y:model.intelligence!,cohortKey:'5.1:v3'}));

test('the redrawn line holds the same real models as before, on cost, token price and time',()=>{
 expect(chosen('task-cost')).toEqual(PARETO_BEFORE.cost);
 expect(chosen('cost-intelligence')).toEqual(PARETO_BEFORE.price);
 expect(Object.values(paretoFrontiers(seconds,'min')).flat()).toEqual(PARETO_BEFORE.time);
 expect(chosen('task-time')).toEqual(PARETO_BEFORE.time);
});
test('model pages hold the same models too, apart from any with a recorded cost of zero',()=>{
 const on=(measure:'task'|'blended')=>[...positionPopulations(models.map(toPositionRecord),measure).values()].flatMap(paretoIds);
 const paid=new Set(models.filter(model=>model.aaTaskCost).map(model=>model.id));
 expect(on('task')).toEqual(PARETO_BEFORE.cost.filter(id=>paid.has(id)));
 expect(on('blended')).toEqual(PARETO_BEFORE.price);
});
test('the line runs straight from each chosen point to the next and adds no place of its own',()=>{
 const members=seconds.filter(point=>PARETO_BEFORE.time.includes(point.id));
 expect(paretoLine(members,same)).toEqual(PARETO_BEFORE.time.map(id=>{const point=members.find(item=>item.id===id)!;return [point.x,point.y];}));
});
test('what the site says of the line holds: nothing else scores at least as high for less, or higher for the same',()=>{
 for(const id of PARETO_BEFORE.time){const point=seconds.find(item=>item.id===id)!;
  expect(seconds.filter(other=>other.y>=point.y&&other.x<point.x||other.y>point.y&&other.x<=point.x)).toEqual([]);}
 // Two models with the same score and cost do not push each other off.
 const tie=[{id:'a',x:2,y:50,cohortKey:'v'},{id:'b',x:2,y:50,cohortKey:'v'},{id:'c',x:3,y:50,cohortKey:'v'}];
 expect(paretoFrontiers(tie,'min')).toEqual({v:['a','b']});
 expect(dominates(tie[0],tie[1])).toBe(false);
});
test('the points come in order, a tie is one place, and one place is no line',()=>{
 expect(paretoLine([{x:40,y:60},{x:10,y:20},{x:10,y:20}],same)).toEqual([[10,20],[40,60]]);
 expect(paretoLine([{x:80,y:20},{x:30,y:60}],same)).toEqual([[30,60],[80,20]]);
 expect(paretoLine([{x:10,y:20},{x:10,y:20}],same)).toEqual([]);
 expect(paretoLine([],same)).toEqual([]);
});
test('a point a log axis cannot hold is left out, and the line starts at the next one',()=>{
 const drawable=(x:number)=>x>0;
 expect(paretoLine([{x:0,y:30},{x:50,y:60},{x:90,y:70}],{...same,drawable})).toEqual([[50,60],[90,70]]);
 expect(paretoLine([{x:0,y:30},{x:50,y:60}],{...same,drawable})).toEqual([]);
});
