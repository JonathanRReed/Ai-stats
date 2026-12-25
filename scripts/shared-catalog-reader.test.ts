import {expect,test} from 'bun:test';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {parseCatalogCache,catalogReadReceipt} from '../src/lib/catalog-cache';
import {buildModelPageRecords} from '../src/lib/model-pages';
import {withReviewedRoutes} from '../src/lib/catalog-bindings';
import {memoizeBuildRead} from '../src/lib/build-read';
const source=readFileSync('src/lib/supabase.ts','utf8');
const reader=source.slice(source.indexOf('async function readPublicCatalog('),source.indexOf('async function fetchHuggingFaceCachedModels'));
const transpiler=new Bun.Transpiler({loader:'ts'});
const code=transpiler.transformSync(reader.replace('export async function','async function'))+';getCompareCatalogSources();';
const hf={source_key:'huggingface',snapshot_id:3,content_hash:'a'.repeat(64),record_count:1,
 fetched_at:'2026-10-01T00:00:00Z',published_at:'2026-10-01T00:10:00Z',refresh_status:'healthy',
 payload:{schemaVersion:1,sourceKey:'huggingface',observedAt:null,records:[{id:'lab/a',model_id:'lab/a',downloads:0,likes:1,tags:[],author:'lab',pipeline_tag:null,library_name:null,last_modified:null}]}};
test('a rejected source query preserves other cached records and explicit unavailable receipts',async()=>{
 const supabase={from:()=>({select:()=>({eq:(_column:string,key:string)=>({maybeSingle:async()=>{
  if(key==='openrouter')throw new Error('test query failure');
  return {data:key==='huggingface'?hf:null,error:null};
 }})})})};
 const result=await runInNewContext(code,{supabase,parseCatalogCache,catalogReadReceipt,memoizeBuildRead});
 expect(result.huggingface).toHaveLength(1);expect(result.openrouter).toEqual([]);expect(result.litellm).toEqual([]);
 expect(result.availability).toHaveLength(3);
 expect(result.availability[0]).toMatchObject({sourceKey:'openrouter',available:false,reason:'No validated cache available'});
 expect(result.availability[1]).toMatchObject({sourceKey:'huggingface',available:true,snapshotId:'3'});
});
test('absent database client cannot produce a healthy empty source receipt',async()=>{
 const result=await runInNewContext(code,{supabase:null,parseCatalogCache,catalogReadReceipt,memoizeBuildRead});
 expect(result.availability.every((item:{available:boolean;status:string})=>!item.available&&item.status==='unavailable')).toBe(true);
});

test('public catalog models include the validated source availability',async()=>{
 const publicReader=source.slice(source.indexOf('export async function getPublicCatalogModels('),
  source.indexOf('export async function getVerifiedCatalogBindings('));
 const get=runInNewContext(transpiler.transformSync(publicReader.replace('export async function','async function'))+';getPublicCatalogModels;',{
  getCompareCatalogSources:async()=>({openrouter:[],huggingface:hf.payload.records,litellm:[],
   availability:[catalogReadReceipt('openrouter',null),catalogReadReceipt('huggingface',parseCatalogCache(hf,'huggingface')),catalogReadReceipt('litellm',null)]}),
  getOpenRouterUsageRankings:async()=>[],getOpenRouterProviders:async()=>[],getOpenRouterModelCount:async()=>null,
  getOpenRouterEmbeddingModels:async()=>[],getOpenRouterEndpointSummaries:async()=>[],
 });
 const result=await get();
 expect(result.huggingFaceModels).toHaveLength(1);
 expect(result.availability).toMatchObject([
  {sourceKey:'openrouter',available:false},
  {sourceKey:'huggingface',available:true,snapshotId:'3'},
  {sourceKey:'litellm',available:false},
 ]);
});

test('shared catalog retries a failed or partial load and coalesces concurrent readers',async()=>{
 const loader=readFileSync('src/lib/model-catalog-data.ts','utf8').replace(/^import .*$/gm,'').replace('export const getModelCatalogData','const getModelCatalogData');
 let calls=0, catalogReads=0;
 const get=runInNewContext(transpiler.transformSync(loader)+';getModelCatalogData;',{
 supabase:{},getModels:async()=>{if(++calls===1)throw new Error('temporary');return [];},
 getCompareCatalogSources:async()=>({openrouter:[],huggingface:[],litellm:[],
  availability:[{sourceKey:'huggingface',available:++catalogReads>2}]}),
 getCanonicalModels:async()=>[],getModelAliases:async()=>[],getIntelligenceSources:async()=>[],
 normalizeAaModelsForDisplay:(rows:unknown[])=>rows,getEpochEvidence:async()=>({epochModels:[],epochBenchmarks:[],epochRuns:[],fetchedAt:'2026-10-02T00:00:00Z'}),getPublisherEvidence:async()=>({models:[],benchmarks:[],runs:[],snapshots:[]}),
 buildExplorerCatalog:()=>[],getAaPages:async()=>null,attachAaPages:(rows:unknown[])=>rows,siteNames:()=>new Map(),buildVerifiedBindings:()=>({}),EXPLORER_SOURCE_LABELS:{huggingface:'Hugging Face'}
 });
 await expect(get()).rejects.toThrow('temporary');
 expect((await get()).unavailableSources).toHaveLength(1);
 const [a,b]=await Promise.all([get(),get()]);
 expect(a).toBe(b);expect(a.catalogs.availability[0].available).toBe(true);
 expect(await get()).toBe(a);expect(calls).toBe(3);
});

test('successful empty database reads remain empty rather than unavailable',async()=>{
 const loader=readFileSync('src/lib/model-catalog-data.ts','utf8').replace(/^import .*$/gm,'').replace('export const getModelCatalogData','const getModelCatalogData');
 const get=runInNewContext(transpiler.transformSync(loader)+';getModelCatalogData;',{
 supabase:{},getModels:async()=>[],getCompareCatalogSources:async()=>({openrouter:[],huggingface:[],litellm:[],availability:[]}),
 getCanonicalModels:async()=>[],getModelAliases:async()=>[],getIntelligenceSources:async()=>[],
 normalizeAaModelsForDisplay:(rows:unknown[])=>rows,getEpochEvidence:async()=>({epochModels:[],epochBenchmarks:[],epochRuns:[],fetchedAt:'2026-10-02T00:00:00Z'}),getPublisherEvidence:async()=>({models:[],benchmarks:[],runs:[],snapshots:[]}),
 buildExplorerCatalog:()=>[],getAaPages:async()=>null,attachAaPages:(rows:unknown[])=>rows,siteNames:()=>new Map(),buildVerifiedBindings:()=>({}),EXPLORER_SOURCE_LABELS:{}
 });
 expect((await get()).unavailableSources).toEqual([]);
});

test('model page records retry after the first load rejects',async()=>{
 const loader=readFileSync('src/lib/model-pages-data.ts','utf8').replace(/^import .*$/gm,'').replace('export const getModelPageRecords','const getModelPageRecords');
 let calls=0;
 const get=runInNewContext(transpiler.transformSync(loader)+';getModelPageRecords;',{
  getModelCatalogData:async()=>{
   if(++calls===1)throw new Error('temporary catalog failure');
   return {currentAaModels:[{id:'recovered',slug:'recovered',name:'Recovered'}],
    epoch:{epochBenchmarks:[],epochRuns:[]},publishers:{runs:[]},bindings:{}};
  },
  getPublicCatalogModels:async()=>({openRouterModels:[]}),getPublicPoliBenchSnapshot:async()=>null,
  withReviewedRoutes,OPENROUTER_IDS:{},fetchOpenRouterEndpointSummaries:async()=>[],
  enrichModelsWithPublicCatalogData:(rows:unknown[])=>rows,buildModelPageRecords,
 });
 expect(await get().catch((error: Error) => error.message)).toBe('temporary catalog failure');
 const [first,second]=await Promise.all([get(),get()]);
 expect(first).toEqual([expect.objectContaining({path:'/models/recovered'})]);
 expect(first).toBe(second);
 expect(calls).toBe(2);
});
