import {useEffect,useRef,useState} from 'react';
import CompareExplorer from './CompareExplorer';
import {DRAWING_LIMIT,fetchNewCompareRelease,onceDrawn,releaseDrawings,shouldApplyRelease,shownSources,type ReleaseCandidate,type ReleaseDrawing} from '../../lib/compare-release-client';
import type {CompareReleaseManifest} from '../../lib/compare-release';
import {usePageData} from '../../lib/use-page-data';
import type {MeasureLevels} from '../../lib/level-view';
import type {ComparePickerPreview} from './ModelSelector';
/** `still`: the drawing with Max on that a visitor sees until the explorer runs. It never hydrates. */
export default function CompareLive({initial,picker,catalogUrl,taskSourcesUrl,levelsUrl,levels,still}:{initial:CompareReleaseManifest;picker:ComparePickerPreview;catalogUrl:string;taskSourcesUrl?:string;
 /** The numbers behind any choice of levels but the page's own two, and the menu's rows for the chart it opens on. */levelsUrl?:string;levels?:MeasureLevels;still?:boolean}){
 const {data:catalog,failed:catalogFailed,retry}=usePageData<Pick<CompareReleaseManifest,'delivery'|'benchmarks'>&{levels:MeasureLevels}>(catalogUrl);
 const [active,setActive]=useState<ReleaseDrawing>({release:{revision:initial.datasetRevision,manifest:initial},asked:false,view:'',id:0});
 const [refreshing,setRefreshing]=useState(false);
 const manualRefresh=useRef(false);
 const requestVersion=useRef(0),mounted=useRef(true);
 const [pending,setPending]=useState<ReleaseCandidate|null>(null);
 const [next,setNext]=useState<ReleaseDrawing|null>(null);
 const [failed,setFailed]=useState(false);
 const drawings=useRef(0),box=useRef<HTMLDivElement>(null),waitingBox=useRef<HTMLDivElement>(null);
 const draw=(release:ReleaseCandidate,asked:boolean)=>setNext({release,asked,view:window.location.search,id:++drawings.current});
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
 if(shouldApplyRelease(firstCheck,interacted.current))draw(candidate,false);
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
 if(busy||manualRefresh.current)return;manualRefresh.current=true;setRefreshing(true);setFailed(false);const version=++requestVersion.current;
 try{
 const candidate=await fetchNewCompareRelease(currentDataset.current,fetch,undefined,true,currentGenerated.current,currentSources.current);
 if(!mounted.current||version!==requestVersion.current)return;
 if(candidate)draw(candidate,true);else setPending(null);
 }catch{if(mounted.current)setFailed(true); /* The current comparison stays, and the button offers another try. */ }
 finally{manualRefresh.current=false;if(mounted.current)setRefreshing(false);}
 };
 const setAside=(drawing:ReleaseDrawing)=>{setNext(null);setPending(drawing.release);setFailed(drawing.asked);};
 // A change to the chart in view starts the waiting one again at once, so an old view never writes to the address.
 // These listen on the document because the explorer writes its address in React's own handlers, which run before it.
 useEffect(()=>{
 if(!next)return;
 const timer=window.setTimeout(()=>setAside(next),DRAWING_LIMIT);
 const follow=()=>{if(next.asked&&window.location.search!==next.view)draw(next.release,true);};
 document.addEventListener('click',follow);document.addEventListener('change',follow);window.addEventListener('popstate',follow);
 return()=>{window.clearTimeout(timer);document.removeEventListener('click',follow);document.removeEventListener('change',follow);window.removeEventListener('popstate',follow);};
 },[next]);
 const onDrawn=()=>{
 if(!next)return;
 // A benchmark view says it has drawn just before it starts to load its runs, so only the second word counts.
 if(!next.settled){setNext({...next,settled:true});return;}
 // The explorer offers a Retry button exactly when a view's numbers did not load, and marks a chart whose levels did not.
 const failed=[...waitingBox.current?.querySelectorAll('.chart-panel>button')??[]].some(button=>button.textContent?.startsWith('Retry'))||Boolean(waitingBox.current?.querySelector('.chart-hold[data-lost]'));
 const step=onceDrawn(next,{interacted:interacted.current,view:window.location.search,failed,choosing:Boolean(box.current?.querySelector('dialog[open]'))});
 if(step==='redraw')draw(next.release,next.asked);
 else if(step==='wait')window.setTimeout(()=>setNext(current=>current===next?{...next}:current),300);
 else if(step!=='show')setAside(next);
 else{
 const {manifest}=next.release;
 currentDataset.current=manifest.datasetRevision;currentGenerated.current=manifest.generatedAt;currentSources.current=shownSources(manifest);
 setActive(next);setNext(null);setPending(null);
 }
 };
 const busy=refreshing||Boolean(next?.asked);
 const status=busy?'Loading new data.':pending?failed?'The new data could not load. This chart has not changed.':'New data is ready.':active.asked?'Data refreshed.':'';
 return <div ref={box} onPointerDownCapture={()=>{interacted.current=true;}} onKeyDownCapture={()=>{interacted.current=true;}}>
 {/* Always here, so a screen reader hears it change. The button stays focusable while it works. */}
 <div className="release-refresh"><p className="sr-only" role="status">{status}</p>
 {pending?<button type="button" aria-disabled={busy} onClick={()=>void refresh()}>{busy?'Refreshing…':failed?'Refresh failed. Try again':'Refresh data'}</button>:null}</div>
 {releaseDrawings(active,next).map(({release:{manifest},waiting,id})=>{
 const isBuild=manifest===initial,data=isBuild&&catalog?catalog:manifest;
 return <div key={id} hidden={waiting} ref={waiting?waitingBox:undefined}><CompareExplorer models={manifest.models} delivery={data.delivery}
 benchmarks={data.benchmarks} defaultModelIds={manifest.defaultModelIds} onDrawn={waiting?onDrawn:undefined}
 pickerPreview={isBuild&&!catalog?picker:undefined} catalogError={isBuild&&catalogFailed} onRetryCatalog={retry} taskSourcesUrl={taskSourcesUrl}
 levelsUrl={levelsUrl} levels={catalog?.levels??levels} levelsCounted={isBuild} still={still}/></div>;
 })}
 </div>;
}
