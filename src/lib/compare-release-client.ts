import {AUTOMATIC_SELECTION_POLICY} from './automatic-selection';
import {readCompareRelease,RELEASE_SCHEMA,type CompareReleaseManifest} from './compare-release';
import {hasBrowseRankContract} from './compare-browse-rank';
export type ReleaseCandidate={revision:string;manifest:CompareReleaseManifest};
type Fetcher=(url:string,init?:RequestInit)=>Promise<Response>;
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
