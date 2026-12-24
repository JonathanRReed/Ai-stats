import {readFile} from 'node:fs/promises';
import path from 'node:path';
import type {ExplorerModel} from './compare-series';
import type {EpochBenchmark,EpochBenchmarkRun} from './supabase';
import {EXPERIMENTAL_SOURCES} from './experimental-sources';
import {publisherSettings,type RunMeasurements,type PublisherRunDates} from './epoch-observations';

export const PUBLISHER_NAMES:Record<string,string>={livebench:'LiveBench v1','livebench-v2':'LiveBench 2.0',weirdml:'WeirdML',posttrainbench:'PostTrainBench','terminal-bench':'Terminal-Bench',osworld:'OSWorld',proofbench:'ProofBench','blueprint-bench':'Blueprint-Bench','apex-agents':'APEX-Agents','gdp-pdf':'GDP.pdf',gobench:'GoBench',bullshitbench:'BullshitBench','llm-chess':'LLM Chess',
 'vectara-hallucination':'Vectara Hallucination Leaderboard','matharena-arxivmath':'MathArena ArXivMath',
 'matharena-brokenarxiv':'MathArena BrokenArXiv',deepswe:'DeepSWE',
 'lmarena-text':'LMArena Text','lmarena-vision':'LMArena Vision','vals-vibe-code':'Vals AI Vibe Code Bench','vals-finance-agent':'Vals AI Finance Agent'};
export {EXPERIMENTAL_SOURCES};
const UNITS=['percent','fraction','points','elo'];
const SCALES:Record<string,[PublisherRecord['unit'],max?:number]>={
 livebench:['points',100],'livebench-v2':['points',100],weirdml:['fraction',1],posttrainbench:['percent',100],
 'terminal-bench':['percent',100],osworld:['percent',100],proofbench:['percent',100],'blueprint-bench':['points',1],
 'apex-agents':['percent',100],'gdp-pdf':['percent',100],gobench:['elo'],bullshitbench:['points',2],'llm-chess':['elo'],
 'vectara-hallucination':['percent',100],'matharena-arxivmath':['percent',100],'matharena-brokenarxiv':['percent',100],
 deepswe:['fraction',1],'lmarena-text':['elo'],'lmarena-vision':['elo'],'vals-vibe-code':['percent',100],'vals-finance-agent':['percent',100],
};
const EXPERIMENTAL_PROVIDER_NAMES:Record<string,string>={
 ai21:'AI21 Labs',anthropic:'Anthropic','arcee-ai':'Arcee AI',baidu:'Baidu','bytedance-seed':'ByteDance Seed',
 deepseek:'DeepSeek',google:'Google',meta:'Meta',minimax:'MiniMax',mistralai:'Mistral',moonshotai:'Kimi',
 nvidia:'NVIDIA',openai:'OpenAI','prime-intellect':'Prime Intellect',qwen:'Alibaba',stepfun:'StepFun',
 tencent:'Tencent',xai:'SpaceXAI','x-ai':'SpaceXAI',xiaomi:'Xiaomi','z-ai':'Z.ai',
};
export type PublisherRecord=RunMeasurements & Omit<PublisherRunDates,'publisherUpdatedDate'> & {
 modelReleasedAt?:string;stderr?:number|null;interval?:[number,number]|null;runs?:number|null;standardDeviation?:number|null;
 confidence95HalfWidth?:number|null;reportedError?:number|null;totalCostUsd?:number|null;totalTokens?:number|null;
 systemId:string;modelId:string;label:string;provider?:string;benchmarkSlug:string;benchmarkVersion:string;metric:string;unit:'percent'|'fraction'|'points'|'elo';score:number;higherIsBetter:boolean;conditions:Record<string,unknown>;evaluatedAt:string|null;sourceUrl:string};
export type PublisherSnapshot={schemaVersion:1;sourceKey:string;fetchedAt:string;observedAt:string|null;publisherUpdatedDate?:string|null;benchmarkVersion:string;sourceUrl:string;refreshMode?:string;refreshStatus?:'failed';lastAttemptAt?:string;records:PublisherRecord[]};
const object=(value:unknown):value is Record<string,unknown>=>Boolean(value)&&typeof value==='object'&&!Array.isArray(value);
const text=(value:unknown):value is string=>typeof value==='string'&&value.trim().length>0&&value.length<4096;
const finite=(value:unknown):value is number=>typeof value==='number'&&Number.isFinite(value);
const nonnegative=(value:unknown):value is number=>finite(value)&&value>=0;
const positiveInt=(value:unknown):value is number=>finite(value)&&Number.isSafeInteger(value)&&value>0;
const date=(value:unknown)=>typeof value==='string'&&Number.isFinite(Date.parse(value));
const url=(value:unknown)=>{if(!text(value))return false;try{const parsed=new URL(value);return parsed.protocol==='https:'&&!parsed.username&&!parsed.password;}catch{return false;}};
export function validatePublisherSnapshot(value:unknown,sourceKey:string):PublisherSnapshot{
 if(!object(value)||!Object.hasOwn(PUBLISHER_NAMES,sourceKey)||value.schemaVersion!==1||value.sourceKey!==sourceKey||
 !date(value.fetchedAt)||(value.refreshStatus!==undefined&&value.refreshStatus!=='failed')||(value.lastAttemptAt!==undefined&&!date(value.lastAttemptAt))||!(value.observedAt===null||date(value.observedAt))||!text(value.benchmarkVersion)||!url(value.sourceUrl)||
 (value.publisherUpdatedDate!=null&&!date(value.publisherUpdatedDate))||!Array.isArray(value.records)||!value.records.length||value.records.length>5000)throw new Error('Invalid publisher snapshot');
 const ids=new Set<string>();
 const scale=Object.hasOwn(SCALES,sourceKey)?SCALES[sourceKey]:undefined;
 for(const row of value.records){
  if(!object(row)||!text(row.systemId)||ids.has(row.systemId)||!text(row.modelId)||!text(row.label)||!text(row.benchmarkSlug)||
  row.benchmarkVersion!==value.benchmarkVersion||!text(row.metric)||!UNITS.includes(row.unit as string)||
  (scale&&row.unit!==scale[0])||!finite(row.score)||(row.unit!=='elo'&&(row.score<0||row.score>(scale?.[1]??(row.unit==='fraction'?1:100))))||
  typeof row.higherIsBetter!=='boolean'||!object(row.conditions)||!(row.evaluatedAt===null||date(row.evaluatedAt))||!url(row.sourceUrl))throw new Error('Invalid publisher observation');
  const {uncertainty,samples,costUsdPerTask,costUsdTotal,extras}=row;
  if((uncertainty!==undefined&&(!object(uncertainty)||typeof uncertainty.kind!=='string'||!['ci95','stderr','sd'].includes(uncertainty.kind)||
    (uncertainty.low!==undefined&&!finite(uncertainty.low))||(uncertainty.high!==undefined&&!finite(uncertainty.high))||
    (finite(uncertainty.low)&&finite(uncertainty.high)&&uncertainty.low>uncertainty.high)||
    (uncertainty.halfWidth!==undefined&&!nonnegative(uncertainty.halfWidth))||
    (uncertainty.low===undefined&&uncertainty.high===undefined&&uncertainty.halfWidth===undefined)))||
   (samples!==undefined&&(!object(samples)||!positiveInt(samples.count)||!text(samples.unit)))||
   (costUsdPerTask!==undefined&&!nonnegative(costUsdPerTask))||(costUsdTotal!==undefined&&!nonnegative(costUsdTotal))||
   (extras!==undefined&&(!object(extras)||!Object.values(extras).every(finite)))||
   [row.modelReleasedAt,row.firstGameAt,row.submittedAt].some(value=>value!==undefined&&!date(value)))throw new Error('Invalid publisher measurements');
  ids.add(row.systemId);
 }
 const snapshot=value as PublisherSnapshot;
 return snapshot.observedAt===null&&snapshot.publisherUpdatedDate?{...snapshot,observedAt:snapshot.publisherUpdatedDate}:snapshot;
}

function legacyMeasurements(source:string,row:PublisherRecord):RunMeasurements {
 const {conditions:c}=row;
 const spread=(kind:'ci95'|'stderr'|'sd',halfWidth:unknown)=>nonnegative(halfWidth)?{kind,halfWidth}:undefined;
 const bounds=(low:unknown,high:unknown)=>finite(low)&&finite(high)&&low<=high?{kind:'ci95' as const,low,high}:undefined;
 const samples=(count:unknown,unit:string)=>positiveInt(count)?{count,unit}:undefined;
 switch(source){
  // Vals labels stderr as standard error, including zero for perfect scores.
  case 'proofbench':return {uncertainty:spread('stderr',row.stderr)};
  // WeirdML pools run variance for its approximate 95% interval.
  case 'weirdml':return {uncertainty:bounds(row.interval?.[0],row.interval?.[1]),samples:samples(row.runs,'runs')};
  // Harbor reports a 95% accuracy margin, trial count, and total cost and tokens across the submission.
  case 'terminal-bench':return {uncertainty:spread('ci95',row.confidence95HalfWidth),samples:samples(c.trials,'trials'),
   costUsdTotal:nonnegative(row.totalCostUsd)?row.totalCostUsd:undefined,extras:nonnegative(row.totalTokens)?{totalTokens:row.totalTokens}:undefined};
  // Mercor shows the Pass@1 error as a 95% margin and provides n_samples.
  case 'apex-agents':return {uncertainty:spread('ci95',row.reportedError),samples:samples(c.samples,'samples')};
  // PostTrainBench reports the standard deviation across runs of its weighted aggregate.
  case 'posttrainbench':return {uncertainty:spread('sd',row.standardDeviation),samples:samples(row.runs,'runs')};
  // GoBench counts scored games and prices moves, while LLM Chess counts rated games.
  case 'gobench':
  case 'llm-chess':return {uncertainty:bounds(c.ci95Low,c.ci95High),samples:samples(c.games,'games'),
   extras:source==='gobench'&&nonnegative(c.costUsdPerMove)?{costUsdPerMove:c.costUsdPerMove}:undefined};
  // BullshitBench's CSV counts answers and divides clear pushbacks by all attempts, including refusals.
  case 'bullshitbench':return {samples:samples(c.answered,'answers'),
   extras:nonnegative(c.greenRate)?{clearPushbackShareOfAttempts:c.greenRate}:undefined};
  default:return {};
 }
}
export function adaptPublisherEvidence(input:PublisherSnapshot[]){
 const models:ExplorerModel[]=[],benchmarks:EpochBenchmark[]=[],runs:EpochBenchmarkRun[]=[],snapshots:PublisherSnapshot[]=[];
 for(const raw of input){
  const snapshot=validatePublisherSnapshot(raw,raw.sourceKey),sourceName=PUBLISHER_NAMES[snapshot.sourceKey];
  snapshots.push(snapshot);
  const experimental=EXPERIMENTAL_SOURCES.has(snapshot.sourceKey);
  const slug='publisher_'+snapshot.sourceKey.replaceAll('-','_')+'_'+snapshot.benchmarkVersion.replace(/[^a-zA-Z0-9]+/g,'_').toLowerCase();
  benchmarks.push({id:slug,slug,name:sourceName+' '+snapshot.benchmarkVersion,description:null,source:sourceName,
   metadata:{source_key:snapshot.sourceKey,source_url:snapshot.sourceUrl,version:snapshot.benchmarkVersion,collection_method:snapshot.refreshMode??'automatic',experimental}});
  for(const row of snapshot.records){
   const conditions=Object.fromEntries(Object.entries(publisherSettings(row.conditions,snapshot.sourceKey)??{}).filter(([,value])=>typeof value==='string'||typeof value==='boolean'||typeof value==='number'&&Number.isFinite(value))) as Record<string,string|number|boolean>;
   const legacy=legacyMeasurements(snapshot.sourceKey,row);
   const uncertainty=row.uncertainty??legacy.uncertainty;
   const extras=row.extras?{...legacy.extras,...row.extras}:legacy.extras;
   const effort=typeof conditions.reasoningEffort==='string'?conditions.reasoningEffort:null;
   const details=[typeof conditions.agent==='string'?conditions.agent:null,effort&&!row.label.toLowerCase().includes(effort.toLowerCase())?effort:null].filter(Boolean).join(' · ');
   const provider=experimental&&row.provider&&Object.hasOwn(EXPERIMENTAL_PROVIDER_NAMES,row.provider)
    ?EXPERIMENTAL_PROVIDER_NAMES[row.provider]:row.provider;
   models.push({id:'publisher:'+row.systemId,source:'publisher',sourceModelId:row.systemId,name:row.label+(details?' · '+details:''),family:row.label,
    provider:provider??(row.modelId.includes('/')?row.modelId.split('/')[0]:'Unknown'),reasoning:effort?effort.toLowerCase().replace(/^(?:extra|x)[ -]?high$/,'xhigh'):'unknown',current:true,
    observedAt:row.evaluatedAt,fetchedAt:snapshot.fetchedAt,sourceUrl:row.sourceUrl});
   runs.push({id:row.systemId,model_version:row.systemId,benchmark_id:slug,benchmark_slug:slug,benchmark_name:sourceName+' '+snapshot.benchmarkVersion,
    benchmark_version:snapshot.benchmarkVersion,score:row.score,score_metric:row.metric,score_unit:row.unit==='fraction'||row.unit==='percent'?row.unit:'native',
    conditions:Object.keys(conditions).length?conditions:null,evaluation_date:row.evaluatedAt,release_date:row.modelReleasedAt??null,
    firstGameAt:row.firstGameAt,submittedAt:row.submittedAt,publisherUpdatedDate:snapshot.publisherUpdatedDate??undefined,
    organization:provider??null,country:null,stderr:uncertainty?.kind==='stderr'?uncertainty.halfWidth??null:null,
    uncertainty,samples:row.samples??legacy.samples,costUsdPerTask:row.costUsdPerTask,costUsdTotal:row.costUsdTotal??legacy.costUsdTotal,extras,
    source_name:sourceName,source_link:row.sourceUrl,source_key:snapshot.sourceKey,source_fetched_at:snapshot.fetchedAt,higher_is_better:row.higherIsBetter});
  }
 }
 return {models,benchmarks,runs,snapshots};
}
let cached:ReturnType<typeof load>|undefined;
async function load(){
 const snapshots:PublisherSnapshot[]=[];
 for(const source of Object.keys(PUBLISHER_NAMES)){
  try{snapshots.push(validatePublisherSnapshot(JSON.parse(await readFile(path.join(process.cwd(),'public/data/publisher-benchmarks',source+'.json'),'utf8')),source));}
  catch{throw new Error('Required publisher snapshot unavailable: '+source);}
 }
 return adaptPublisherEvidence(snapshots);
}
export const getPublisherEvidence=()=>cached??=load().catch(error=>{cached=undefined;throw error;});
