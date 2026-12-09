import {test,expect} from 'bun:test';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';import {join} from 'node:path';
import {collectDirectBenchmarks,writeDirectArtifacts,refreshDirectArtifacts,summarizeDirectRefresh} from './collect-direct-benchmarks.mjs';
test('a failed publisher is explicit and cannot overwrite its last-good artifact',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'publisher-test-'));
 try{
  await writeFile(join(dir,'weirdml.json'),'last-good');
  const results=await collectDirectBenchmarks({sources:['weirdml'],fetchImpl:async()=>new Response('rate limited',{status:429})});
  expect(results[0].status).toBe('unavailable');
  await writeDirectArtifacts(results,dir);
  expect(await readFile(join(dir,'weirdml.json'),'utf8')).toBe('last-good');
 }finally{await rm(dir,{recursive:true,force:true});}
});
test('publisher identity is allowlisted before any fetch',async()=>{
 let calls=0;
 await expect(collectDirectBenchmarks({sources:['unknown'],fetchImpl:async()=>{calls++;return new Response('{}');}})).rejects.toThrow();
 expect(calls).toBe(0);
});

test('LiveBench v1 and 2.0 are collected as two sources from the publisher site',async()=>{
 const pages:Record<string,string>={
  'https://livebench.ai/':'<!doctype html><script defer="defer" src="./static/js/main.2fb667bf.js"></script>',
  'https://livebench.ai/static/js/main.2fb667bf.js':'const Yt=["20261014","20261106"],a={m:{displayName:"Model V1 Max Effort",organization:"Lab"}},b={m:{displayName:"Model V2",organization:"Lab",effort:"xhigh"}};',
  'https://livebench.ai/data/20261106/table.csv':'model,long_agentic,coding\nm,80,60\n',
  'https://livebench.ai/data/20261106/categories.json':JSON.stringify({'Long Agentic':['long_agentic'],Coding:['coding'],_overall_weights:{'Long Agentic':2}}),
  'https://livebench.ai/v1/table_2026_06_25.csv':'model,x\nm,50\n',
  'https://livebench.ai/v1/categories_2026_06_25.json':JSON.stringify({A:['x']}),
 };
 const requested:string[]=[];
 const fetchImpl=async(url:string)=>{requested.push(url);return url in pages?new Response(pages[url]):new Response('missing',{status:404});};
 const results=await collectDirectBenchmarks({sources:['livebench','livebench-v2'],fetchImpl,now:()=>'2026-12-03T00:00:00.000Z'});
 const [v1,v2]=results;
 expect(v1).toMatchObject({source:'livebench',status:'ready'});
 expect(v1.snapshot.records[0]).toMatchObject({systemId:'livebench:2026-06-25:m',label:'Model V1 Max Effort',conditions:{reasoningEffort:'Max'}});
 expect(v2).toMatchObject({source:'livebench-v2',status:'ready'});
 expect(v2.snapshot.benchmarkVersion).toBe('2026-11-06');
 expect(v2.snapshot.records[0]).toMatchObject({systemId:'livebench-v2:2026-11-06:m',score:73.33,label:'Model V2',conditions:{reasoningEffort:'xhigh'}});
 expect(requested.every(url=>url.startsWith('https://livebench.ai/'))).toBe(true);
});
test('a LiveBench site without a release list fails closed for 2.0 only',async()=>{
 const fetchImpl=async(url:string)=>url==='https://livebench.ai/'?new Response('<html>maintenance</html>'):new Response('missing',{status:404});
 const [result]=await collectDirectBenchmarks({sources:['livebench-v2'],fetchImpl});
 expect(result).toMatchObject({source:'livebench-v2',status:'unavailable',error:'LiveBench site script not found'});
});

test('a snapshot the site would reject is a failed source, not a saved one',async()=>{
 const row={model:'Claude Opus 5',reasoning:'max',toolSetting:'batch tool',stepBudget:500,releaseVersion:'v2.1',datasetScope:'full',binaryAccuracy:44.33,partialScore:80,official:true};
 const payload={benchmarkVersion:'OSWorld 2.0',defaultMetric:'binaryAccuracy',releaseVersions:['v2.1'],results:[row]};
 const collect=async(body:object)=>(await collectDirectBenchmarks({sources:['osworld'],fetchImpl:async()=>Response.json(body)}))[0];
 expect((await collect(payload)).status).toBe('ready');
 expect(await collect({...payload,updatedAt:'soon'})).toMatchObject({source:'osworld',status:'unavailable'});
});

test('a failed source keeps its last good artifact through the whole refresh, and the summary alerts only beyond 48 hours',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'publisher-test-'));
 try{
  const lastGood=await Bun.file('public/data/publisher-benchmarks/weirdml.json').json();
  await writeFile(join(dir,'weirdml.json'),JSON.stringify({...lastGood,fetchedAt:'2026-11-30T13:37:00Z',refreshStatus:undefined,lastAttemptAt:undefined}));
  const results=await refreshDirectArtifacts(dir,{sources:['weirdml'],fetchImpl:async()=>new Response('Bot | blocked',{status:403})});
  expect(results[0]).toMatchObject({source:'weirdml',status:'retained',snapshot:{fetchedAt:'2026-11-30T13:37:00Z',refreshStatus:'failed'}});
  expect(JSON.parse(await readFile(join(dir,'weirdml.json'),'utf8')).refreshStatus).toBe('failed');
  const at=(lastAttemptAt:string)=>summarizeDirectRefresh(results.map(result=>({...result,snapshot:{...result.snapshot,lastAttemptAt}})));
  expect(at('2026-12-02T13:37:00Z').alert).toBe(false);
  expect(at('2026-12-02T13:37:01Z').alert).toBe(true);
  expect(at('2026-12-02T13:37:01Z').markdown).toMatch(/\| weirdml \| failed and kept \| .+ \| 2026-11-30T13:37:00Z \|/);
  expect(summarizeDirectRefresh([{source:'livebench-v2',status:'ready',snapshot:{fetchedAt:'2026-11-30T13:37:00Z'}}]).markdown)
   .toContain('| livebench-v2 | refreshed |  | 2026-11-30T13:37:00Z |');
 }finally{await rm(dir,{recursive:true,force:true});}
});
