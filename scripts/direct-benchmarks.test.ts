import {test,expect} from 'bun:test';
import {normalizeLiveBench,normalizeLiveBenchV2,latestLiveBenchV2Release,normalizeWeirdML,normalizePostTrainBench,liveBenchMetadata,postTrainBenchMetadata} from './direct-benchmarks.mjs';
import {normalizeGoBench,normalizeBullshitBench,normalizeLlmChess} from './direct-benchmarks.mjs';
import {normalizeVectara,normalizeMathArena,normalizeDeepSwe,normalizeValsBenchmark,normalizeArena} from './direct-benchmarks.mjs';
import {collectDirectBenchmarks} from './collect-direct-benchmarks.mjs';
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

const experimentalFetchedAt='2026-12-09T00:00:00Z';

test('GoBench accepts only Track 1 players with at least 14 scored games',()=>{
 const result={player:'gpt6.2-astra-high-api-multi',model:'GPT-6.2 Astra',api_model_id:'gpt-6.2-astra',api:'openai_responses_api',
  reasoning_setting:'High',elo:2493,ci95_low:2358,ci95_high:2629,games_scored:14,run_finished_at:'2026-11-29T12:00:00+00:00'};
 const snapshot=normalizeGoBench({ratings_as_of:'2026-12-05T17:22:16.160496+00:00',metric:{name:'Elo',higher_is_better:true},tracks:[
  {id:2,results:[{...result,player:'engine'}]},
  {id:1,results:[result,{...result,player:'short-run',games_scored:13}]},
 ]},experimentalFetchedAt);
 expect(snapshot.observedAt).toBe('2026-12-05T17:22:16.160Z');
 expect(snapshot.records).toHaveLength(1);
 expect(snapshot.records[0]).toMatchObject({systemId:'gobench:track-1:gpt6.2-astra-high-api-multi',modelId:'gpt-6.2-astra',unit:'elo',score:2493,
  evaluatedAt:'2026-11-29T12:00:00.000Z',conditions:{reasoningEffort:'High',ci95Low:2358,ci95High:2629,games:14}});
});

test('BullshitBench preserves system identity and uses reasoning from the model suffix when needed',()=>{
 const header='model,avg_score,org,reasoning,green_rate,answered_count\n';
 const manifest={generated_at_utc:'2026-11-19T09:21:36Z'};
 const snapshot=normalizeBullshitBench(header+'lab/model@reasoning=high,1.65,lab,,0.84,95\nlab/model@reasoning=none,0.42,lab,none,,\n',manifest,experimentalFetchedAt);
 expect(snapshot.records).toMatchObject([
  {systemId:'bullshitbench:v2:lab/model@reasoning=high',modelId:'lab/model',label:'model',score:1.65,
   conditions:{reasoningEffort:'high',greenRate:0.84,answered:95}},
  {systemId:'bullshitbench:v2:lab/model@reasoning=none',modelId:'lab/model',score:0.42,
   conditions:{reasoningEffort:'none',greenRate:null,answered:null}},
 ]);
 expect(()=>normalizeBullshitBench(header+'lab/model,,lab,none,0,0\n',manifest,experimentalFetchedAt)).toThrow();
});

test('LLM Chess keeps negative Elo and skips local quantizations and blank ratings',()=>{
 const header='Player,elo,elo_moe_95,total_games\n';
 const metadata={aliases:{'muse-ember-xhigh':'canonical'},models:{
  canonical:{mode_family:'Muse Ember',reasoning_level:'xhigh',date_released:'2026-10-01'},
  'muse-ember-max':{mode_family:'Muse Ember Max',reasoning_level:'default'},
  'qwen-max':{mode_family:'qwen-max',reasoning_level:'none'},
 }};
 const snapshot=normalizeLlmChess(header.trimEnd()+',min_game_date\nmuse-ember-xhigh,-823,88,64,2026-10-02\nmuse-ember-max,1210,80,30,\nqwen-max,-99,,,\nunknown-max,100,10,20,\nmuse-ember@bf16,280,20,40,\nTernary-Bonsai-2-27B-gguf:TQ1_0-high,403,20,40,\nnot-rated,,0,60,\n',experimentalFetchedAt,metadata);
 expect(snapshot.records).toMatchObject([
  {systemId:'llm-chess:refined:muse-ember-xhigh',modelId:'Muse Ember',label:'Muse Ember',unit:'elo',score:-823,firstGameAt:'2026-10-02',modelReleasedAt:'2026-10-01',evaluatedAt:null,
   conditions:{reasoningEffort:'xhigh',ci95Low:-911,ci95High:-735,games:64}},
  {systemId:'llm-chess:refined:muse-ember-max',modelId:'Muse Ember Max',label:'Muse Ember Max',conditions:{reasoningEffort:'default'}},
  {systemId:'llm-chess:refined:qwen-max',modelId:'qwen-max',label:'qwen-max',conditions:{reasoningEffort:'none',ci95Low:null,ci95High:null,games:null}},
  {systemId:'llm-chess:refined:unknown-max',modelId:'unknown-max',label:'unknown-max',conditions:{reasoningEffort:null}},
 ]);
 expect(()=>normalizeLlmChess(header+'invalid,unrated,0,60\n',experimentalFetchedAt)).toThrow();
});


test('publisher display metadata preserves release-specific labels, variants and disclosures',()=>{
 const live=liveBenchMetadata('const a={fable:{displayName:"Fable Max Effort",organization:"Anthropic",variants:[{rawName:"fable-high",displayName:"Fable High Effort"}]}},b={fable:{displayName:"Fable 2",organization:"Anthropic",effort:"xhigh"}};');
 expect(live.v1.get('fable-high')).toEqual({displayName:'Fable High Effort',effort:'High'});
 expect(live.v2.get('fable')).toEqual({displayName:'Fable 2',effort:'xhigh'});
 const onlyV1=liveBenchMetadata('const a={fable:{displayName:"Fable Max Effort",organization:"Anthropic"}};');
 expect(onlyV1.v1.get('fable')?.displayName).toBe('Fable Max Effort');
 expect(()=>onlyV1.v2).toThrow('LiveBench v2 display metadata changed');
 const post=postTrainBenchMetadata('const agentInfo={"fable-5.1":{name:"Fable 5.1",scaffold:"Claude Code",reasoningEffort:"Max",provenanceLabel:"mixed GPQA",provenanceNote:"Five cells use Opus 5."}};');
 const result=normalizePostTrainBench({resultsVersion:'v1.2',benchmarkKeys:['a'],benchmarkWeights:{a:1},aggregatedScores:{'fable-5.1':{avg:37.27,std:1.65,n:2}}},'a'.repeat(40),experimentalFetchedAt,post);
 expect(result.records[0]).toMatchObject({label:'Fable 5.1',conditions:{agent:'Claude Code',reasoningEffort:'Max',fallback:'mixed GPQA'},
  provenanceNote:'Five cells use Opus 5.'});
});

test('Vectara preserves hallucination direction and the other columns from HHEM-2.3',()=>{
 const readme=`<!-- LEADERBOARD_START -->
Last updated on November 30, 2026
|Model|Hallucination Rate|Factual Consistency Rate|Answer Rate|Average Summary Length (Words)|
|----|----:|----:|----:|----:|
|antgroup/finix_s1_32b|1.8 %|98.2 %|99.5 %|172.4|
<!-- LEADERBOARD_END -->
This leaderboard uses HHEM-2.3, Vectara's commercial hallucination evaluation model, to compute the LLM rankings.`;
 const result=normalizeVectara(readme,experimentalFetchedAt);
 expect(result).toMatchObject({benchmarkVersion:'HHEM-2.3',observedAt:'2026-11-30T00:00:00.000Z',records:[{
  systemId:'vectara-hallucination:HHEM-2.3:antgroup/finix_s1_32b',score:1.8,unit:'percent',higherIsBetter:false,
  extras:{factualConsistencyRatePercent:98.2,answerRatePercent:99.5,averageSummaryLengthWords:172.4},
 }]});
 expect(()=>normalizeVectara(readme.replace('HHEM-2.3','HHEM-3.0'),experimentalFetchedAt)).toThrow('judge changed');
 const row='|antgroup/finix_s1_32b|1.8 %|98.2 %|99.5 %|172.4|';
 expect(normalizeVectara(readme.replace(row,row+'\n |lab/indented|2.0 %|98.0 %|99.0 %|170|'),experimentalFetchedAt).records).toHaveLength(2);
 expect(()=>normalizeVectara(readme.replace(row,row+'\nlab/unframed|2.0 %|98.0 %|99.0 %|170|'),experimentalFetchedAt)).toThrow('Invalid Vectara result');
});

test('MathArena keeps per-problem cost, accuracy error and the real model name suffix Max',()=>{
 const header=['Rank','Model Name','Provider','Accuracy (± 95% CI)','Cost','Output Tokens','Input Tokens','Average Retries','Average Time','Open','Parameters','Active Parameters']
  .map(name=>name==='Cost'?'<th title="Cost in USD for one model run on one problem.">Cost</th>':'<th>'+name+'</th>').join('');
 const cells=['9','<a href="/models/qwen_qwen4_max">Qwen4 Max</a>','Qwen','47.14% ± 6.31%','$1.74','158854','9720729','0.00','87m 14s','❌','—','—'];
 const flagged=['1','<a href="/models/openai_gpt_62_sol">GPT-6.2 Sol (max) <span class="contamination-warning">⚠️</span></a>',
  'OpenAI','95.74% ± 5.77%','$0.60','42646','649986','0.00','9m 42s','❌','—','—'];
 const missing=['N/A','<a href="/models/anthropic_fable_52_max">Claude-Fable-5.2 (max)</a>','Anthropic','N/A','N/A','N/A','N/A','—','—','❌','—','—'];
 const row=(id:string,values:string[])=>'<tr class="model-row" data-config="'+id+'">'+values.map(value=>'<td>'+value+'</td>').join('')+'</tr>';
 const result=normalizeMathArena({table:'<table><thead><tr>'+header+'</tr></thead><tbody>'+
  row('qwen/qwen4_max',cells)+row('openai/gpt-62-sol',flagged)+row('anthropic/fable_52_max',missing)+'</tbody></table>'},'matharena-arxivmath',experimentalFetchedAt);
 expect(result.records).toEqual([expect.objectContaining({
  modelId:'qwen/qwen4_max',label:'Qwen4 Max',score:47.14,conditions:{},costUsdPerTask:1.74,uncertainty:{kind:'ci95',halfWidth:6.31},
  extras:{averageOutputTokens:158854,averageInputTokens:9720729,averageRetries:0,averageTimeSeconds:5234},
 }),expect.objectContaining({label:'GPT-6.2 Sol',conditions:{reasoningEffort:'max',possibleContamination:true}})]);
 // A row whose markup the parser no longer recognises must stop the refresh, not shorten the board.
 expect(()=>normalizeMathArena({table:'<table><thead><tr>'+header+'</tr></thead><tbody>'+row('qwen/qwen4_max',cells)+
  '<tr data-config="openai/gpt-62-sol" class="model-row">'+flagged.map(value=>'<td>'+value+'</td>').join('')+'</tr></tbody></table>'},'matharena-arxivmath',experimentalFetchedAt)).toThrow('row markup changed');
});

test('DeepSWE retains a configuration, confidence bounds, runs, pass@4 and mean cost',()=>{
 const result=normalizeDeepSwe({generated_at:'2026-09-22T06:27:15.860279+00:00',n_tasks_in_set:113,rows:[{
  model:'gpt-6-astra',harness:'mini-swe-agent',provider:'openai',reasoning_effort:'xhigh',config:'mini_swe_agent_gpt_6_astra_xhigh',
  pass_at_1:0.7411504424778761,pass_at_4:0.8053097345132744,ci_lo:0.7124964807371247,ci_hi:0.7698044042186275,
  n_runs:4,mean_cost_usd:4.429117203539823,mean_output_tokens:29557.327433628318,mean_agent_steps:28.754424778761063,
  n_attempted:452,n_tasks_attempted:113,
 }]},experimentalFetchedAt);
 expect(result).toMatchObject({benchmarkVersion:'v1.1',observedAt:'2026-09-22T06:27:15.860Z',records:[{
  systemId:'deepswe:v1.1:mini_swe_agent_gpt_6_astra_xhigh',score:0.7411504424778761,unit:'fraction',
  conditions:{harness:'mini-swe-agent',reasoningEffort:'xhigh'},
  uncertainty:{kind:'ci95',low:0.7124964807371247,high:0.7698044042186275},
  samples:{count:4,unit:'runs'},costUsdPerTask:4.429117203539823,
  extras:{passAt4Percent:80.53097345132744,meanOutputTokens:29557.327433628318,meanAgentSteps:28.754424778761063},
 }]});
});

test('Vals joins the model inventory to publisher labels and keeps stderr and cost per test',()=>{
 const result=normalizeValsBenchmark({metadata:{slug:'vibe-code-v1-1-1',benchmark_id:'vibe_code_bench_v1_1_1',version:'1.1.1',
  updated:'2026-12-08',archived:false,use_cost_per_test:true,total_models:1,models:['google/cobalt-c-high-1p00']},
  tasks:{overall:{'google/cobalt-c-high-1p00':{accuracy:80.228,stderr:3.248,cost_per_test:6.755234,
   provider:'Google',harness:'OpenHands',reasoning_effort:'xhigh',token_tasks_measured:50}}}},
 'vals-vibe-code',experimentalFetchedAt,new Map([['google/cobalt-c-high-1p00','Gemini 4 Neon']]));
 expect(result).toMatchObject({benchmarkVersion:'v1.1.1',observedAt:'2026-12-08T00:00:00.000Z',records:[{
  modelId:'google/cobalt-c-high-1p00',label:'Gemini 4 Neon',score:80.228,costUsdPerTask:6.755234,
  conditions:{harness:'OpenHands',reasoningEffort:'xhigh'},uncertainty:{kind:'stderr',halfWidth:3.248},
  extras:{tokenTasksMeasured:50},
 }]});
});

test('Arena uses the exported model identifier, score bounds, votes and publication date',()=>{
 const result=normalizeArena([{model_name:'Gemini 4 Carbon (High)',category:'overall',organization:'google',
  rating:1526.543936260111,rating_lower:1516.9230780950577,rating_upper:1536.1647944251642,
  vote_count:4255,leaderboard_publish_date:'2026-11-22'}],'lmarena-text',experimentalFetchedAt);
 expect(result).toMatchObject({benchmarkVersion:'style-controlled',observedAt:'2026-11-22T00:00:00.000Z',records:[{
  modelId:'Gemini 4 Carbon (High)',label:'Gemini 4 Carbon',score:1526.543936260111,unit:'elo',
  conditions:{reasoningEffort:'high'},uncertainty:{kind:'ci95',low:1516.9230780950577,high:1536.1647944251642},
  samples:{count:4255,unit:'votes'},
 }]});
});

test('Arena asks again after a timeout, and gives up at once on a refusal',async()=>{
 const row={model_name:'Gemini 4 Carbon (High)',category:'overall',organization:'google',license:'Proprietary',rating:1500,rating_lower:1490,rating_upper:1510,
  variance:1,rank:1,vote_count:4255,leaderboard_publish_date:'2026-11-22'};
 const run=async(answers:Array<()=>Response>)=>{
  let calls=0;
  const result=await collectDirectBenchmarks({sources:['lmarena-text'],now:()=>experimentalFetchedAt,fetchImpl:async()=>answers[calls++]()});
  return{calls,result:JSON.stringify(result)};
 };
 const timeout=()=>{throw new DOMException('The operation timed out.','TimeoutError');};
 const page=()=>Response.json({partial:false,num_rows_total:1,rows:[{row,truncated_cells:[]}]});
 const late=await run([timeout,page]);
 expect(late.calls).toBe(2);expect(late.result).toContain('Gemini 4 Carbon (High)');
 expect((await run([timeout,timeout,timeout])).calls).toBe(3);
 const refused=await run([()=>new Response('',{status:403})]);
 expect(refused.calls).toBe(1);expect(refused.result).toContain('403');
});
test('Arena drops a name the publisher lists twice and keeps the rest of the board',()=>{
 const row=(model_name:string,rating:number)=>({model_name,category:'overall',organization:'lab',rating,
  rating_lower:rating-5,rating_upper:rating+5,vote_count:100,leaderboard_publish_date:'2026-12-20'});
 const result=normalizeArena([row('Twice',1435),row('Once',1500),row('Twice',1430)],'lmarena-text',experimentalFetchedAt);
 expect(result.records.map((record:{modelId:string})=>record.modelId)).toEqual(['Once']);
 const doubled=Array.from({length:6},(_,index)=>[row('M'+index,1400),row('M'+index,1401)]).flat();
 expect(()=>normalizeArena(doubled,'lmarena-text',experimentalFetchedAt)).toThrow('more than once');
});

test('PostTrainBench v1.3 is read under its own version',()=>{
 const result=normalizePostTrainBench({resultsVersion:'v1.3',benchmarkKeys:['a'],benchmarkWeights:{a:1},aggregatedScores:{'fable-5.1':{avg:42.64,std:.79,n:2}}},'a'.repeat(40),'2026-12-23T00:00:00Z');
 expect(result.benchmarkVersion).toBe('v1.3');
 expect(result.sourceUrl).toEndWith('/scores-v1.3.json');
 expect(result.records[0]).toMatchObject({systemId:'posttrainbench:v1.3:fable-5.1',benchmarkVersion:'v1.3',score:42.64});
});
