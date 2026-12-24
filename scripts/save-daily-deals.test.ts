import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {afterEach,beforeEach,expect,test} from 'bun:test';
import {LINEUP_RELEASES} from '../src/lib/lineup-releases.fixture';
import {realCandidates,realPoints} from '../src/lib/play-pool.fixture';
import {DEALS_PATH,saveDailyDeals} from './save-daily-deals.mjs';
const data={axis:'task-cost' as const,indexVersion:'5',dataDate:null,points:realPoints,
 candidates:realCandidates.map(item=>({...item,pointId:realPoints.find(point=>point.family===item.key&&point.y===item.index&&point.x===item.cost)!.id})),
 placeable:realCandidates.filter(item=>item.release).map(item=>item.key),releases:LINEUP_RELEASES};
let directory='';
beforeEach(async()=>{directory=await mkdtemp(join(tmpdir(),'deals-'));});
afterEach(async()=>{await rm(directory,{recursive:true,force:true});});
test('a second run writes nothing, and a later one keeps every saved day',async()=>{
 const path=join(directory,'deals.json');
 expect(await saveDailyDeals(path,data,60)).toHaveLength(18);
 const first=await readFile(path,'utf8');
 expect(await saveDailyDeals(path,data,60)).toEqual([]);
 expect(await readFile(path,'utf8')).toBe(first);
 expect(await saveDailyDeals(path,data,61)).toEqual(['2027-01-04']);
 expect(JSON.parse(await readFile(path,'utf8')).days).toMatchObject(JSON.parse(first).days);
});
test('a file that cannot be read stops the save instead of starting over',async()=>{
 const path=join(directory,'deals.json');
 await writeFile(path,'{"version": 1, "days": {');
 await expect(saveDailyDeals(path,data,60)).rejects.toThrow();
 await writeFile(path,'{"version": 2, "days": {}}');
 await expect(saveDailyDeals(path,data,60)).rejects.toThrow('not a deals file');
 expect(await readFile(path,'utf8')).toBe('{"version": 2, "days": {}}');
});
test('the refresh saves deals from its own promoted data and commits them with the other snapshots',async()=>{
 const workflow=await readFile('.github/workflows/refresh-benchmarks.yml','utf8');
 const save=workflow.indexOf('run: bun scripts/save-daily-deals.mjs'),commit=workflow.split('\n').find(line=>line.includes('git add --'))!;
 expect(save).toBeGreaterThan(workflow.indexOf('bun scripts/publish-epoch-cache.mjs'));
 expect(save).toBeLessThan(workflow.indexOf(commit));
 expect(commit).toContain(DEALS_PATH);
 const step=workflow.slice(workflow.indexOf('- name: Save the daily games'),save);
 expect(step).toContain('continue-on-error: true');
 expect(step).not.toContain('SERVICE_ROLE');
});
