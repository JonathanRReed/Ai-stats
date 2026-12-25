import {expect,test} from 'bun:test';
import {readFileSync} from 'node:fs';
import {isCompatibleLiveRelease,keepFiles,loadRelease,newDataVersion,onceDrawn,releaseDrawings,shouldApplyRelease,shownSources,watchData,type DataVersion,type ReleaseCandidate,type ReleaseDrawing} from './compare-release-client';
import {readCompareRelease} from './compare-release';
import {BROWSE_RANK_POLICY} from './compare-browse-rank';
import {releaseDatasetRevision} from '../../scripts/app-release.mjs';
import {fixture} from './compare-release.fixture';
const file=(name:string)=>`/api/page-data/${name}-${'a'.repeat(24)}.json`;
const version=(manifest:{datasetRevision:string;generatedAt:string})=>({schemaVersion:1,datasetRevision:manifest.datasetRevision,generatedAt:manifest.generatedAt,levelsUrl:file('levels'),taskSourcesUrl:file('task-sources')});
/** What an open page makes of this manifest. */
const loaded=(manifest:unknown,notBefore?:string,sources?:string[])=>loadRelease({...version(manifest as never),revision:(manifest as {datasetRevision:string}).datasetRevision},async()=>Response.json(manifest),notBefore,sources);
const OLD={revision:'0'.repeat(64),generatedAt:'2026-10-02T00:00:00.000Z'};
test('the check is one small request that no cache may answer, and data already on the page ends it there',async()=>{
 const site=version(fixture()),asked:unknown[]=[];
 const ask=(shown:typeof OLD,answer:()=>Response)=>newDataVersion(shown,undefined,async(url,init)=>{asked.push([url,init.cache]);return answer();});
 expect(await ask({...OLD,revision:site.datasetRevision},()=>Response.json(site))).toBeNull();
 expect((await ask(OLD,()=>Response.json(site)))?.revision).toBe(site.datasetRevision);
 expect(asked).toEqual([['/api/data-version.json','no-store'],['/api/data-version.json','no-store']]);
 for(const bad of [{...site,datasetRevision:'x'},{...site,generatedAt:'soon'},{...site,levelsUrl:'https://elsewhere.test/levels.json'},{...site,schemaVersion:2},null])await expect(ask(OLD,()=>Response.json(bad))).rejects.toThrow();
 await expect(ask(OLD,()=>new Response('',{status:404}))).rejects.toThrow();
});
test('a manifest of other data than the small file named is not used',async()=>{
 const manifest=fixture();
 await expect(loadRelease({...version(manifest),revision:'b'.repeat(64)},async()=>Response.json(manifest))).rejects.toThrow('changed');
 await expect(loadRelease({...version(manifest),revision:manifest.datasetRevision},async()=>new Response('',{status:404}))).rejects.toThrow();
});
test('a file that was read stays readable, and only one that is gone sets off a new check',async()=>{
 let gone=0,asked=0,status=200;const read=keepFiles(()=>{gone++;},async()=>{asked++;return new Response('{"a":1}',{status});});
 for(let time=0;time<3;time++)expect(await (await read('/a.json')).json()).toEqual({a:1});
 expect([asked,gone]).toEqual([1,0]);
 status=500;expect((await read('/b.json')).ok).toBe(false);expect(gone).toBe(0);
 status=404;expect((await read('/b.json')).ok).toBe(false);expect(gone).toBe(1);
 // A failure is not kept, so Retry asks again.
 status=200;expect((await read('/b.json')).ok).toBe(true);expect(asked).toBe(5-1);
});

/** A page left open on Oct 2 and a site that deploys. Each deploy has its own files, and the ones before it are gone. */
function openPage({savesData=false}={}){
 const on=(day:number)=>{const manifest=fixture();manifest.generatedAt=manifest.sources[0]!.fetchedAt=`2026-10-0${day}T12:00:00.000Z`;manifest.datasetRevision=releaseDatasetRevision(manifest,[]);return manifest;};
 let site=on(2),online=true,offered:DataVersion|ReleaseCandidate|null=null,shown=site;const log:string[]=[];
 const get=async(url:string)=>{log.push(url.split('/').at(-1)!);if(!online)throw new TypeError('Failed to fetch');
  if(url==='/api/data-version.json')return Response.json(version(site));if(url==='/api/compare-manifest.json')return Response.json(site);
  return url===`/view/${site.datasetRevision}`?new Response('numbers'):new Response('',{status:404});};
 const steps={load:async()=>{},view:async()=>{}};
 const look=watchData({shown:()=>shown,offered:()=>offered?.revision??null,savesData:()=>savesData,leftAlone:async()=>true,offer:next=>{offered=next;},ready:release=>{offered=release;},
  load:async next=>{await steps.load();return loadRelease(next,keepFiles(()=>{},get),shown.generatedAt,shownSources(shown as never));},
  loadView:async release=>{await steps.view();if(!(await release.read(`/view/${release.revision}`)).ok)throw new Error('gone');}},undefined,get);
 return {on,steps,log,deploy:(manifest:ReturnType<typeof on>)=>{site=manifest;},network:(up:boolean)=>{online=up;},press:()=>{shown=(offered as ReleaseCandidate).manifest as never;offered=null;},
  look:async()=>{log.length=0;await look().catch(()=>{});return offered&&{whole:'manifest' in offered};}};
}
test('two refreshes while the page is open: each is loaded once and offered whole',async()=>{
 const page=openPage();
 expect(await page.look()).toBeNull();expect(page.log).toEqual(['data-version.json']);
 for(const date of [3,4]){
  const fresh=page.on(date);page.deploy(fresh);
  expect((await page.look())?.whole).toBe(true);expect(page.log).toEqual(['data-version.json','compare-manifest.json',fresh.datasetRevision]);
  // The next checks cost one small request each.
  await page.look();expect(page.log).toEqual(['data-version.json']);
 }
 page.press();expect(await page.look()).toBeNull();expect(page.log).toEqual(['data-version.json']);
});
test('a deploy in the middle of loading: the newest data is offered, never half of each',async()=>{
 for(const when of ['load','view'] as const){
  const page=openPage(),newest=page.on(4);page.deploy(page.on(3));
  page.steps[when]=async()=>{page.deploy(newest);};
  expect((await page.look())?.whole).toBe(true);
  expect(page.log.at(-1)).toBe(newest.datasetRevision);
 }
});
test('while a deploy switches, one answer can be new and the next old: nothing is offered, and the next check goes on',async()=>{
 for(const when of ['load','view'] as const){
  const page=openPage(),old=page.on(2),fresh=page.on(3);page.deploy(fresh);
  page.steps[when]=async()=>{page.deploy(old);};
  expect(await page.look()).toBeNull();
  page.steps[when]=async()=>{};page.deploy(fresh);expect((await page.look())?.whole).toBe(true);
 }
});
test('a rollback to older data offers nothing and takes an offer back',async()=>{
 const page=openPage();page.deploy(page.on(1));
 expect(await page.look()).toBeNull();expect(page.log).toEqual(['data-version.json']);
 page.deploy(page.on(3));expect(await page.look()).not.toBeNull();
 page.deploy(page.on(1));expect(await page.look()).toBeNull();
});
test('no network: nothing is offered or taken back, and the next check goes on',async()=>{
 const page=openPage();page.deploy(page.on(3));page.network(false);
 expect(await page.look()).toBeNull();
 page.network(true);expect((await page.look())?.whole).toBe(true);
 page.network(false);expect((await page.look())?.whole).toBe(true);
 // It drops while the files load.
 const other=openPage();other.deploy(other.on(3));other.steps.view=async()=>{other.network(false);};
 expect(await other.look()).toBeNull();
 other.steps.view=async()=>{};other.network(true);expect((await other.look())?.whole).toBe(true);
});
test('files that stay away are asked for three times, and data this page cannot draw once',async()=>{
 const page=openPage();page.deploy(page.on(3));page.steps.view=async()=>{throw new Error('gone');};
 let manifests=0;for(let time=0;time<6;time++){expect(await page.look()).toBeNull();manifests+=page.log.filter(name=>name==='compare-manifest.json').length;}
 expect(manifests).toBe(3);
 const other=openPage(),odd=other.on(3);delete (odd.delivery as {taskTime?:unknown}).taskTime;odd.datasetRevision=releaseDatasetRevision(odd,[]);other.deploy(odd);
 await other.look();expect(other.log).toContain('compare-manifest.json');
 expect(await other.look()).toBeNull();expect(other.log).toEqual(['data-version.json']);
});
test('with data saver on, new data is offered before any of it is loaded',async()=>{
 const page=openPage({savesData:true});page.deploy(page.on(3));
 expect((await page.look())?.whole).toBe(false);expect(page.log).toEqual(['data-version.json']);
});
test('background updates never interrupt an active inspection',()=>{
 expect(shouldApplyRelease(true,false)).toBe(true);
 expect(shouldApplyRelease(true,true)).toBe(false);
 expect(shouldApplyRelease(false,false)).toBe(false);
});

test('a newer padded-policy v3 release cannot replace the strict v4 snapshot',async()=>{
 const manifest={...fixture(),schemaVersion:'ai-stats-compare-release.v3',delivery:{...fixture().delivery,frontierPolicy:undefined,suggestionFrontierCounts:undefined}};
 expect(await loaded(manifest)).toBeNull();
});

test('an older-contract v4 release without browse ranks never replaces the ranked page',async()=>{
 // Reproduces the preview regression: production's live v4 release predates browse ranks,
 // has a different dataset revision and newer generatedAt, and used to wipe the ranking.
 const base=fixture(),catalog={...base.delivery.catalog};delete catalog.browseRanks;
 const legacy={...base,generatedAt:'2026-10-05T00:00:00.000Z',delivery:{...base.delivery,catalog}};
 legacy.datasetRevision=releaseDatasetRevision(legacy,[]);
 expect(readCompareRelease(legacy).delivery.catalog.browseRanks).toBeUndefined();
 expect(isCompatibleLiveRelease(readCompareRelease(legacy))).toBe(false);
 expect(await loaded(legacy)).toBeNull();
});
test('a compatible newer release with valid ranks still refreshes live',async()=>{
 const updated=fixture();updated.generatedAt='2026-10-05T00:00:00.000Z';updated.datasetRevision=releaseDatasetRevision(updated,[]);
 const result=await loaded(updated,'2026-10-02T12:00:00.000Z');
 expect(result?.manifest.delivery.catalog.browseRanks?.policy).toBe(BROWSE_RANK_POLICY);
});
test('a release generated before the rendered page is not applied',async()=>{
 const older=fixture();older.generatedAt='2026-10-01T00:00:00.000Z';older.datasetRevision=releaseDatasetRevision(older,[]);
 expect(await loaded(older,'2026-10-02T12:00:00.000Z')).toBeNull();
});
test('a release made before a source was added cannot take that source off the page',async()=>{
 // Reproduces the deploy window: the page ships with LiveBench 2.0, while the live release was built
 // by the previous refresh, has a newer generatedAt from another feed, and has never heard of it.
 const source=(sourceKey:string,available=true)=>({...fixture().sources[0],sourceKey,available});
 const page=fixture();page.sources=[...page.sources,source('livebench-v2'),source('openrouter',false)];
 const shown=shownSources(readCompareRelease(page));expect(shown).toEqual(['artificial-analysis','livebench-v2']);
 const before=fixture();before.generatedAt='2026-10-05T00:00:00.000Z';before.datasetRevision=releaseDatasetRevision(before,[]);
 expect(await loaded(before,page.generatedAt,shown)).toBeNull();
 // The next refresh lists the source, even on a day its fetch failed, and is applied.
 const after=fixture();after.generatedAt='2026-10-05T06:00:00.000Z';after.sources=[...after.sources,{...source('livebench-v2'),status:'partial'}];after.datasetRevision=releaseDatasetRevision(after,[]);
 expect((await loaded(after,page.generatedAt,shown))?.manifest.datasetRevision).toBe(after.datasetRevision);
});
test('malformed rank metadata is rejected before it can reach the family browser',async()=>{
 const bad=fixture();bad.delivery.catalog.browseRanks={policy:BROWSE_RANK_POLICY,ranks:{'task-cost':['4.3','0.0']}};bad.datasetRevision=releaseDatasetRevision(bad,[]);
 expect(()=>readCompareRelease(bad)).toThrow(/browse rank/);
 await expect(loaded(bad)).rejects.toThrow();
});

test('a live release with old free-model defaults cannot overwrite non-free automatic selections',async()=>{
 const old=readCompareRelease(fixture());delete old.delivery.automaticSelectionPolicy;
 expect(isCompatibleLiveRelease(old)).toBe(false);
 expect(await loaded(old)).toBeNull();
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
