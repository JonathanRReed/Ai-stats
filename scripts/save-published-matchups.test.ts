import {mkdir,mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {afterEach,beforeEach,expect,test} from 'bun:test';
import published from '../src/data/published-matchups.json';
import {matchupPath} from '../src/lib/site-routes';
import {PUBLISHED_PATH,savePublishedMatchups} from './save-published-matchups.mjs';
const pair=(a:string,b:string)=>({a:{slug:a},b:{slug:b}});
let directory='';
beforeEach(async()=>{directory=await mkdtemp(join(tmpdir(),'pairs-'));});
afterEach(async()=>{await rm(directory,{recursive:true,force:true});});
test('new pairs join the list, and a pair the ranking dropped never leaves it',async()=>{
 const path=join(directory,'pairs.json');
 await writeFile(path,'[["old","older"]]');
 expect(await savePublishedMatchups(path,[pair('new','old'),pair('old','older')])).toEqual([['new','old']]);
 const saved=await readFile(path,'utf8');
 expect(JSON.parse(saved)).toEqual([['new','old'],['old','older']]);
 expect(await savePublishedMatchups(path,[])).toEqual([]);
 expect(await savePublishedMatchups(path,[pair('new','old')])).toEqual([]);
 expect(await readFile(path,'utf8')).toBe(saved);
});
test('a list that cannot be read stops the save instead of starting over',async()=>{
 const path=join(directory,'pairs.json');
 for(const broken of ['[["a","b"]','{}','[["a"]]']){
  await writeFile(path,broken);
  await expect(savePublishedMatchups(path,[pair('a','b')])).rejects.toThrow();
  expect(await readFile(path,'utf8')).toBe(broken);
 }
});
test('a write that fails leaves the list as it was',async()=>{
 const path=join(directory,'pairs.json');
 await writeFile(path,'[["old","older"]]');
 await mkdir(`${path}.tmp`);
 await expect(savePublishedMatchups(path,[pair('new','old')])).rejects.toThrow();
 expect(await readFile(path,'utf8')).toBe('[["old","older"]]');
});
test('the refresh saves the list with the data it was read from, and cannot fail because of it',async()=>{
 const workflow=await readFile('.github/workflows/refresh-benchmarks.yml','utf8');
 const save=workflow.indexOf('run: bun scripts/save-published-matchups.mjs'),commit=workflow.split('\n').find(line=>line.includes('git add --'))!;
 expect(save).toBeGreaterThan(workflow.indexOf('bun scripts/save-site-data.ts --output .tmp/site-data.bin'));
 expect(save).toBeLessThan(workflow.indexOf(commit));
 expect(commit).toContain(PUBLISHED_PATH);
 const step=workflow.slice(workflow.indexOf('- name: Remember the pair pages'),save);
 expect(step).toContain('continue-on-error: true');
 expect(step).toContain("if: steps.site_data.outcome == 'success'");
 expect(step).toContain('AI_STATS_SITE_DATA: .tmp/site-data.bin');
 expect(step).not.toContain('SERVICE_ROLE');
});
test('a retired pair address goes to a pair that keeps its page, or to one model',async()=>{
 const pages=new Set(published.map(([a,b])=>matchupPath(a,b)));
 const rules=(await readFile('public/_redirects','utf8')).split('\n').filter(line=>line.startsWith('/compare/')).map(line=>line.split(' '));
 expect(rules.length).toBeGreaterThan(0);
 for(const [,to,status] of rules){
  expect(status).toBe('301');
  expect(pages.has(to)||to==='/models/gpt-6-3-astra').toBe(true);
 }
});
