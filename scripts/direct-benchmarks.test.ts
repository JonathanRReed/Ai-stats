import {test,expect} from 'bun:test';
import {normalizeLiveBench,normalizeLiveBenchV2,latestLiveBenchV2Release,normalizeWeirdML,normalizePostTrainBench} from './direct-benchmarks.mjs';
test('LiveBench matches equal category means, not a mean of all questions',()=>{
 const result=normalizeLiveBench({version:'2026-06-25',categories:{A:['x','y'],B:['z']},csv:'model,x,y,z\nm,100,0,100\n',fetchedAt:'2026-10-03T00:00:00Z'});
 expect(result.records[0].score).toBe(75);expect(result.records[0].benchmarkVersion).toBe('2026-06-25');
 expect(result.records[0].modelId).toBe('m');
});
test('LiveBench does not turn blank categories into zero scores',()=>{
 expect(()=>normalizeLiveBench({version:'2026-06-25',categories:{A:['x'],B:['y']},csv:'model,x,y\nm,100,\n',fetchedAt:'2026-10-03T00:00:00Z'})).toThrow();
});
test('WeirdML keeps system identity and does not count task variants as models',()=>{
 const r=normalizeWeirdML({schema_version:1,mode:'real',generated:'2026-10-02T10:13:42Z',source_commit:'abc1234',configuration_count:15,models:[{id:'a-codex',name:'A',slug:'lab/a',score:.35,agent:'codex',harnesses:[{name:'codex',version:'1'}],synthetic:false},{id:'a-other',name:'A',slug:'lab/a',score:.25,agent:'other',harnesses:[{name:'other',version:'2'}],synthetic:false}]},'2026-10-03T00:00:00Z');
 expect(r.records).toHaveLength(2);expect(r.records[0].systemId).not.toBe(r.records[1].systemId);
 expect(r.records[0].score).toBe(.35);expect(r.records[0].conditions.harnesses).toContain('codex');
});
test('PostTrain v1.2 stays in its own version and uses published weighted aggregates',()=>{
 const r=normalizePostTrainBench({resultsVersion:'v1.2',benchmarkKeys:['a','b'],benchmarkWeights:{a:.4,b:.6},aggregatedScores:{model:{avg:37.27,std:1.65,n:2}}},'a'.repeat(40),'2026-10-03T00:00:00Z');
 expect(r.records[0]).toMatchObject({benchmarkVersion:'v1.2',score:37.27,unit:'percent'});
 expect(()=>normalizePostTrainBench({resultsVersion:'v9',aggregatedScores:{}},'a'.repeat(40),'2026-10-03T00:00:00Z')).toThrow();
});

// Three rows and the weights copied from the publisher's 2026-11-06 release files.
const V2_CATEGORIES={'Long Agentic':['long_agentic'],Reasoning:['reasoning'],Coding:['coding'],Browser:['browser'],'Data Analysis':['data_analysis'],Research:['research'],Design:['design'],
 _overall_weights:{'Long Agentic':2,Coding:1.5,Design:1.5}};
const V2_CSV='model,long_agentic,reasoning,coding,browser,data_analysis,research,design\n'+
 'claude-fable-5.2,82.9,88.8,79.2,86.9,81.5,94.5,85.1\n'+
 'gemma-4-31b,8.5,68.3,20.3,0.0,53.3,38.1,56.5\n';
const v2=(overrides={})=>normalizeLiveBenchV2({release:'20261106',categories:V2_CATEGORIES,csv:V2_CSV,fetchedAt:'2026-12-03T00:00:00Z',...overrides});
test('LiveBench 2.0 Overall is the weighted suite mean the publisher states',()=>{
 const result=v2();
 // The release notes give Claude Fable 5.2 as 84.9 overall.
 expect(result.records[0]).toMatchObject({systemId:'livebench-v2:2026-11-06:claude-fable-5.2',benchmarkSlug:'livebench-v2',benchmarkVersion:'2026-11-06',
  metric:'Overall',score:84.88,conditions:{aggregation:'weighted suite mean',weights:'Long Agentic x2, Coding x1.5, Design x1.5',suites:7}});
 expect(result).toMatchObject({sourceKey:'livebench-v2',benchmarkVersion:'2026-11-06',sourceUrl:'https://livebench.ai/data/20261106/table.csv'});
 // A run links to its own release, so an older 2.0 run never opens the newest board.
 expect(result.records[0].sourceUrl).toBe('https://livebench.ai/#/release/2026-11-06');
 // A zero is a score: a text-only model that cannot do the browser suite scores 0 there.
 expect(result.records[1].categoryScores.Browser).toBe(0);
});
test('LiveBench 2.0 releases without weights count every suite once',()=>{
 const equal=Object.fromEntries(Object.entries(V2_CATEGORIES).filter(([suite])=>suite!=='_overall_weights'));
 const result=v2({release:'20261014',categories:equal});
 expect(result.records[0]).toMatchObject({score:85.56,conditions:{aggregation:'equal suite mean',suites:7}});
 expect(result.records[0].conditions.weights).toBeUndefined();
});
test('LiveBench 2.0 leaves out a model until every suite has a score',()=>{
 const csv=V2_CSV+'still-running,50,60,70,,80,90,95\nexcluded,50,60,70,n/a,80,90,95\n';
 expect(v2({csv}).records.map((row:{modelId:string})=>row.modelId)).toEqual(['claude-fable-5.2','gemma-4-31b']);
 expect(()=>v2({csv:'model,long_agentic,reasoning,coding,browser,data_analysis,research,design\nonly,1,2,3,,5,6,7\n'})).toThrow('No complete publisher results');
});
test('a LiveBench 2.0 suite with two columns averages the ones that have a score, as the site does',()=>{
 const categories={...V2_CATEGORIES,Coding:['coding','coding_b']};
 const csv='model,long_agentic,reasoning,coding,coding_b,browser,data_analysis,research,design\none-blank,50,60,70,,80,80,90,95\nboth,50,60,70,90,80,80,90,95\nneither,50,60,,,80,80,90,95\n';
 const rows=v2({categories,csv}).records;
 expect(rows.map((row:{modelId:string})=>row.modelId)).toEqual(['one-blank','both']);
 expect(rows.map((row:{categoryScores:{Coding:number}})=>row.categoryScores.Coding)).toEqual([70,80]);
});
test('LiveBench 2.0 stops on a changed rule or table instead of guessing',()=>{
 expect(()=>v2({categories:{...V2_CATEGORIES,_overall_weights:{Coding:0}}})).toThrow('weights changed');
 expect(()=>v2({categories:{...V2_CATEGORIES,_overall_weights:{'New Suite':2}}})).toThrow('weights changed');
 expect(()=>v2({categories:{...V2_CATEGORIES,_overall_weights:[2]}})).toThrow('Invalid LiveBench 2.0 weights');
 expect(()=>v2({csv:V2_CSV.replace('design\n','design,video\n').replaceAll(/(\d)\n/g,'$1,50\n')})).toThrow('columns changed');
 expect(()=>v2({csv:V2_CSV.replace('82.9','182.9')})).toThrow('Invalid LiveBench 2.0 score');
 expect(()=>v2({release:'2026-11-06'})).toThrow('Invalid LiveBench 2.0 release');
});
test('the newest LiveBench 2.0 release is read from the list in the site script',()=>{
 const script='x={a:1},Yt=["20261014","20261025","20261106"],Jt=Yt;const v1=["2024-06-24","2026-06-25"];';
 expect(latestLiveBenchV2Release(script)).toBe('20261106');
 expect(latestLiveBenchV2Release('a=["20261106","20261014"],b=["20269999"]')).toBe('20261106');
 expect(latestLiveBenchV2Release('a=["20261014","20261106"],b=[...a],c=["20261014","20261106"]')).toBe('20261106');
 // A second list of real dates could be anything, so the refresh stops and keeps the last good file.
 expect(()=>latestLiveBenchV2Release(script+'cutoffs=["20261201"];')).toThrow('ambiguous');
 expect(()=>latestLiveBenchV2Release('const v1=["2024-06-24"];n=[20261106]')).toThrow('No LiveBench 2.0 release listed');
});
test('LiveBench v1 keeps its record identity and points at the publisher site',()=>{
 const result=normalizeLiveBench({version:'2026-06-25',categories:{A:['x']},csv:'model,x\nm,50\n',fetchedAt:'2026-12-03T00:00:00Z'});
 expect(result.records[0].systemId).toBe('livebench:2026-06-25:m');
 expect(result.sourceUrl).toBe('https://livebench.ai/v1/table_2026_06_25.csv');
 expect(result.records[0].sourceUrl).toBe('https://livebench.ai/#/release/2026-06-25');
});
