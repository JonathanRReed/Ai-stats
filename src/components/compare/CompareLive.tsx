import {useEffect,useRef,useState} from 'react';
import CompareExplorer from './CompareExplorer';
import {fetchNewCompareRelease,shouldApplyRelease,shownSources,type ReleaseCandidate} from '../../lib/compare-release-client';
import type {CompareReleaseManifest} from '../../lib/compare-release';
import {usePageData} from '../../lib/use-page-data';
import type {ComparePickerPreview} from './ModelSelector';
/** `still`: the drawing with Max on that a visitor sees until the explorer runs. It never hydrates. */
export default function CompareLive({initial,picker,catalogUrl,taskSourcesUrl,still}:{initial:CompareReleaseManifest;picker:ComparePickerPreview;catalogUrl:string;taskSourcesUrl?:string;still?:boolean}){
 const {data:catalog,failed,retry}=usePageData<Pick<CompareReleaseManifest,'delivery'|'benchmarks'>>(catalogUrl);
 const [active,setActive]=useState<ReleaseCandidate>({revision:initial.datasetRevision,manifest:initial});
 const [refreshing,setRefreshing]=useState(false);
 const manualRefresh=useRef(false);
 const requestVersion=useRef(0),mounted=useRef(true);
 const [pending,setPending]=useState<ReleaseCandidate|null>(null);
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
 if(shouldApplyRelease(firstCheck,interacted.current)){currentDataset.current=candidate.manifest.datasetRevision;currentGenerated.current=candidate.manifest.generatedAt;currentSources.current=shownSources(candidate.manifest);setActive(candidate);setPending(null);}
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
 if(candidate){currentDataset.current=candidate.manifest.datasetRevision;currentGenerated.current=candidate.manifest.generatedAt;currentSources.current=shownSources(candidate.manifest);setActive(candidate);}
 setPending(null);
 }catch{ /* Leave the current comparison intact and allow another explicit retry. */ }
 finally{manualRefresh.current=false;if(mounted.current)setRefreshing(false);}
 };
 const isBuild=active.manifest===initial;
 const data=isBuild&&catalog?catalog:active.manifest;
 return <div onPointerDownCapture={()=>{interacted.current=true;}} onKeyDownCapture={()=>{interacted.current=true;}}>
 {pending?<div className="release-refresh" role="status"><button type="button" disabled={refreshing} onClick={()=>void refresh()}>{refreshing?'Refreshing…':'Refresh data'}</button></div>:null}
 <CompareExplorer key={active.revision} models={active.manifest.models} delivery={data.delivery}
 benchmarks={data.benchmarks} defaultModelIds={active.manifest.defaultModelIds}
 pickerPreview={isBuild&&!catalog?picker:undefined} catalogError={isBuild&&failed} onRetryCatalog={retry} taskSourcesUrl={taskSourcesUrl} still={still}/>
 </div>;
}
