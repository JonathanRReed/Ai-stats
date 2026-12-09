import {test,expect} from 'bun:test';
import {readdirSync} from 'node:fs';
import {adaptPublisherEvidence,PUBLISHER_NAMES,validatePublisherSnapshot,type PublisherSnapshot} from './publisher-evidence';
import {epochConditionKey} from './epoch-observations';
import {epochPageRuns} from './benchmark-pages-data';
import {fromEpochRuns} from './compare-evidence';
const snapshot:PublisherSnapshot={schemaVersion:1,sourceKey:'terminal-bench',fetchedAt:'2026-10-03T04:45:31Z',observedAt:null,benchmarkVersion:'4.1.0',sourceUrl:'https://www.tbench.ai/',records:[
 {systemId:'codex:model:max',modelId:'model',label:'Model',benchmarkSlug:'terminal-bench',benchmarkVersion:'4.1.0',metric:'Accuracy',unit:'percent',score:58.2,higherIsBetter:true,conditions:{agent:'Codex',reasoningEffort:'max',agentVersion:null},evaluatedAt:null,sourceUrl:'https://www.tbench.ai/'},
 {systemId:'other:model:max',modelId:'model',label:'Model',benchmarkSlug:'terminal-bench',benchmarkVersion:'4.1.0',metric:'Accuracy',unit:'percent',score:45,higherIsBetter:true,conditions:{agent:'Other',reasoningEffort:'max'},evaluatedAt:null,sourceUrl:'https://www.tbench.ai/'}]};
test('publisher systems remain source-scoped and carry their own retrieval receipt',()=>{
 const out=adaptPublisherEvidence([snapshot]);
 expect(out.models).toHaveLength(2);expect(out.models[0].id).not.toBe(out.models[1].id);
 expect(out.models[0].source).toBe('publisher');expect(out.runs[0].source_name).toBe('Terminal-Bench');
 expect(out.runs[0].source_fetched_at).toBe(snapshot.fetchedAt);expect(out.runs[0].evaluation_date).toBeNull();
 expect(out.runs[0].conditions).not.toHaveProperty('agentVersion');
 expect(out.benchmarks[0].name).toBe('Terminal-Bench 4.1.0');
});
test('malformed, mixed-version, duplicate and unsafe publisher data is rejected',()=>{
 expect(()=>validatePublisherSnapshot({...snapshot,records:[]},snapshot.sourceKey)).toThrow();
 expect(()=>validatePublisherSnapshot({...snapshot,records:[snapshot.records[0],snapshot.records[0]]},snapshot.sourceKey)).toThrow();
 expect(()=>validatePublisherSnapshot({...snapshot,records:[{...snapshot.records[0],benchmarkVersion:'2.0'}]},snapshot.sourceKey)).toThrow();
 expect(()=>validatePublisherSnapshot({...snapshot,sourceUrl:'javascript:alert(1)'},snapshot.sourceKey)).toThrow();
});

const withRow=(sourceKey:string,fields:Record<string,unknown>)=>({
 ...snapshot,sourceKey,records:[{...snapshot.records[0],...fields}],
});

test('validates publisher score scales without bounding Elo',()=>{
 for(const source of ['gobench','llm-chess']){
  for(const score of [-6000,6000])expect(validatePublisherSnapshot(withRow(source,{unit:'elo',score}),source).records[0].score).toBe(score);
  expect(()=>validatePublisherSnapshot(withRow(source,{unit:'percent'}),source)).toThrow();
 }
 for(const [source,unit,score] of [
  ['bullshitbench','points',3],['bullshitbench','elo',1],['blueprint-bench','points',1.01],
  ['terminal-bench','percent',101],['weirdml','fraction',-0.1],['weirdml','percent',0.5],['gobench','elo',Infinity],
 ] as const)expect(()=>validatePublisherSnapshot(withRow(source,{unit,score}),source)).toThrow();
 const evidence=adaptPublisherEvidence([validatePublisherSnapshot(withRow('gobench',{unit:'elo',metric:'Elo',score:-823,provider:'openai'}),'gobench'),snapshot]);
 expect(evidence.benchmarks.map(row=>row.metadata?.experimental)).toEqual([true,false]);
 expect(evidence.runs[0]).toMatchObject({score:-823,score_unit:'native',score_metric:'Elo',organization:'OpenAI'});
 expect(evidence.models[0].provider).toBe('OpenAI');
});

test('a registered source without a scale uses the general score rules',()=>{
 const source='fixture-publisher';
 PUBLISHER_NAMES[source]='Fixture';
 try{
  expect(validatePublisherSnapshot(withRow(source,{unit:'fraction',score:0.3}),source).records[0].score).toBe(0.3);
  expect(()=>validatePublisherSnapshot(withRow(source,{unit:'fraction',score:1.3}),source)).toThrow();
 }finally{delete PUBLISHER_NAMES[source];}
});

test('validates optional measurement values',()=>{
 for(const fields of [
  {uncertainty:{kind:'ci95',low:3,high:2}}, {uncertainty:{kind:'stderr',halfWidth:NaN}},
  {uncertainty:{kind:'variance',halfWidth:1}}, {uncertainty:{kind:'ci95',halfWidth:-1}},
  {samples:{count:0,unit:'runs'}}, {samples:{count:0.5,unit:'runs'}}, {samples:{count:1,unit:''}},
  {costUsdPerTask:Infinity}, {costUsdTotal:-1}, {extras:{totalTokens:'4'}},
 ])expect(()=>validatePublisherSnapshot(withRow('terminal-bench',fields),'terminal-bench')).toThrow();
});

test('adapts publisher measurement shapes and keeps the dates distinct',()=>{
 const cases=[
  ['proofbench',{stderr:0,conditions:{}},{uncertainty:{kind:'stderr',halfWidth:0},stderr:0}],
  ['weirdml',{unit:'fraction',score:0.5,interval:[0.4,0.6],runs:5,modelReleasedAt:'2026-10-01'},
   {uncertainty:{kind:'ci95',low:0.4,high:0.6},samples:{count:5,unit:'runs'},release_date:'2026-10-01',stderr:null}],
  ['terminal-bench',{confidence95HalfWidth:2.88,totalTokens:400,totalCostUsd:9,conditions:{trials:30},submittedAt:'2026-10-02'},
   {uncertainty:{kind:'ci95',halfWidth:2.88},samples:{count:30,unit:'trials'},extras:{totalTokens:400},costUsdTotal:9,submittedAt:'2026-10-02',stderr:null,conditions:null}],
  ['apex-agents',{reportedError:4.3,conditions:{samples:960}},
   {uncertainty:{kind:'ci95',halfWidth:4.3},samples:{count:960,unit:'samples'},stderr:null,conditions:null}],
  ['posttrainbench',{standardDeviation:2.72,runs:4},
   {uncertainty:{kind:'sd',halfWidth:2.72},samples:{count:4,unit:'runs'},stderr:null}],
  ['gobench',{unit:'elo',conditions:{reasoningEffort:'Max',ci95Low:2358,ci95High:2629,games:30,costUsdPerMove:0.15}},
   {uncertainty:{kind:'ci95',low:2358,high:2629},samples:{count:30,unit:'games'},extras:{costUsdPerMove:0.15},conditions:{reasoningEffort:'Max'}}],
  ['bullshitbench',{unit:'points',score:1.8,conditions:{greenRate:0.77,answered:89}},
   {samples:{count:89,unit:'answers'},extras:{clearPushbackShareOfAttempts:0.77},conditions:null}],
  ['llm-chess',{unit:'elo',conditions:{ci95Low:-250,ci95High:150,games:64},firstGameAt:'2026-10-03'},
   {uncertainty:{kind:'ci95',low:-250,high:150},firstGameAt:'2026-10-03',samples:{count:64,unit:'games'},conditions:null}],
  ['terminal-bench',{uncertainty:{kind:'stderr',halfWidth:1},samples:{count:3,unit:'tasks'},costUsdPerTask:4,costUsdTotal:12,extras:{passAt4Percent:5}},
   {uncertainty:{kind:'stderr',halfWidth:1},samples:{count:3,unit:'tasks'},costUsdPerTask:4,costUsdTotal:12,extras:{passAt4Percent:5},stderr:1}],
 ] as const;
 for(const [source,fields,expected] of cases){
  const data=validatePublisherSnapshot(withRow(source,fields),source);
  const run=adaptPublisherEvidence([data]).runs[0];
  expect(run).toMatchObject(expected);
  if(!('costUsdPerTask' in expected))expect(run.costUsdPerTask).toBeUndefined();
 }
 const data=validatePublisherSnapshot({...withRow('proofbench',{stderr:0}),publisherUpdatedDate:'2026-10-04'},'proofbench');
 const {benchmarks:[benchmark],runs,snapshots:[source]}=adaptPublisherEvidence([data]);
 expect(source.observedAt).toBe('2026-10-04');
 expect(epochPageRuns(benchmark,runs,{}, {})[0]).toMatchObject({publisherUpdatedDate:'2026-10-04',evaluationDate:null,releaseDate:null,stderr:0});
 expect(fromEpochRuns(runs)[0]).toMatchObject({publisherUpdatedDate:'2026-10-04',evaluationDate:null,stderr:0,uncertainty:{kind:'stderr',halfWidth:0}});
 const weird=adaptPublisherEvidence([validatePublisherSnapshot(withRow('weirdml',{unit:'fraction',score:0.5,interval:[0.4,0.6]}),'weirdml')]);
 expect(epochPageRuns(weird.benchmarks[0],weird.runs,{}, {})[0].uncertainty).toEqual({kind:'ci95',low:40,high:60});
});

test('keeps settings as condition keys across every shipped source',async()=>{
 const lifted:Record<string,string[]>={gobench:['ci95Low','ci95High','games','costUsdPerMove'],
  'llm-chess':['ci95Low','ci95High','games'],bullshitbench:['greenRate','answered'],
  'terminal-bench':['trials'],'apex-agents':['samples']};
 for(const file of readdirSync('public/data/publisher-benchmarks').filter(file=>file.endsWith('.json'))){
  const snapshot:PublisherSnapshot=await Bun.file('public/data/publisher-benchmarks/'+file).json();
  const {runs}=adaptPublisherEvidence([snapshot]);
  expect(runs.map(run=>epochConditionKey(run.conditions??null))).toEqual(snapshot.records.map(record=>{
   const entries=Object.entries(record.conditions).filter(([key,value])=>!lifted[snapshot.sourceKey]?.includes(key) &&
    (typeof value==='string'||typeof value==='boolean'||typeof value==='number'&&Number.isFinite(value)));
   return epochConditionKey(entries.length?Object.fromEntries(entries) as NonNullable<typeof runs[number]['conditions']>:null);
  }));
 }
});
