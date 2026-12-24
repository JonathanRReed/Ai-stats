import {expect,test} from 'bun:test';
import {readFileSync} from 'node:fs';
import {fetchNewCompareRelease,isCompatibleLiveRelease,onceDrawn,releaseDrawings,shouldApplyRelease,shownSources,type ReleaseDrawing} from './compare-release-client';
import {readCompareRelease} from './compare-release';
import {BROWSE_RANK_POLICY} from './compare-browse-rank';
import {releaseDatasetRevision} from '../../scripts/app-release.mjs';
import {fixture} from './compare-release.fixture';
test('unchanged dataset costs one small request and no manifest download',async()=>{
 const manifest=fixture();let calls=0;
 const result=await fetchNewCompareRelease(manifest.datasetRevision,async()=>{calls++;return Response.json({schemaVersion:1,revision:'a'.repeat(64),datasetRevision:manifest.datasetRevision});});
 expect(result).toBeNull();expect(calls).toBe(1);
});
test('changed data uses validated same-origin immutable paths',async()=>{
 const manifest=fixture(),paths:string[]=[];
 const result=await fetchNewCompareRelease('old',async url=>{paths.push(url);return Response.json(paths.length===1?{schemaVersion:1,revision:'a'.repeat(64),datasetRevision:manifest.datasetRevision}:manifest);});
 expect(paths).toEqual(['/api/releases/current.json','/api/releases/'+ 'a'.repeat(64)+'/manifest.json']);
 expect(result?.manifest.delivery.assetBase).toBe('/api/releases/'+'a'.repeat(64)+'/measurements');
 expect(result?.manifest.delivery.benchmarkBase).toBe('/api/releases/'+'a'.repeat(64)+'/benchmarks');
});
test('mismatched or unavailable release never replaces the current dataset',async()=>{
 const manifest=fixture();let calls=0;
 await expect(fetchNewCompareRelease('old',async()=>Response.json(++calls===1?{schemaVersion:1,revision:'a'.repeat(64),datasetRevision:'b'.repeat(64)}:manifest))).rejects.toThrow();
 expect(await fetchNewCompareRelease('old',async()=>new Response('',{status:404}))).toBeNull();
});
test('background updates never interrupt an active inspection',()=>{
 expect(shouldApplyRelease(true,false)).toBe(true);
 expect(shouldApplyRelease(true,true)).toBe(false);
 expect(shouldApplyRelease(false,false)).toBe(false);
});

test('a newer padded-policy v3 release cannot replace the strict v4 snapshot',async()=>{
 const manifest={...fixture(),schemaVersion:'ai-stats-compare-release.v3',delivery:{...fixture().delivery,frontierPolicy:undefined,suggestionFrontierCounts:undefined}};let calls=0;
 const result=await fetchNewCompareRelease('old',async()=>Response.json(++calls===1?{schemaVersion:1,revision:'a'.repeat(64),datasetRevision:manifest.datasetRevision}:manifest));
 expect(result).toBeNull();
});

const pointer=(datasetRevision:string)=>({schemaVersion:1,revision:'a'.repeat(64),datasetRevision});
const serve=(manifest:unknown)=>{let calls=0;return async()=>Response.json(++calls===1?pointer((manifest as {datasetRevision:string}).datasetRevision):manifest);};
test('an older-contract v4 release without browse ranks never replaces the ranked page',async()=>{
 // Reproduces the preview regression: production's live v4 release predates browse ranks,
 // has a different dataset revision and newer generatedAt, and used to wipe the ranking.
 const base=fixture(),catalog={...base.delivery.catalog};delete catalog.browseRanks;
 const legacy={...base,generatedAt:'2026-10-05T00:00:00.000Z',delivery:{...base.delivery,catalog}};
 legacy.datasetRevision=releaseDatasetRevision(legacy,[]);
 expect(readCompareRelease(legacy).delivery.catalog.browseRanks).toBeUndefined();
 expect(isCompatibleLiveRelease(readCompareRelease(legacy))).toBe(false);
 expect(await fetchNewCompareRelease('old',serve(legacy))).toBeNull();
});
test('a compatible newer release with valid ranks still refreshes live',async()=>{
 const updated=fixture();updated.generatedAt='2026-10-05T00:00:00.000Z';updated.datasetRevision=releaseDatasetRevision(updated,[]);
 const result=await fetchNewCompareRelease('old',serve(updated),undefined,false,'2026-10-02T12:00:00.000Z');
 expect(result?.manifest.delivery.catalog.browseRanks?.policy).toBe(BROWSE_RANK_POLICY);
});
test('a release generated before the rendered page is not applied',async()=>{
 const older=fixture();older.generatedAt='2026-10-01T00:00:00.000Z';older.datasetRevision=releaseDatasetRevision(older,[]);
 expect(await fetchNewCompareRelease('old',serve(older),undefined,false,'2026-10-02T12:00:00.000Z')).toBeNull();
});
test('a release made before a source was added cannot take that source off the page',async()=>{
 // Reproduces the deploy window: the page ships with LiveBench 2.0, while the live release was built
 // by the previous refresh, has a newer generatedAt from another feed, and has never heard of it.
 const source=(sourceKey:string,available=true)=>({...fixture().sources[0],sourceKey,available});
 const page=fixture();page.sources=[...page.sources,source('livebench-v2'),source('openrouter',false)];
 const shown=shownSources(readCompareRelease(page));expect(shown).toEqual(['artificial-analysis','livebench-v2']);
 const before=fixture();before.generatedAt='2026-10-05T00:00:00.000Z';before.datasetRevision=releaseDatasetRevision(before,[]);
 expect(await fetchNewCompareRelease('old',serve(before),undefined,false,page.generatedAt,shown)).toBeNull();
 // The next refresh lists the source, even on a day its fetch failed, and is applied.
 const after=fixture();after.generatedAt='2026-10-05T06:00:00.000Z';after.sources=[...after.sources,{...source('livebench-v2'),status:'partial'}];after.datasetRevision=releaseDatasetRevision(after,[]);
 expect((await fetchNewCompareRelease('old',serve(after),undefined,false,page.generatedAt,shown))?.manifest.datasetRevision).toBe(after.datasetRevision);
});
test('malformed rank metadata is rejected before it can reach the family browser',async()=>{
 const bad=fixture();bad.delivery.catalog.browseRanks={policy:BROWSE_RANK_POLICY,ranks:{'task-cost':['4.3','0.0']}};bad.datasetRevision=releaseDatasetRevision(bad,[]);
 expect(()=>readCompareRelease(bad)).toThrow(/browse rank/);
 await expect(fetchNewCompareRelease('old',serve(bad))).rejects.toThrow();
});

test('a live release with old free-model defaults cannot overwrite non-free automatic selections',async()=>{
 const old=readCompareRelease(fixture());delete old.delivery.automaticSelectionPolicy;
 expect(isCompatibleLiveRelease(old)).toBe(false);
 expect(await fetchNewCompareRelease('old',serve(old))).toBeNull();
});
const drawing=(revision:string,id:number,asked=false,view='')=>({release:{revision,manifest:{}},asked,view,id}) as ReleaseDrawing;
test('a new release is drawn out of sight and never replaces the chart in view before it is ready',()=>{
 const read=(...args:Parameters<typeof releaseDrawings>)=>releaseDrawings(...args).map(({release:{revision},id,waiting})=>[revision,id,waiting]);
 const shown=drawing('a',0),next=drawing('b',1);
 expect(read(shown,null)).toEqual([['a',0,false]]);
 expect(read(shown,next)).toEqual([['a',0,false],['b',1,true]]);
 // Once shown it keeps its id, so it is the same drawing and is not started again.
 expect(read(next,null)).toEqual([['b',1,false]]);
});
const quiet={interacted:false,view:'',failed:false,choosing:false};
test('a release that is ready leaves a chart in use alone unless the visitor asked for it',()=>{
 expect(onceDrawn(drawing('b',1),quiet)).toBe('show');
 expect(onceDrawn(drawing('b',1),{...quiet,interacted:true})).toBe('offer');
 expect(onceDrawn(drawing('b',1,true),{...quiet,interacted:true})).toBe('show');
});
test('a view changed after Refresh was pressed is drawn again, so the latest choice comes along',()=>{
 const asked=drawing('b',1,true,'?scale=log'),now={...quiet,interacted:true};
 expect(onceDrawn(asked,{...now,view:'?scale=linear'})).toBe('redraw');
 // Also when the old view is the one that failed, and with the model picker still open.
 expect(onceDrawn(asked,{...now,view:'?scale=linear',failed:true})).toBe('redraw');
 expect(onceDrawn(asked,{...now,view:'?scale=linear',choosing:true})).toBe('redraw');
 expect(onceDrawn(asked,{...now,view:'?scale=log',choosing:true})).toBe('wait');
 expect(onceDrawn(asked,{...now,view:'?scale=log'})).toBe('show');
});
test('someone who keeps changing the chart gets the new release one drawing after they stop',()=>{
 let next=drawing('b',1,true,'?v=0'),drawn=0;
 const steps:string[]=[];
 for(let change=1;change<=40&&steps.at(-1)!=='show';change++){
  const view='?v='+Math.min(change,25);
  const step=onceDrawn(next,{...quiet,interacted:true,view});steps.push(step);
  if(step==='redraw')next=drawing('b',++drawn+1,true,view);
 }
 // One drawing for each of the 25 changes, then the last view is shown at once.
 expect(steps).toEqual([...Array(25).fill('redraw'),'show']);
 expect(next.view).toBe('?v=25');
});
test('a release whose numbers failed never takes the place of a chart',()=>{
 for(const interacted of [false,true])for(const choosing of [false,true]){
  expect(onceDrawn(drawing('b',1),{...quiet,interacted,choosing,failed:true})).toBe('offer');
  expect(onceDrawn(drawing('b',1,true),{...quiet,interacted,choosing,failed:true})).toBe('failed');
 }
});
test('the explorer still marks failed numbers with the Retry buttons CompareLive looks for',()=>{
 const source=readFileSync('src/components/compare/CompareExplorer.tsx','utf8');
 expect(source).toMatch(/<div className="chart-panel">/);
 for(const label of ['Retry measurements','Retry benchmark'])expect(source).toMatch(new RegExp('\\n {6}\\{[^\\n]*<button type="button"[^\\n]*>'+label+'</button>:null\\}'));
});
