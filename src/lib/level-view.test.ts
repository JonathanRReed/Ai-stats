import {describe,expect,test} from 'bun:test';
import {readFileSync} from 'node:fs';
import {renderToStaticMarkup} from 'react-dom/server';
import {createElement} from 'react';
import LevelsNotice from '../components/compare/LevelsNotice';
import {compactCatalog,expandCatalog,type CompareDelivery} from './compare-delivery';
import {buildComparePresets} from './compare-presets';
import type {ExplorerModel} from './compare-series';
import {allLevels,chooseModels,levelView,measuredBy,packLevelPool,readLevelPool} from './level-view';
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
