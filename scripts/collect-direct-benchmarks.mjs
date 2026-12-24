import {appendFile,mkdir,readFile,writeFile,rename} from 'node:fs/promises';
import path from 'node:path';
import {validatePublisherSnapshot} from '../src/lib/publisher-evidence.ts';
import {pathToFileURL} from 'node:url';
import {normalizeLiveBench,normalizeLiveBenchV2,latestLiveBenchV2Release,LIVEBENCH_SITE,LIVEBENCH_V1_FINAL_RELEASE,liveBenchV1TableUrl,liveBenchV1CategoriesUrl,liveBenchV2TableUrl,liveBenchV2CategoriesUrl,normalizeWeirdML,normalizePostTrainBench,normalizeOSWorld,normalizeBlueprintBench,normalizeApexAgents,normalizeGdpPdf,normalizeTerminalBench,TERMINAL_BENCH_URL,publisherContentHash} from './direct-benchmarks.mjs';
import {normalizeGoBench,GOBENCH_URL,normalizeBullshitBench,BULLSHITBENCH_CSV,BULLSHITBENCH_MANIFEST,normalizeLlmChess,liveBenchMetadata,postTrainBenchMetadata} from './direct-benchmarks.mjs';

import {normalizeVectara,VECTARA_README,normalizeMathArena,MATHARENA_SITE,MATHARENA_BOARDS,normalizeDeepSwe,DEEPSWE_SITE,DEEPSWE_VERSION} from './direct-benchmarks.mjs';

import {normalizeArena,ARENA_BOARDS,normalizeValsBenchmark,VALS_BENCHMARKS} from './direct-benchmarks.mjs';

const SOURCE_KEYS=['livebench','livebench-v2','weirdml','posttrainbench','osworld','proofbench','blueprint-bench','apex-agents','gdp-pdf','terminal-bench','gobench','bullshitbench','llm-chess','vectara-hallucination',...Object.keys(MATHARENA_BOARDS),'deepswe',...Object.keys(ARENA_BOARDS),'vals-vibe-code','vals-finance-agent'];
/** Public, unauthenticated reads only; each failed source retains its prior artifact. */
export async function collectDirectBenchmarks({fetchImpl=(input,init)=>globalThis.fetch(input,init),now=()=>new Date().toISOString(),sources=SOURCE_KEYS}={}){
 if(!Array.isArray(sources)||!sources.length||sources.some(source=>!SOURCE_KEYS.includes(source)))throw new Error('Unknown direct benchmark source');
 const fetchedAt=now();
 const read=async(url,json=true,init={})=>{
  const response=await fetchImpl(url,{...init,headers:{Accept:json?'application/json':'text/plain',...init.headers},signal:AbortSignal.timeout(30000)});
  if(!response.ok)throw new Error('Publisher fetch failed ('+response.status+')');
  if(Number(response.headers.get('content-length'))>32*1024*1024)throw new Error('Publisher response exceeds size limit');
  const body=await response.text();
  if(Buffer.byteLength(body)>32*1024*1024)throw new Error('Publisher response exceeds size limit');
  return json?JSON.parse(body):body;
 };
 /** The dataset server loads a table before its first filtered answer, often for longer than one read may wait. Asking again finds it loaded. */
 const readAfterLoad=async(url,tries=3)=>{
  for(let attempt=1;;attempt+=1){
   try{return await read(url);}catch(error){if(attempt>=tries||error?.name!=='TimeoutError')throw error;}
  }
 };
 const github=async repo=>{
  const ref=await read('https://api.github.com/repos/'+repo+'/git/ref/heads/main');
  const sha=ref?.object?.sha;if(!/^[a-f0-9]{40}$/.test(sha??''))throw new Error('Invalid publisher commit');
  return {sha,raw:file=>'https://raw.githubusercontent.com/'+repo+'/'+sha+'/'+file,
   contents:file=>'https://api.github.com/repos/'+repo+'/contents/'+file+'?ref='+sha};
 };
 let liveBenchScript;
 const readLiveBenchScript=()=>liveBenchScript??=(async()=>{
  const page=await read(LIVEBENCH_SITE,false);
  const script=page.match(/<script[^>]+src="\.?\/?(static\/js\/main\.[a-f0-9]+\.js)"/)?.[1];
  if(!script)throw new Error('LiveBench site script not found');
  return read(LIVEBENCH_SITE+script,false);
 })();
 let liveBenchModels;
 const readLiveBenchModels=()=>liveBenchModels??=readLiveBenchScript().then(liveBenchMetadata);
 const vals=async source=>{
  const {slug,id,version}=VALS_BENCHMARKS[source];
  const origin='https://www.vals.ai';
  const page=await read(origin+'/benchmarks/'+slug,false);
  const current=page.match(/&quot;versions&quot;:\[1,\[\[0,\{&quot;label&quot;:\[0,&quot;([^&]+)&quot;\],&quot;slug&quot;:\[0,&quot;([^&]+)&quot;\]/);
  const asset=page.match(/&quot;benchmarkViewUrl&quot;:\[0,&quot;(\/_astro\/benchmark_view_[\w.-]+\.json)&quot;\]/)?.[1];
  if(current?.[1]!=='v'+version||current[2]!==slug||!asset?.startsWith('/_astro/benchmark_view_'+id+'.')){
   throw new Error('Vals leaderboard release changed; review before updating: '+slug);
  }
  const payload=await read(origin+asset);
  if(source==='proofbench')return normalizeValsBenchmark(payload,source,fetchedAt);

  // The page's benchmark inventory references the publisher's model catalog by ID.
  const loader=page.match(/component-url="(\/_astro\/BenchmarkViewLoader\.[\w-]+\.js)/)?.[1];
  if(!loader)throw new Error('Vals benchmark loader changed');
  const view=(await read(origin+loader,false)).match(/from"\.\/(BenchmarkView\.[\w-]+\.js)/)?.[1];
  if(!view)throw new Error('Vals benchmark view changed');
  const catalog=(await read(origin+'/_astro/'+view,false)).match(/from"\.\/(constants\.[\w-]+\.js)/)?.[1];
  if(!catalog)throw new Error('Vals model catalog link changed');
  const labels=new Map();
  const inventory=new Set(payload?.metadata?.models);
  for(const match of (await read(origin+'/_astro/'+catalog,false)).matchAll(/"([^"]+)":\{[^{}]{0,350}?\blabel:\x60([^\x60]+)\x60/g)){
   const [,id,label]=match;
   if(!inventory.has(id))continue;
   if(labels.has(id))throw new Error('Duplicate Vals model in catalog: '+id);
   labels.set(id,label);
  }
  return normalizeValsBenchmark(payload,source,fetchedAt,labels);
 };
 const arena=async source=>{
  const {config}=ARENA_BOARDS[source],rows=[];
  let total;
  for(let offset=0;total===undefined||offset<total;offset+=100){
   const url=new URL('https://datasets-server.huggingface.co/filter');
   url.search=new URLSearchParams({dataset:'lmarena-ai/leaderboard-dataset',config,split:'latest',
    where:`"category" = 'overall'`,offset:String(offset),length:'100'}).toString().replaceAll('+','%20');
   const page=await readAfterLoad(url);
   total??=page.num_rows_total;
   if(page.partial!==false||!Number.isSafeInteger(total)||total<=0||total>5000||page.num_rows_total!==total||
    !Array.isArray(page.rows)||page.rows.length!==Math.min(100,total-offset)||page.rows.some(row=>row.truncated_cells?.length!==0)){
    throw new Error('Incomplete Arena overall result set: '+config);
   }
   rows.push(...page.rows.map(item=>item.row));
  }
  return normalizeArena(rows,source,fetchedAt);
 };
 let mathArenaPage;
 const mathArena=async source=>{
  const board=MATHARENA_BOARDS[source];
  mathArenaPage??=read(MATHARENA_SITE,false);
  const page=await mathArenaPage;
  if(!page.includes('data-competition-id="'+board+'"'))throw new Error('MathArena overall board changed; review before updating');
  return normalizeMathArena(await read(MATHARENA_SITE+'competition_tables/'+board),source,fetchedAt);
 };
 const collectors={
  // v1 is frozen upstream. Its files moved from the publisher's GitHub repository to its site.
  livebench:async()=>{
   const version=LIVEBENCH_V1_FINAL_RELEASE;
   const [csv,categories,models]=await Promise.all([read(liveBenchV1TableUrl(version),false),read(liveBenchV1CategoriesUrl(version)),readLiveBenchModels()]);
   return normalizeLiveBench({version,categories,csv,fetchedAt,metadata:models.v1});
  },
  // The site has no release index, so the newest 2.0 release is read from the list in its own script.
  'livebench-v2':async()=>{
   const release=latestLiveBenchV2Release(await readLiveBenchScript());
   const [csv,categories,models]=await Promise.all([read(liveBenchV2TableUrl(release),false),read(liveBenchV2CategoriesUrl(release)),readLiveBenchModels()]);
   return normalizeLiveBenchV2({release,categories,csv,fetchedAt,metadata:models.v2});
  },
  'terminal-bench':async()=>{
   const html=await read(TERMINAL_BENCH_URL,false),flights=[];
   for(const match of html.matchAll(/<script>self\.__next_f\.push\((\[[\s\S]*?\])\)<\/script>/g)){
    try{
     const block=JSON.parse(match[1]);
     if(block[0]===1&&typeof block[1]==='string')flights.push(block[1]);
    }catch{/* Other bootstrap records are not leaderboard data. */}
   }

   // Flight transport chunks may split records. Read the view's JSON without
   // evaluating Flight or requesting the publisher's client assets.
   const lines=flights.join('').split('\n');
   const modules=new Set();
   for(const line of lines){
    const match=line.match(/^([a-f0-9]+):I(\[.*\])$/);
    if(match&&JSON.parse(match[2])[2]==='LeaderboardView')modules.add('$L'+match[1]);
   }
   const views=[];
   for(const line of lines){
    const match=line.match(/^[a-f0-9]+:(\["\$","\$L[a-f0-9]+",.*\])$/);
    if(!match)continue;
    const [,module,,props]=JSON.parse(match[1]);
    if(modules.has(module))views.push(props);
   }
   if(views.length!==1)throw new Error('Terminal-Bench public page schema changed');
   return normalizeTerminalBench(views[0],fetchedAt);
  },
  'gdp-pdf':async()=>normalizeGdpPdf(await read('https://surgehq.ai/benchmarks/gdp-pdf',false),fetchedAt),
  'apex-agents':async()=>normalizeApexAgents(await read('https://www.mercor.com/apex/apex-agents-leaderboard/?pass=pass-1',false),fetchedAt),
  proofbench:()=>vals('proofbench'),
  'vals-vibe-code':()=>vals('vals-vibe-code'),
  'vals-finance-agent':()=>vals('vals-finance-agent'),
  'lmarena-text':()=>arena('lmarena-text'),
  'lmarena-vision':()=>arena('lmarena-vision'),
  'blueprint-bench':async()=>normalizeBlueprintBench(await read('https://andonlabs.com/evals/blueprint-bench-2',false),fetchedAt),
  osworld:async()=>normalizeOSWorld(await read('https://osworld-v2.xlang.ai/static/data/leaderboard/official-results.json'),fetchedAt),
  weirdml:async()=>normalizeWeirdML(await read('https://htihle.github.io/assets/data/weirdml_v3.json'),fetchedAt),
  posttrainbench:async()=>{
   const repo=await github('aisa-group/posttrainbench-website'),files=await read(repo.contents(''));
   if(!Array.isArray(files))throw new Error('Invalid PostTrainBench release listing');
   const releases=files.map(file=>file.name).filter(name=>/^scores-v\d+\.\d+\.json$/.test(name)).sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}));
   const latest=releases.at(-1);if(!latest)throw new Error('No PostTrainBench release');
   const [scores,config]=await Promise.all([read(repo.raw(latest)),read(repo.raw('config.js'),false)]);
   return normalizePostTrainBench(scores,repo.sha,fetchedAt,postTrainBenchMetadata(config));
  },
  gobench:async()=>normalizeGoBench(await read(GOBENCH_URL),fetchedAt),
  bullshitbench:async()=>{
   const [csv,manifest]=await Promise.all([read(BULLSHITBENCH_CSV,false),read(BULLSHITBENCH_MANIFEST)]);
   return normalizeBullshitBench(csv,manifest,fetchedAt);
  },
  'llm-chess':async()=>{
   const repo=await github('maxim-saplin/llm_chess');
   const [csv,script]=await Promise.all([read(repo.raw('data/elo_refined.csv'),false),read(repo.raw('docs/model_metadata.js'),false)]);
   const match=script.match(/^\s*const modelMetadata\s*=\s*(\{[\s\S]*\});\s*$/);
   const metadata=match?JSON.parse(match[1]):null;
   if(!metadata?.models||!metadata.aliases)throw new Error('LLM Chess model metadata changed');
   return normalizeLlmChess(csv,fetchedAt,metadata);
  },
  'vectara-hallucination':async()=>normalizeVectara(await read(VECTARA_README,false),fetchedAt),
  'matharena-arxivmath':()=>mathArena('matharena-arxivmath'),
  'matharena-brokenarxiv':()=>mathArena('matharena-brokenarxiv'),
  deepswe:async()=>{
   const page=await read(DEEPSWE_SITE,false);
   const paths=[...new Set(page.match(/\/artifacts\/v[\d.]+\/leaderboard-live\.json/g)??[])];
   if(paths.length!==1||paths[0]!=='/artifacts/'+DEEPSWE_VERSION+'/leaderboard-live.json')throw new Error('DeepSWE leaderboard version changed; review before updating');
   return normalizeDeepSwe(await read(new URL(paths[0],DEEPSWE_SITE)),fetchedAt);
  },
 };
 return Promise.all([...new Set(sources)].map(async source=>{
  // A snapshot the build would reject is a failed source, so its last good file is kept.
  try{const snapshot=await collectors[source]();validatePublisherSnapshot(snapshot,source);return {source,status:'ready',snapshot,contentHash:publisherContentHash(snapshot)};}
  catch(error){return {source,status:'unavailable',error:error instanceof Error?error.message:'Publisher unavailable'};}
 }));
}
export async function writeDirectArtifacts(results,directory){
 await mkdir(directory,{recursive:true});
 for(const result of results){
  if(result.status!=='ready')continue;
  if(!SOURCE_KEYS.includes(result.source))throw new Error('Unknown artifact source');
  const target=path.join(directory,result.source+'.json'),temporary=target+'.tmp';
  await writeFile(temporary,JSON.stringify(result.snapshot)+'\n');await rename(temporary,target);
 }
}

/** Healthy feeds may advance only when every failed feed has a validated last-good artifact. */
export async function retainFailedArtifacts(results,directory,attemptedAt=new Date().toISOString()){
 return Promise.all(results.map(async result=>{
  if(result.status==='ready')return result;
  if(!SOURCE_KEYS.includes(result.source))throw new Error('Unknown retained source');
  const target=path.join(directory,result.source+'.json');
  const previous=validatePublisherSnapshot(JSON.parse(await readFile(target,'utf8')),result.source);
  const snapshot={...previous,refreshStatus:'failed',lastAttemptAt:attemptedAt};
  await writeFile(target+'.tmp',JSON.stringify(snapshot)+'\n');await rename(target+'.tmp',target);
  return {...result,status:'retained',snapshot};
 }));
}

/** Collect every source, save what succeeded, and mark each failure on its last good artifact. */
export async function refreshDirectArtifacts(directory,options){
 const results=await collectDirectBenchmarks(options);
 await writeDirectArtifacts(results,directory);
 return retainFailedArtifacts(results,directory);
}

const PUBLISHER_FAILURE_ALERT_HOURS=48;

/** A Markdown table of the refresh results, and whether any source has failed for more than 48 hours. */
export function summarizeDirectRefresh(results){
 let alert=false;
 const lines=['## Benchmark source refresh','','| Source | Result | Reason | Last good fetch (UTC) |','| --- | --- | --- | --- |'];
 for(const {source,status,error,snapshot} of results){
  const failed=status==='retained';
  if(failed&&Date.parse(snapshot.lastAttemptAt)-Date.parse(snapshot.fetchedAt)>PUBLISHER_FAILURE_ALERT_HOURS*60*60*1000)alert=true;
  const reason=(error??'').replace(/\s+/g,' ').trim().replaceAll('&','&amp;').replaceAll('<','&lt;')
   .replaceAll('>','&gt;').replaceAll('|','\\|');
  lines.push(`| ${source} | ${failed?'failed and kept':'refreshed'} | ${reason} | ${snapshot.fetchedAt} |`);
 }
 return {alert,markdown:lines.join('\n')+'\n'};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const args=process.argv.slice(2);
 if(args.length!==2||args[0]!=='--output-directory')throw new Error('Usage: collect-direct-benchmarks --output-directory <directory>');
 const results=await refreshDirectArtifacts(args[1]);
 console.log(JSON.stringify(results.map(result=>({source:result.source,status:result.status,
  records:result.snapshot?.records.length,version:result.snapshot?.benchmarkVersion,error:result.error,contentHash:result.contentHash})),null,2));
 if(process.env.GITHUB_STEP_SUMMARY){
  const {alert,markdown}=summarizeDirectRefresh(results);
  await appendFile(process.env.GITHUB_STEP_SUMMARY,markdown);
  if(process.env.GITHUB_OUTPUT)await appendFile(process.env.GITHUB_OUTPUT,`failure_alert=${alert}\n`);
 }
 if(results.some(result=>result.status==='retained'))console.warn('One or more publisher refreshes failed; validated dated evidence was retained.');
}
