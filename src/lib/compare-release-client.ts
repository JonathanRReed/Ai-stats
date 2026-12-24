import {AUTOMATIC_SELECTION_POLICY} from './automatic-selection';
import {readCompareRelease,RELEASE_SCHEMA,type CompareReleaseManifest} from './compare-release';
import {hasBrowseRankContract} from './compare-browse-rank';
export type ReleaseCandidate={revision:string;manifest:CompareReleaseManifest};
type Fetcher=(url:string,init?:RequestInit)=>Promise<Response>;
export const shouldApplyRelease=(firstCheck:boolean,interacted:boolean)=>firstCheck&&!interacted;
/** A release on its way in. `asked`: the visitor pressed Refresh for it. */
export type NextRelease={release:ReleaseCandidate;asked:boolean};
/** A new release starts from the default view and fetches its own numbers, so it is drawn out of sight beside the one in view. */
export const releaseDrawings=(shown:ReleaseCandidate,next:NextRelease|null)=>
 [{release:shown,waiting:false},...(next&&next.release.revision!==shown.revision?[{release:next.release,waiting:true}]:[])];
/** Once drawn it takes over, unless the visitor has started using the one in view. Then it is only offered. */
export const takesOver=(next:NextRelease,interacted:boolean)=>next.asked||!interacted;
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
export async function fetchNewCompareRelease(datasetRevision:string,fetchImpl:Fetcher=fetch,signal?:AbortSignal,fresh=false,notBefore?:string|null,requiredSources:readonly string[]=[]):Promise<ReleaseCandidate|null>{
 signal=signal?AbortSignal.any([signal,AbortSignal.timeout(10000)]):AbortSignal.timeout(10000);
 const response=await fetchImpl('/api/releases/current.json',{cache:'no-store',signal,...(fresh?{headers:{'Cache-Control':'no-cache'}}:{})});
 if(response.status===404||response.status===503)return null;
 if(!response.ok)throw new Error('Release check failed');
 const current=await response.json();
 if(current?.schemaVersion!==1||typeof current.revision!=='string'||!/^[a-f0-9]{64}$/.test(current.revision)||
 typeof current.datasetRevision!=='string'||!/^[a-f0-9]{64}$/.test(current.datasetRevision))throw new Error('Invalid release pointer');
 if(current.datasetRevision===datasetRevision)return null;
 const root='/api/releases/'+current.revision;
 const result=await fetchImpl(root+'/manifest.json',{cache:'force-cache',signal});
 if(!result.ok)throw new Error('Release manifest unavailable');
 const manifest=readCompareRelease(await result.json());
 if(manifest.datasetRevision!==current.datasetRevision)throw new Error('Release changed during refresh');
 // A pre-migration cache cannot remove sources or rank metadata introduced by this deployment.
 if(!isCompatibleLiveRelease(manifest,notBefore,requiredSources))return null;
 return {revision:current.revision,manifest:{...manifest,delivery:{...manifest.delivery,assetBase:root+'/measurements',benchmarkBase:root+'/benchmarks'}}};
}
