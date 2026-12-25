import {AUTOMATIC_SELECTION_POLICY} from './automatic-selection';
import {readCompareRelease,RELEASE_SCHEMA,type CompareReleaseManifest} from './compare-release';
import {hasBrowseRankContract} from './compare-browse-rank';
import {quietFetch} from './page-fetch';
type ReadFile=(url:string)=>Promise<Response>;
/** What /api/data-version.json says: the data the site has now, and the files whose address changes with it. */
export type DataVersion={revision:string;generatedAt:string;levelsUrl:string;taskSourcesUrl:string};
/** `read` gets this data set's files and keeps them. The page's own data comes with its own addresses. */
export type ReleaseCandidate={revision:string;manifest:CompareReleaseManifest;read:ReadFile}&Partial<Pick<DataVersion,'levelsUrl'|'taskSourcesUrl'>>;
export const shouldApplyRelease=(firstCheck:boolean,interacted:boolean)=>firstCheck&&!interacted;
/** One drawing of a release. `asked`: the visitor pressed Refresh for it. `view`: the address it was drawn from. `id`: a new one starts again. `settled`: it has drawn once. */
export type ReleaseDrawing={release:ReleaseCandidate;asked:boolean;view:string;id:number;settled?:boolean};
/** A new release starts from the address and fetches its own numbers, so it is drawn out of sight beside the one in view. */
export const releaseDrawings=(shown:ReleaseDrawing,next:ReleaseDrawing|null)=>[{...shown,waiting:false},...(next?[{...next,waiting:true}]:[])];
/**
 * What to do with a new release once it has drawn. One nobody asked for is only offered if the visitor has started using
 * the chart in view, or if its numbers failed. A view changed since it started is drawn again, so the latest choice always
 * comes along. Failed numbers never take the place of a chart, and an open model picker is not closed under the visitor.
 */
export const onceDrawn=(next:ReleaseDrawing,now:{interacted:boolean;view:string;failed:boolean;choosing:boolean}):'offer'|'redraw'|'failed'|'wait'|'show'=>
 !next.asked&&(now.interacted||now.failed)?'offer':now.view!==next.view?'redraw':now.failed?'failed':now.choosing?'wait':'show';
/** How long a new release may take to draw before the visitor can try again. What did arrive is kept by the browser. */
export const DRAWING_LIMIT=20000;
/**
 * A live release may replace the rendered one only if it satisfies the same client contract:
 * the current schema, the current browse-rank policy, the part that carries the time chart, data generated no earlier than the
 * page, and an entry for every source the page shows. An older-contract release (for example production before this deployment) is ignored
 * rather than silently dropping ranking metadata or a tab the page was rendered with.
 */
export function isCompatibleLiveRelease(manifest:CompareReleaseManifest,notBefore?:string|null,requiredSources:readonly string[]=[]):boolean{
 if(manifest.delivery.automaticSelectionPolicy!==AUTOMATIC_SELECTION_POLICY||manifest.schemaVersion!==RELEASE_SCHEMA||!hasBrowseRankContract(manifest.delivery.catalog)||!manifest.delivery.taskTime)return false;
 if(notBefore&&Number.isFinite(Date.parse(notBefore))&&Date.parse(manifest.generatedAt)<Date.parse(notBefore))return false;
 // A release made before a source was added has no entry for it. A source that is only down still has one.
 const listed=new Set(manifest.sources.map(source=>source.sourceKey));
 return requiredSources.every(source=>listed.has(source));
}
/** The sources a page is showing data from. A live release has to list each of them to replace that page. */
export const shownSources=(manifest:CompareReleaseManifest)=>manifest.sources.filter(source=>source.available).map(source=>source.sourceKey);
/** A newer deploy takes a data set's files off the site, so what was read is kept. `gone` hears of a file that is no longer there. */
export function keepFiles(gone:()=>void,fetchImpl:ReadFile=url=>quietFetch(url)):ReadFile{
 const files=new Map<string,Promise<Response>>();
 return async url=>{
  let file=files.get(url);
  if(!file){
   file=fetchImpl(url);files.set(url,file);
   file.then(({ok,status})=>{if(!ok)files.delete(url);if(status===404)gone();},()=>files.delete(url));
  }
  return (await file).clone();
 };
}
const PAGE_FILE=/^\/api\/page-data\/[a-z-]+-[a-f0-9]{24}\.json$/;
/** Asks the one small file. Null when the site has the data on this page, or older data after a rollback. */
export async function newDataVersion(shown:{revision:string;generatedAt:string},signal?:AbortSignal,fetchImpl:(url:string,init:RequestInit)=>Promise<Response>=(url,init)=>fetch(url,init)):Promise<DataVersion|null>{
 const limit=AbortSignal.timeout(10000);
 const response=await fetchImpl('/api/data-version.json',{cache:'no-store',signal:signal?AbortSignal.any([signal,limit]):limit});
 if(!response.ok)throw new Error('Data check failed');
 const {schemaVersion,datasetRevision:revision,generatedAt,levelsUrl,taskSourcesUrl}=await response.json()??{};
 if(schemaVersion!==1||typeof revision!=='string'||!/^[a-f0-9]{64}$/.test(revision)||typeof generatedAt!=='string'||!Number.isFinite(Date.parse(generatedAt))||
 ![levelsUrl,taskSourcesUrl].every(url=>typeof url==='string'&&PAGE_FILE.test(url)))throw new Error('Invalid data version');
 return revision===shown.revision||Date.parse(generatedAt)<Date.parse(shown.generatedAt)?null:{revision,generatedAt,levelsUrl,taskSourcesUrl};
}
/** The manifest of that data. Null when this page cannot draw it. Throws when a newer deploy has already replaced it. */
export async function loadRelease({revision,levelsUrl,taskSourcesUrl}:DataVersion,read:ReadFile,notBefore?:string|null,requiredSources:readonly string[]=[]):Promise<ReleaseCandidate|null>{
 const response=await read('/api/compare-manifest.json');
 if(!response.ok)throw new Error('Release manifest unavailable');
 const value=await response.json();
 // Reading and checking 1.4 MB are two steps, so a slow phone can answer a touch between them.
 await new Promise(done=>setTimeout(done));
 const manifest=readCompareRelease(value);
 if(manifest.datasetRevision!==revision)throw new Error('Release changed during refresh');
 return isCompatibleLiveRelease(manifest,notBefore,requiredSources)?{revision,manifest,read,levelsUrl,taskSourcesUrl}:null;
}
type OpenPage={shown:()=>{datasetRevision:string;generatedAt:string};/** The data the page already offers. */offered:()=>string|null;savesData:()=>boolean;
 /** Once nobody is using the chart and the tab is in sight. False when the page was left. */leftAlone:()=>Promise<boolean>;
 load:(version:DataVersion)=>Promise<ReleaseCandidate|null>;loadView:(release:ReleaseCandidate)=>Promise<void>;
 /** All of it is here and checked. */ready:(release:ReleaseCandidate)=>void;/** Null takes an offer back. */offer:(version:DataVersion|null)=>void};
/** One check for new data. Nothing is offered before every file for the view is here, except with data saver on. */
export function watchData(page:OpenPage,signal?:AbortSignal,fetchImpl?:Parameters<typeof newDataVersion>[2]):()=>Promise<void>{
 let tried='',times=0;
 const look=async(lost?:string):Promise<string|void>=>{
  const {datasetRevision,generatedAt}=page.shown(),version=await newDataVersion({revision:datasetRevision,generatedAt},signal,fetchImpl);
  if(!version)return page.offer(null);
  if(version.revision===page.offered()||version.revision===lost)return;
  if(page.savesData())return page.offer(version);
  // What this page cannot draw is not loaded again, and what did not load three times is left alone.
  if(tried!==version.revision){tried=version.revision;times=0;}
  if(times>=3||!await page.leftAlone())return;
  times++;
  try{
   const release=await page.load(version);
   if(!release){times=3;return page.offer(null);}
   await page.loadView(release);page.ready(release);
  }catch{return version.revision;}
 };
 // A deploy in the middle takes the files away. A second look then finds the newer data.
 return async()=>{const lost=await look();if(lost)await look(lost);};
}
