import {useEffect,useRef,useState} from 'react';
import CompareExplorer from './CompareExplorer';
import {fetchNewCompareRelease,releaseDrawings,shouldApplyRelease,shownSources,takesOver,type NextRelease,type ReleaseCandidate} from '../../lib/compare-release-client';
import type {CompareReleaseManifest} from '../../lib/compare-release';
import {usePageData} from '../../lib/use-page-data';
import type {MeasureLevels} from '../../lib/level-view';
import type {ComparePickerPreview} from './ModelSelector';
/** `still`: the drawing with Max on that a visitor sees until the explorer runs. It never hydrates. */
export default function CompareLive({initial,picker,catalogUrl,taskSourcesUrl,levelsUrl,levels,still}:{initial:CompareReleaseManifest;picker:ComparePickerPreview;catalogUrl:string;taskSourcesUrl?:string;
 /** The numbers behind any choice of levels but the page's own two, and the menu's rows for the chart it opens on. */levelsUrl?:string;levels?:MeasureLevels;still?:boolean}){
 const {data:catalog,failed,retry}=usePageData<Pick<CompareReleaseManifest,'delivery'|'benchmarks'>&{levels:MeasureLevels}>(catalogUrl);
 const [active,setActive]=useState<ReleaseCandidate>({revision:initial.datasetRevision,manifest:initial});
 const [refreshing,setRefreshing]=useState(false);
 const manualRefresh=useRef(false);
 const requestVersion=useRef(0),mounted=useRef(true);
 const [pending,setPending]=useState<ReleaseCandidate|null>(null);
 const [next,setNext]=useState<NextRelease|null>(null);
 const interacted=useRef(false),currentDataset=useRef(initial.datasetRevision),currentGenerated=useRef(initial.generatedAt),currentSources=useRef(shownSources(initial));
 useEffect(()=>{
 mounted.current=true;
 let cancelled=false,inFlight=false,firstCheck=true,lastCheck=0,controller:AbortController|undefined;
 const check=async()=>{
 if(cancelled||inFlight||manualRefresh.current||document.hidden||Date.now()-lastCheck<60000)return;
 inFlight=true;lastCheck=Date.now();controller=new AbortController();const version=++requestVersion.current;
 try{
 const candidate=await fetchNewCompareRelease(currentDataset.current,fetch,controller.signal,false,currentGenerated.current,currentSources.current);
 if(cancelled||version!==requestVersion.current)return;
 if(candidate){
 if(shouldApplyRelease(firstCheck,interacted.current))setNext({release:candidate,asked:false});
 else setPending(candidate);
 }else setPending(null);
 }catch{ /* Keep the dated static or previously validated data. */ }
 finally{firstCheck=false;inFlight=false;}
 };
 const idleId=typeof window.requestIdleCallback==='function'?window.requestIdleCallback(()=>void check(),{timeout:1500}):window.setTimeout(()=>void check(),400);
 const timer=window.setInterval(()=>void check(),300000);
 const visible=()=>{if(!document.hidden)void check();};document.addEventListener('visibilitychange',visible);
 return()=>{cancelled=true;mounted.current=false;requestVersion.current++;controller?.abort();
  if(typeof window.cancelIdleCallback==='function')window.cancelIdleCallback(idleId);else window.clearTimeout(idleId);
  window.clearInterval(timer);document.removeEventListener('visibilitychange',visible);};
 },[]);
 const refresh=async()=>{
 if(manualRefresh.current)return;manualRefresh.current=true;setRefreshing(true);const version=++requestVersion.current;
 try{
 const candidate=await fetchNewCompareRelease(currentDataset.current,fetch,undefined,true,currentGenerated.current,currentSources.current);
 if(!mounted.current||version!==requestVersion.current)return;
 if(candidate)setNext({release:candidate,asked:true});else setPending(null);
 }catch{ /* Leave the current comparison intact and allow another explicit retry. */ }
 finally{manualRefresh.current=false;if(mounted.current)setRefreshing(false);}
 };
 const onDrawn=()=>{
 if(!next)return;
 const {release}=next;setNext(null);
 if(!takesOver(next,interacted.current)){setPending(release);return;}
 currentDataset.current=release.manifest.datasetRevision;currentGenerated.current=release.manifest.generatedAt;currentSources.current=shownSources(release.manifest);
 setActive(release);setPending(null);
 };
 const busy=refreshing||Boolean(next?.asked);
 return <div onPointerDownCapture={()=>{interacted.current=true;}} onKeyDownCapture={()=>{interacted.current=true;}}>
 {pending?<div className="release-refresh" role="status"><button type="button" disabled={busy} onClick={()=>void refresh()}>{busy?'Refreshing…':'Refresh data'}</button></div>:null}
 {releaseDrawings(active,next).map(({release:{revision,manifest},waiting})=>{
 const isBuild=manifest===initial,data=isBuild&&catalog?catalog:manifest;
 return <div key={revision} hidden={waiting}><CompareExplorer models={manifest.models} delivery={data.delivery}
 benchmarks={data.benchmarks} defaultModelIds={manifest.defaultModelIds} onDrawn={waiting?onDrawn:undefined}
 pickerPreview={isBuild&&!catalog?picker:undefined} catalogError={isBuild&&failed} onRetryCatalog={retry} taskSourcesUrl={taskSourcesUrl}
 levelsUrl={levelsUrl} levels={catalog?.levels??levels} levelsCounted={isBuild} still={still}/></div>;
 })}
 </div>;
}
