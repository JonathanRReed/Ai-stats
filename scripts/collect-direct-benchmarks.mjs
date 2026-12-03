import {mkdir,readFile,writeFile,rename} from 'node:fs/promises';
import path from 'node:path';
import {validatePublisherSnapshot} from '../src/lib/publisher-evidence.ts';
import {pathToFileURL} from 'node:url';
import {normalizeLiveBench,normalizeLiveBenchV2,latestLiveBenchV2Release,LIVEBENCH_SITE,LIVEBENCH_V1_FINAL_RELEASE,liveBenchV1TableUrl,liveBenchV1CategoriesUrl,liveBenchV2TableUrl,liveBenchV2CategoriesUrl,normalizeWeirdML,normalizePostTrainBench,normalizeOSWorld,normalizeProofBench,normalizeBlueprintBench,normalizeApexAgents,normalizeGdpPdf,normalizeTerminalBench,TERMINAL_BENCH_URL,publisherContentHash} from './direct-benchmarks.mjs';

const SOURCE_KEYS=['livebench','livebench-v2','weirdml','posttrainbench','osworld','proofbench','blueprint-bench','apex-agents','gdp-pdf','terminal-bench'];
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
 const github=async repo=>{
  const ref=await read('https://api.github.com/repos/'+repo+'/git/ref/heads/main');
  const sha=ref?.object?.sha;if(!/^[a-f0-9]{40}$/.test(sha??''))throw new Error('Invalid publisher commit');
  return {sha,raw:file=>'https://raw.githubusercontent.com/'+repo+'/'+sha+'/'+file,
   contents:file=>'https://api.github.com/repos/'+repo+'/contents/'+file+'?ref='+sha};
 };
 const collectors={
  // v1 is frozen upstream. Its files moved from the publisher's GitHub repository to its site.
  livebench:async()=>{
   const version=LIVEBENCH_V1_FINAL_RELEASE;
   const [csv,categories]=await Promise.all([read(liveBenchV1TableUrl(version),false),read(liveBenchV1CategoriesUrl(version))]);
   return normalizeLiveBench({version,categories,csv,fetchedAt});
  },
  // The site has no release index, so the newest 2.0 release is read from the list in its own script.
  'livebench-v2':async()=>{
   const page=await read(LIVEBENCH_SITE,false);
   const script=page.match(/<script[^>]+src="\.?\/?(static\/js\/main\.[a-f0-9]+\.js)"/)?.[1];
   if(!script)throw new Error('LiveBench site script not found');
   const release=latestLiveBenchV2Release(await read(LIVEBENCH_SITE+script,false));
   const [csv,categories]=await Promise.all([read(liveBenchV2TableUrl(release),false),read(liveBenchV2CategoriesUrl(release))]);
   return normalizeLiveBenchV2({release,categories,csv,fetchedAt});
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
  proofbench:async()=>{
   const html=await read('https://www.vals.ai/benchmarks/proof_bench',false);
   const paths=[...new Set(html.match(/\/_astro\/benchmark_view_proof_bench\.[a-zA-Z0-9_-]+\.json/g)??[])];
   if(paths.length!==1)throw new Error('ProofBench published data link changed');
   return normalizeProofBench(await read('https://www.vals.ai'+paths[0]),fetchedAt);
  },
  'blueprint-bench':async()=>normalizeBlueprintBench(await read('https://andonlabs.com/evals/blueprint-bench-2',false),fetchedAt),
  osworld:async()=>normalizeOSWorld(await read('https://osworld-v2.xlang.ai/static/data/leaderboard/official-results.json'),fetchedAt),
  weirdml:async()=>normalizeWeirdML(await read('https://htihle.github.io/assets/data/weirdml_v3.json'),fetchedAt),
  posttrainbench:async()=>{
   const repo=await github('aisa-group/posttrainbench-website'),files=await read(repo.contents(''));
   if(!Array.isArray(files))throw new Error('Invalid PostTrainBench release listing');
   const releases=files.map(file=>file.name).filter(name=>/^scores-v\d+\.\d+\.json$/.test(name)).sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}));
   const latest=releases.at(-1);if(!latest)throw new Error('No PostTrainBench release');
   return normalizePostTrainBench(await read(repo.raw(latest)),repo.sha,fetchedAt);
  },
 };
 return Promise.all([...new Set(sources)].map(async source=>{
  try{const snapshot=await collectors[source]();return {source,status:'ready',snapshot,contentHash:publisherContentHash(snapshot)};}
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

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const args=process.argv.slice(2);
 if(args.length!==2||args[0]!=='--output-directory')throw new Error('Usage: collect-direct-benchmarks --output-directory <directory>');
 let results=await collectDirectBenchmarks();
 await writeDirectArtifacts(results,args[1]);
 results=await retainFailedArtifacts(results,args[1]);
 console.log(JSON.stringify(results.map(result=>({source:result.source,status:result.status,
  records:result.snapshot?.records.length,version:result.snapshot?.benchmarkVersion,error:result.error,contentHash:result.contentHash})),null,2));
 if(results.some(result=>result.status==='retained'))console.warn('One or more publisher refreshes failed; validated dated evidence was retained.');
}
