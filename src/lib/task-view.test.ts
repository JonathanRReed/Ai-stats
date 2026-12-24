import {describe,expect,test} from 'bun:test';
import {formatRatio,inView,leftOut,levelText,mergeRefusal,nextOrder,orderedRows,readOrder,reporting,sourceName,sourceShort,sourcesOf,taskCsv,taskScale,type DatedSource,type TaskRow} from './task-view';
import {DEFAULT_TASK_VIEW,DEFAULT_VIEW_OPTIONS,parseViewOptions,writeViewOptions} from './compare-view-options';
import {TASK_SOURCES,type TaskSourceKey,type TaskValues} from './task-sources';

const sources:DatedSource[]=TASK_SOURCES.map(source=>({...source,measuredAt:'2026-12-22T10:00:00Z'}));
const row=(name:string,values:Partial<Record<TaskSourceKey,TaskValues>>,lead=false,level:string|null='high'):TaskRow=>({key:name+'|'+level,name,level,values,provider:null,lead});
const named=(...keys:TaskSourceKey[])=>sources.filter(source=>keys.includes(source.key));

describe('per task by source',()=>{
 test('only sources that report the measure count, and null means all of them',()=>{
  expect(reporting(sources,null,'totalTokens').map(source=>source.key)).toEqual(['terminal-bench','vals-finance-agent','vals-vibe-code']);
  expect(reporting(sources,['artificial-analysis','terminal-bench'],'seconds').map(source=>source.key)).toEqual(['artificial-analysis']);
  expect(reporting(sources,[],'cost')).toEqual([]);
 });
 test('AA cost is named as its API figure, and only its cost',()=>{
  expect(sourceName(sources[0],'cost')).toBe('Artificial Analysis API');
  expect(sourceName(sources[0],'seconds')).toBe('Artificial Analysis');
  expect(sourceShort('artificial-analysis','cost')).toBe('AA API');
 });
 test('a level the publisher does not state is not guessed',()=>{
  expect(levelText(null)).toBe('level not stated');
  expect(levelText('none')).toBe('non-reasoning');
 });
 test('says why sources cannot be merged',()=>{
  expect(mergeRefusal(sources,named('artificial-analysis','deepswe'),[],'outputTokens')).toBe('Only Artificial Analysis and DeepSWE report output tokens, and they share too few models to merge.');
  expect(mergeRefusal(sources,named('artificial-analysis','deepswe'),[],'cost')).toBe('Artificial Analysis and DeepSWE share too few models to merge.');
  expect(mergeRefusal(sources,named('deepswe'),[],'cost')).toBeNull();
  expect(leftOut(named('artificial-analysis','terminal-bench','deepswe'),['artificial-analysis','terminal-bench'])).toBe('DeepSWE shares too few models with the others, so the merge leaves it out.');
  expect(leftOut(named('terminal-bench'),['terminal-bench'])).toBeNull();
 });
 test('rows sort by one source, and a model it did not measure stays last both ways',()=>{
  const rows=[row('A',{deepswe:{cost:3}}),row('B',{'terminal-bench':{cost:1}}),row('C',{deepswe:{cost:2},'terminal-bench':{cost:9}}),row('D',{deepswe:{seconds:5}})];
  const keys:TaskSourceKey[]=['terminal-bench','deepswe'];
  const names=(order:string)=>orderedRows(rows,keys,'cost',readOrder(order,keys)).map(item=>item.name);
  expect(names('deepswe')).toEqual(['C','A','B']);
  expect(names('-deepswe')).toEqual(['A','C','B']);
  expect(sourcesOf(rows[2],keys,'cost')).toBe(2);
 });
 test('an order for a column that is gone falls back, and a second press turns it round',()=>{
  expect(readOrder('vals-vibe-code',['deepswe'])).toEqual({key:'deepswe',high:false});
  expect(nextOrder({key:'deepswe',high:false},'deepswe')).toBe('-deepswe');
  expect(nextOrder({key:'deepswe',high:true},'deepswe')).toBe('deepswe');
  expect(nextOrder({key:'deepswe',high:true},'terminal-bench')).toBe('terminal-bench');
 });
 test('scales hold every value, and a ratio scale always shows 1×',()=>{
  const cost=taskScale([.0048,32.63],'cost');
  expect(cost.ticks.map(tick=>tick.value)).toEqual([.01,.1,1,10]);
  for(const value of [.0048,32.63]){expect(cost.at(value)).toBeGreaterThan(0);expect(cost.at(value)).toBeLessThan(1);}
  expect(taskScale([3,8],'ratio').ticks.map(tick=>tick.value)).toContain(1);
  expect(taskScale([30,900],'seconds').ticks.map(tick=>tick.value)).toEqual([60,600]);
  expect(taskScale([2,4],'cost').ticks.map(tick=>tick.value)).toEqual([2]);
  expect(taskScale([],'cost').ticks).toEqual([]);
 });
 test('a search looks past the leading models and ignores spaces and hyphens',()=>{
  const luna=row('GPT-6 Luna',{});
  expect(inView(luna,'',false)).toBe(false);
  expect(inView(luna,'',true)).toBe(true);
  expect(inView(luna,'gpt6 luna',false)).toBe(true);
  expect(inView(row('X',{},true),'luna',true)).toBe(false);
 });
 test('ratios keep two figures',()=>{
  expect([.0085,.3,1,2.14,11.89].map(formatRatio)).toEqual(['0.0085×','0.30×','1.0×','2.1×','12×']);
 });
 test('the CSV keeps the publisher number, its source and date, and leaves a missing ratio empty',()=>{
  const csv=taskCsv([row('A',{deepswe:{cost:1.23456}}),row('=B',{},false,null)],named('deepswe'),'cost').trim().split('\r\n');
  expect(csv).toHaveLength(2);
  expect(csv[1]).toBe('"A","high","USD per task",1.23456,"DeepSWE","software engineering","2026-12-22","https://deepswe.datacurve.ai/",""');
  const other={key:'Z|high',name:'Z',level:'high',ratio:1,low:1,high:1,sources:[]};
  expect(taskCsv([row('A',{deepswe:{cost:1}})],named('deepswe'),'cost',[other]).trim().split('\r\n')[1]).toEndWith('"","","","",""');
 });
 test('the view travels in the link, and the default adds nothing to it',()=>{
  const task={metric:'totalTokens' as const,sources:['deepswe','vals-vibe-code'],merged:true,allModels:true,order:'-deepswe'};
  const query=writeViewOptions(new URLSearchParams(),{...DEFAULT_VIEW_OPTIONS,task});
  expect(parseViewOptions(new URLSearchParams(query.toString())).task).toEqual(task);
  expect(parseViewOptions(new URLSearchParams('sources=')).task.sources).toEqual([]);
  expect(parseViewOptions(new URLSearchParams('measure=x&order=<b>&merged=yes')).task).toEqual(DEFAULT_TASK_VIEW);
 });
});
