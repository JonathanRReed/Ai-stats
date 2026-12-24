import {describe,expect,test} from 'bun:test';
import {compactCatalog,expandCatalog,type CompareDelivery} from './compare-delivery';
import {comparisonParams} from './compare-navigation';
import {levelView} from './level-view';
import {DEFAULT_OFF,NONE_OFF} from './levels';
import {droppedNote,lineOutside,openingModels} from './compare-same-models';
import {buildCompareSeries,type ExplorerModel} from './compare-series';
import {parseCompareState,usesSuggestedCompareSelection,type CompareChart} from './compare-state';
import {withTaskTime} from './compare-task-time';
import {overviewHidden,overviewLine,overviewSelection,type OverviewMetric} from './overview-series';

const SHARED=['task-cost','task-time','cost-intelligence'] as const satisfies readonly OverviewMetric[];
const row=(family:string,reasoning:string,intelligence:number,cost:number|null,seconds:number|null,price:number|null,provider='Lab '+family):ExplorerModel=>
 ({id:`${family}-${reasoning}`,name:`${family} (${reasoning})`,family,provider,source:'aa',sourceModelId:`${family}-${reasoning}`,current:true,reasoning,
  intelligence,aaTaskCost:cost,aaTaskSeconds:seconds,priceBlended:price,indexVersion:'5.1'}) as ExplorerModel;
// Slow has no time at any level, Half has none at High, and Cheap is on the token price line alone.
const rows=[
 row('Best','low',50,1,100,9),row('Best','high',60,3,300,9),row('Best','max',62,9,900,9),
 row('Slow','low',40,.5,null,8),row('Slow','high',52,1.5,null,8),
 row('Half','low',30,.2,60,7),row('Half','high',45,.7,0,7),
 row('Cheap','low',20,5,2000,.1),
];
const models=expandCatalog(compactCatalog(rows)),at=(ids:string[])=>ids.map(id=>rows.findIndex(model=>model.id===id));
const without={'task-cost':['Best-high','Best-low','Half-high','Slow-low','Half-low'],'task-time':['Best-high','Best-low','Half-low'],'cost-intelligence':['Best-high','Half-high','Cheap-low']};
const time=withTaskTime({catalog:compactCatalog(rows),revision:'r',presets:[],aaMetrics:[],charts:[{id:'task-cost',label:'Cost per task'},{id:'cost-intelligence',label:'Token price'}],
 suggestedModelIds:{'task-cost':['Best-max',...without['task-cost']],'cost-intelligence':['Best-max',...without['cost-intelligence']]},leadingModelIds:{'task-cost':[],'cost-intelligence':[]},
 withoutMax:{suggestedModelIds:{'task-cost':without['task-cost'],'cost-intelligence':without['cost-intelligence']},leadingModelIds:{'task-cost':[],'cost-intelligence':[]},presets:[],
  records:['Best-max'],hidden:{'task-cost':[0],'cost-intelligence':[0],'task-time':[0]}},
 taskTime:{readAt:null,rank:null,seconds:rows.flatMap((model,index)=>model.aaTaskSeconds?[[index,model.aaTaskSeconds] as [number,number]]:[]),
  withMax:{suggested:at(['Best-max',...without['task-time']]),leading:[],total:4},withoutMax:{suggested:at(without['task-time']),leading:[],total:3}},
} as unknown as CompareDelivery);
const viewOf=(release:CompareDelivery,maxOn:boolean)=>levelView(release,maxOn?NONE_OFF:DEFAULT_OFF)!;
const draw=(chart:CompareChart,ids:string[])=>buildCompareSeries({models:rows,observations:[]},parseCompareState(new URLSearchParams([['chart',chart],...ids.map(id=>['m',id])]),rows));
const drawn=(chart:CompareChart,ids:string[])=>draw(chart,ids).points.map(point=>point.modelId).sort();
const chosen=(ids:string[])=>rows.filter(model=>ids.includes(model.id));

describe('cost, time and token price show the same models',()=>{
 test('all three open on the cost chart\'s models, with Max and without',()=>{
  for(const maxOn of [false,true]){
   const cost=openingModels('task-cost',viewOf(time,maxOn),models)!;
   expect(cost.includes('Best-max')).toBe(maxOn);
   for(const chart of SHARED)expect(openingModels(chart,viewOf(time,maxOn),models)).toEqual(cost);
  }
 });
 test('the homepage follows the same rule, for one lab too',()=>{
  const pick=(metric:OverviewMetric,provider='')=>{const hidden=overviewHidden(rows,metric,'5.1');return overviewSelection(rows.filter(model=>!hidden.has(model)),metric,'5.1',provider);};
  expect(pick('task-cost')).toContain('Slow-high');
  for(const metric of SHARED){expect(pick(metric)).toEqual(pick('task-cost'));expect(pick(metric,'Lab Slow')).toEqual(pick('task-cost','Lab Slow'));}
 });
 test('a release without task costs keeps each chart\'s own models',()=>{
  const old={...time,withoutMax:undefined,suggestedModelIds:{...time.suggestedModelIds,'task-cost':[]}};
  expect(openingModels('cost-intelligence',viewOf(old,true),models)).toContain('Cheap-low');
 });
 test('switching to time and back drops a model with no time, names it, and brings it back',()=>{
  // Once with the models the chart opens on, and once with the visitor's own, each through the address a reload reads.
  for(const [own,ids] of [[false,openingModels('task-cost',viewOf(time,false),models)!],[true,['Slow-high','Half-low','Half-high']]] as const){
   const reload=(chart:CompareChart,held:readonly string[])=>{
    const params=comparisonParams({...parseCompareState(new URLSearchParams([['chart',chart],...held.map(id=>['m',id])]),rows)},!own);
    expect(usesSuggestedCompareSelection(params)).toBe(!own);
    return own?parseCompareState(params,rows).modelIds:openingModels(params.get('chart') as CompareChart,viewOf(time,false),models)!;
   };
   const before=drawn('task-cost',[...ids]),onTime=reload('task-time',ids);
   expect(onTime).toEqual([...ids]);
   expect(drawn('task-time',onTime)).toEqual(before.filter(id=>!['Slow-low','Slow-high','Half-high'].includes(id)));
   expect(droppedNote('task-time',chosen(onTime))!.text).toBe(`${own?'Slow (high)':'Slow'} and Half (high) are left off this chart. Artificial Analysis lists no time per task for them.`);
   const back=reload('task-cost',onTime);
   expect(drawn('task-cost',back)).toEqual(before);
   expect(droppedNote('task-cost',chosen(back))).toBeNull();
  }
 });
 test('a link that names its models keeps exactly those on every chart',()=>{
  const link=new URLSearchParams('chart=cost-intelligence&m=Cheap-low&m=Slow-low');
  expect(usesSuggestedCompareSelection(link)).toBe(false);
  for(const chart of SHARED){link.set('chart',chart);expect(parseCompareState(link,rows,openingModels(chart,viewOf(time,false),models)).modelIds).toEqual(['Cheap-low','Slow-low']);}
 });
});

test('a Pareto line that leaves the shared models is drawn whole',()=>{
 const suggested=overviewSelection(rows,'cost-intelligence','5.1').filter(id=>id!=='Cheap-low');
 const line=overviewLine(rows,'cost-intelligence','5.1');
 expect(line).toContain('Cheap-low');
 expect(lineOutside(line,suggested)).toEqual(line);
 expect(lineOutside(line,[...suggested,'Cheap-low'])).toEqual([]);
});

test('the note counts a zero as missing, names one model in the singular and shortens a long list',()=>{
 expect(droppedNote('task-time',chosen(['Half-high','Best-low']))!.text).toBe('Half (high) is left off this chart. Artificial Analysis lists no time per task for it.');
 const many=Array.from({length:12},(_,index)=>row('M'+index,'low',10,1,null,1)),note=droppedNote('task-time',many)!;
 expect(note.text).toContain('M7 (low), and 4 more are left off');
 // The full list stays under the chart, so nothing is dropped without a name.
 expect(note.named.size).toBe(0);
 expect(droppedNote('speed-intelligence',many)).toBeNull();
});
