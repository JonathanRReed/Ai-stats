import {describe,expect,test} from 'bun:test';
import {readFileSync} from 'node:fs';
import {renderToStaticMarkup} from 'react-dom/server';
import {createElement} from 'react';
import LevelsNotice from '../components/compare/LevelsNotice';
import {compactCatalog,expandCatalog,type CompareDelivery} from './compare-delivery';
import {buildComparePresets} from './compare-presets';
import type {ExplorerModel} from './compare-series';
import {allLevels,benchmarkOpening,chooseModels,editSelection,levelView,restoreSelection,stillTaken,measuredBy,packLevelPool,readLevelPool} from './level-view';
import {DEFAULT_OFF,LEVEL_ROWS,NONE_OFF,type LevelRow} from './levels';
import {catalogLevel,hiddenMax,levelsHidden} from './max-reasoning';
import {overviewHidden,overviewLevels} from './overview-series';

const row=(family:string,reasoning:string,intelligence:number,cost:number,speed:number):ExplorerModel=>
 ({id:`${family}-${reasoning}`,name:`${family} (${reasoning})`,family,provider:'Lab '+family,source:'aa',sourceModelId:`${family}-${reasoning}`,current:true,reasoning,
  intelligence,aaTaskCost:cost,priceBlended:cost,outputSpeed:speed,indexVersion:'5.1',metrics:{aa_intelligence_index:intelligence}}) as ExplorerModel;
// Only has Max alone, and Plain states no level.
const rows=[row('Best','low',50,1,90),row('Best','high',60,3,60),row('Best','max',62,9,30),row('Best','persistent',63,12,20),
 row('Mid','none',20,.1,200),row('Mid','high',45,.7,80),row('Only','max',55,2,50),row('Plain','unknown',30,.3,120)];
const CHARTS=['task-cost','cost-intelligence','speed-intelligence'] as const;
const hiddenBy=(off:ReadonlySet<LevelRow>)=>(measure:string)=>new Set([...levelsHidden(rows,catalogLevel(()=>true),measuredBy(measure),off)].map(model=>model.id));
const release={revision:'r',catalog:compactCatalog(rows),charts:CHARTS.map(id=>({id,label:id})),presets:buildComparePresets(rows),...chooseModels(CHARTS,()=>rows)} as unknown as CompareDelivery;
const catalog=expandCatalog(release.catalog),file=()=>JSON.parse(JSON.stringify(packLevelPool(rows,'r')));

describe('the levels of a chart',()=>{
 test('at the default they leave out what the build leaves out',()=>{
  for(const chart of CHARTS)expect(hiddenBy(DEFAULT_OFF)(chart)).toEqual(new Set([...hiddenMax(rows,catalogLevel(measuredBy(chart)))].map(model=>model.id)));
  expect([...hiddenBy(DEFAULT_OFF)('task-cost')].sort()).toEqual(['Best-max','Best-persistent']);
 });
 test('the file holds every number a choice needs, and one from another catalog is refused',()=>{
  const read=readLevelPool(file(),catalog,'r')!;
  for(const measure of [...CHARTS,'aa_intelligence_index'])expect(read.filter(measuredBy(measure)).map(model=>model.id)).toEqual(rows.filter(measuredBy(measure)).map(model=>model.id));
  expect(readLevelPool(file(),catalog,'other')).toBeNull();
  expect(readLevelPool({revision:'r',rows:[[99,{}]]} as never,catalog,'r')).toBeNull();
  expect(readLevelPool(null,catalog,'r')).toBeNull();
 });
 test('every single level off opens on no record of that level, and on the best of the rest',()=>{
  const read=readLevelPool(file(),catalog,'r')!;
  for(const level of LEVEL_ROWS){
   const off=new Set<LevelRow>([level]),view=levelView(release,off,read)!;
   expect(levelView(release,off)).toBeNull();
   for(const chart of CHARTS){
    const ids=view.delivery!.suggestedModelIds![chart]!,out=view.hidden(chart);
    expect(ids.filter(id=>out.has(id))).toEqual([]);
    expect(ids).toEqual(chooseModels(CHARTS,()=>rows.filter(model=>!out.has(model.id))).suggestedModelIds[chart]);
   }
  }
  // A model with no lower level keeps its Max result while anything is on.
  expect(levelView(release,new Set<LevelRow>(['max','persistent','low']),read)!.hidden('task-cost').has('Only-max')).toBe(false);
  expect(levelView(release,new Set(LEVEL_ROWS),read)!.hidden('task-cost').size).toBe(rows.length);
 });
 test('the page\'s own two choices need no file',()=>{
  expect(levelView(release,NONE_OFF)!.delivery).toBe(release);
  expect(levelView(release,DEFAULT_OFF)).not.toBeNull();
 });
 test('a benchmark with every level off opens on nothing, and one the release has no list for says so',()=>{
  const read=readLevelPool(file(),catalog,'r')!,open=(off:ReadonlySet<LevelRow>,metric='aa_intelligence_index')=>benchmarkOpening(levelView(release,off,read)!.delivery,release,metric,false);
  expect(open(new Set(LEVEL_ROWS))).toEqual([]);
  expect(open(NONE_OFF)).toEqual(release.aaBenchmarkSelections!.aa_intelligence_index.current);
  expect(open(new Set<LevelRow>(['low']))!.length).toBeGreaterThan(0);
  expect(open(NONE_OFF,'aa_legal_index')).toBeUndefined();
  expect(benchmarkOpening(undefined,undefined,'aa_intelligence_index',false)).toBeUndefined();
 });
 test('Home\'s chart and Explore count and leave out the same records',()=>{
  expect(overviewLevels(rows,'task-cost','5.1')).toEqual(allLevels(rows)['task-cost']);
  for(const off of [DEFAULT_OFF,NONE_OFF,new Set<LevelRow>(['high','max']),new Set(LEVEL_ROWS)])
   expect(new Set([...overviewHidden(rows,'task-cost','5.1',off)].map(model=>model.id))).toEqual(hiddenBy(off)('task-cost'));
 });
 test('a chart with nothing left says why and offers the way back',()=>{
  const none=renderToStaticMarkup(createElement(LevelsNotice,{off:new Set(LEVEL_ROWS)}));
  expect(none).toContain('Every level is off');expect(none).toContain('data-levels-default');expect(none).not.toContain('Try again');
  expect(renderToStaticMarkup(createElement(LevelsNotice,{off:new Set(LEVEL_ROWS),onRetry:()=>{}}))).toContain('Try again');
 });
 test('a tick box keeps its size in a toolbar that styles its own inputs',()=>{
  const box=/\.levels-panel input\{([^}]*)\}/.exec(readFileSync('src/styles/levels.css','utf8'))![1];
  for(const rule of ['width:15px','height:15px','min-height:0','margin:0','padding:0'])expect(box.split(';')).toContain(rule);
 });
});

describe('a press on a level, on the visitor\'s own selection',()=>{
 const many=Array.from({length:60},(_,index)=>[row(`F${index}`,'low',index,1,1),row(`F${index}`,'high',index,1,1)]).flat(),byId=new Map(many.map(model=>[model.id,model]));
 const at=(level:string)=>many.filter(model=>model.reasoning===level).map(model=>model.id),rowOf=(id:string)=>byId.get(id)!.reasoning as LevelRow;
 const press=(selected:readonly string[],taken:ReadonlySet<string>,was:string[],out:string[])=>editSelection({selected,models:many,was:new Set(was),out:new Set(out),taken,rowOf,includeHistory:false});
 test('off and on again gives back exactly what it took, at the 100 record limit too',()=>{
  const full=many.slice(0,100).map(model=>model.id),off=press(full,new Set(),[],at('high'));
  expect(off.modelIds).toHaveLength(50);expect(off.unfit).toBe(0);
  const on=press(off.modelIds,off.taken,at('high'),[]);
  expect([...on.modelIds].sort()).toEqual([...full].sort());expect([on.unfit,on.taken.size]).toEqual([0,0]);
 });
 test('a level that took nothing brings that level of the chosen models',()=>expect(press(['F1-low','F2-low'],new Set(),at('high'),[]).modelIds).toEqual(['F1-low','F2-low','F1-high','F2-high']));
 test('what does not fit is counted, and what the visitor chose goes first and is still owed',()=>{
  const taken=new Set(['F59-high','F58-high']),on=press([...at('low'),...at('high').slice(0,39)],taken,['F59-high','F58-high'],[]);
  expect(on.modelIds).toHaveLength(100);expect(on.modelIds).toContain('F59-high');expect(on.unfit).toBe(1);expect([...on.taken]).toEqual(['F58-high']);
 });
 test('Undo clear follows the levels that are on now, and a level that comes back on brings the rest',()=>{
  const cleared={modelIds:['F1-high','F1-low'],taken:new Set<string>()},undo=(from:typeof cleared,out:string[])=>restoreSelection(from,{models:many,out:new Set(out),rowOf,includeHistory:false});
  expect(undo(cleared,[]).modelIds).toEqual(cleared.modelIds);
  const back=undo(cleared,at('low'));
  expect([back.modelIds,[...back.taken]]).toEqual([['F1-high'],['F1-low']]);
  expect(press(back.modelIds,back.taken,at('low'),[]).modelIds).toEqual(['F1-high','F1-low']);
  // What a level had taken before the selection was cleared is still owed.
  expect(undo({modelIds:['F1-high'],taken:new Set(['F1-low'])},[]).modelIds).toEqual(['F1-high','F1-low']);
 });
 test('a press edits the selection while the timeline runs too, or the level would come back on when it closes',()=>{
  const source=readFileSync('src/components/compare/CompareExplorer.tsx','utf8');
  expect(/const ownSelection=([^;]*);/.exec(source)![1]).toBe('customSelection.current');
 });
 test('a model the visitor takes out, or a selection they replace, is not brought back',()=>{
  const taken=new Set(['F1-high','F2-high']);
  expect([...stillTaken(taken,['F1-low','F2-low'],['F2-low'],byId)]).toEqual(['F2-high']);
  expect([...stillTaken(taken,['F1-low','F2-low'],['F1-low','F2-low','F3-low'],byId)]).toEqual(['F1-high','F2-high']);
  for(const after of [[],['F9-low']])expect(stillTaken(taken,['F1-low','F2-low'],after,byId).size).toBe(0);
 });
});
