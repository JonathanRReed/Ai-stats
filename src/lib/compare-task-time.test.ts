import {expect,test} from 'bun:test';
import {readFileSync} from 'node:fs';
import {fixture} from './compare-release.fixture';
import {catalogMeasures} from './compare-delivery';
import {readCompareRelease} from './compare-release';
import {parseCompareState} from './compare-state';
import {TASK_SOURCES} from './task-sources';
import {recordedSeconds,TASK_TIME,TASK_TIME_METHOD,timeDomain,timeTick,timeTicks,withTaskTime} from './compare-task-time';

const part=(seconds:Array<[number,number]>)=>{const rows=seconds.map(([row])=>row);const chosen={suggested:rows,leading:[],total:rows.length};return {readAt:'2026-12-24T02:11:07Z',seconds,rank:null,withMax:chosen,withoutMax:chosen};};
const release=(taskTime:unknown)=>{const value=fixture();return {...value,delivery:{...value.delivery,taskTime}} as unknown;};

test('a time link opens on Log and keeps its models, and a scale in the link wins',()=>{
 const state=parseCompareState(new URLSearchParams('chart=task-time&m=a'),[{id:'a'},{id:'b'}]);
 expect(state).toMatchObject({chart:'task-time',scale:'log',modelIds:['a']});
 expect(parseCompareState(new URLSearchParams('chart=task-time&scale=linear'),[]).scale).toBe('linear');
});
test('a missing, zero or broken time is never plotted',()=>{
 for(const value of [null,undefined,0,-5,Number.NaN,Number.POSITIVE_INFINITY,'60'])expect(recordedSeconds(value)).toBeNull();
 expect(recordedSeconds(30.5)).toBe(30.5);
 for(const seconds of [0,-1])expect(()=>readCompareRelease(release(part([[0,seconds]])))).toThrow('Invalid time per task');
});
test('the axis is marked in times a reader knows',()=>{
 expect(timeDomain(30.5,3068)).toEqual([30,3600]);
 expect(timeTicks([30,3600],true)!.map(timeTick)).toEqual(['30 s','1 min','5 min','10 min','30 min','1 h']);
 expect(timeTicks([0,1500],false)!.map(timeTick)).toEqual(['0','5 min','10 min','15 min','20 min','25 min']);
});
test('a release without times opens without the tab, and one with them adds it in one place',()=>{
 const rest:Record<string,unknown>={...fixture().delivery};delete rest.taskTime;
 const old=readCompareRelease({...fixture(),delivery:rest}).delivery;
 expect(withTaskTime(old).charts.some(chart=>chart.id===TASK_TIME)).toBe(false);
 const now=readCompareRelease(release(part([[0,60]]))).delivery;
 // A page from before this chart checks these lists strictly, so the release itself never names it there.
 expect(JSON.stringify({...now,taskTime:undefined,withoutMax:undefined})).not.toContain(TASK_TIME);
 expect(withTaskTime(now).charts.at(-1)).toEqual({id:TASK_TIME,label:'Time per task'});
 expect(withTaskTime(now).suggestedModelIds?.[TASK_TIME]).toEqual(['a']);
 const measures=catalogMeasures(now.catalog,now.taskTime!.seconds);
 expect([measures.get('a')?.seconds,measures.get('b')?.seconds]).toEqual([60,undefined]);
});
test('both charts take the method from one place, in Artificial Analysis\' words, and the model pages say the same',()=>{
 expect(TASK_SOURCES.find(source=>source.key==='artificial-analysis')!.secondsNote!.toLowerCase()).toBe(TASK_TIME_METHOD);
 const page=readFileSync('src/pages/models/[slug].astro','utf8');
 expect(page).toContain('${TASK_TIME_METHOD}');expect(page).not.toMatch(/tokens[^.]*divided by/i);
 for(const file of ['CompareExplorer','OverviewExplorer']){const source=readFileSync(`src/components/compare/${file}.tsx`,'utf8');
  expect(source).toContain('TASK_TIME_METHOD');expect(source).toContain('TASK_TIME_DETAIL');expect(source).not.toMatch(/tokens[^.]*divided by/);}
});
