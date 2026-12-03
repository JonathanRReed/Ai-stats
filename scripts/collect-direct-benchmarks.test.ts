import {test,expect} from 'bun:test';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';import {join} from 'node:path';
import {collectDirectBenchmarks,writeDirectArtifacts} from './collect-direct-benchmarks.mjs';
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
  'https://livebench.ai/static/js/main.2fb667bf.js':'Yt=["20261014","20261106"],Jt=Yt',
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
 expect(v1.snapshot.records[0].systemId).toBe('livebench:2026-06-25:m');
 expect(v2).toMatchObject({source:'livebench-v2',status:'ready'});
 expect(v2.snapshot.benchmarkVersion).toBe('2026-11-06');
 expect(v2.snapshot.records[0]).toMatchObject({systemId:'livebench-v2:2026-11-06:m',score:73.33});
 expect(requested.every(url=>url.startsWith('https://livebench.ai/'))).toBe(true);
});
test('a LiveBench site without a release list fails closed for 2.0 only',async()=>{
 const fetchImpl=async(url:string)=>url==='https://livebench.ai/'?new Response('<html>maintenance</html>'):new Response('missing',{status:404});
 const [result]=await collectDirectBenchmarks({sources:['livebench-v2'],fetchImpl});
 expect(result).toMatchObject({source:'livebench-v2',status:'unavailable',error:'LiveBench site script not found'});
});
