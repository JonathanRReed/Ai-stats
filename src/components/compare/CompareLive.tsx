import {useEffect,useRef,useState} from 'react';
import CompareExplorer from './CompareExplorer';
import {DRAWING_LIMIT,keepFiles,loadRelease,onceDrawn,releaseDrawings,shouldApplyRelease,shownSources,watchData,type DataVersion,type ReleaseCandidate,type ReleaseDrawing} from '../../lib/compare-release-client';
import type {CompareReleaseManifest} from '../../lib/compare-release';
import {usePageData} from '../../lib/use-page-data';
import type {MeasureLevels} from '../../lib/level-view';
import {loadView} from '../../lib/compare-view-files';
import {levelsOff} from '../../lib/max-reasoning-setting';
import type {ComparePickerPreview} from './ModelSelector';
/** How long the chart has to be left alone before new data is read, which can hold up a slow phone for a moment. */
const LEFT_ALONE=3000;
/** With data saver on, new data is offered before it has loaded. */
const savesData=()=>Boolean((navigator as {connection?:{saveData?:boolean}}).connection?.saveData);
/** `still`: the drawing with Max on that a visitor sees until the explorer runs. It never hydrates. */
export default function CompareLive({initial,picker,catalogUrl,taskSourcesUrl,levelsUrl,levels,still}:{initial:CompareReleaseManifest;picker:ComparePickerPreview;catalogUrl:string;taskSourcesUrl?:string;
 /** The numbers behind any choice of levels but the page's own two, and the menu's rows for the chart it opens on. */levelsUrl?:string;levels?:MeasureLevels;still?:boolean}){
 /** Checks for new data at once, when a file of the data in view is gone. */
 const lookAgain=useRef(()=>{});
 const {data:catalog,failed:catalogFailed,retry}=usePageData<Pick<CompareReleaseManifest,'delivery'|'benchmarks'>&{levels:MeasureLevels}>(catalogUrl);
 const [active,setActive]=useState<ReleaseDrawing>(()=>({release:{revision:initial.datasetRevision,manifest:initial,read:keepFiles(()=>lookAgain.current())},asked:false,view:'',id:0}));
 const [refreshing,setRefreshing]=useState(false);
 const [pending,setPending]=useState<ReleaseCandidate|DataVersion|null>(null),offered=useRef<string|null>(null);
 const offer=(release:ReleaseCandidate|DataVersion|null)=>{offered.current=release?.revision??null;setPending(release);setFailed(false);};
 const [next,setNext]=useState<ReleaseDrawing|null>(null);
 const [failed,setFailed]=useState(false);
 const drawings=useRef(0),box=useRef<HTMLDivElement>(null),waitingBox=useRef<HTMLDivElement>(null);
 const draw=(release:ReleaseCandidate,asked:boolean)=>setNext({release,asked,view:window.location.search,id:++drawings.current});
 const interacted=useRef(false),lastTouch=useRef(0),shown=useRef(initial);
 const touched=()=>{interacted.current=true;lastTouch.current=Date.now();};
 const load=(version:DataVersion)=>loadRelease(version,keepFiles(()=>lookAgain.current()),shown.current.generatedAt,shownSources(shown.current));
 useEffect(()=>{
 let open=true,inFlight=false,firstCheck=true,lastCheck=0;const controller=new AbortController();
 const look=watchData({shown:()=>shown.current,offered:()=>offered.current,savesData,offer,load,
  leftAlone:async()=>{while(open&&(document.hidden||Date.now()-lastTouch.current<LEFT_ALONE))await new Promise(done=>setTimeout(done,1000));return open;},
  loadView:release=>loadView(release,window.location.search,levelsOff()),
  ready:release=>{if(open)if(shouldApplyRelease(firstCheck,interacted.current))draw(release,false);else offer(release);}},controller.signal);
 const check=async(now=false)=>{
 if(!open||inFlight||document.hidden||!now&&Date.now()-lastCheck<60000)return;
 inFlight=true;lastCheck=Date.now();
 try{await look();}catch{ /* Keep the dated static or previously validated data. */ }
 finally{firstCheck=false;inFlight=false;}
 };
 lookAgain.current=()=>void check(true);
 const idleId=typeof window.requestIdleCallback==='function'?window.requestIdleCallback(()=>void check(),{timeout:1500}):window.setTimeout(()=>void check(),400);
 const timer=window.setInterval(()=>void check(),300000);
 const visible=()=>{if(!document.hidden)void check();};document.addEventListener('visibilitychange',visible);
 return()=>{open=false;controller.abort();
  if(typeof window.cancelIdleCallback==='function')window.cancelIdleCallback(idleId);else window.clearTimeout(idleId);
  window.clearInterval(timer);document.removeEventListener('visibilitychange',visible);};
 },[]);
 const refresh=async()=>{
 if(busy||!pending)return;setFailed(false);setRefreshing(true);
 // The view can be another one than when the data was offered, so its files are asked for here. Those already read take no time.
 try{const release='manifest' in pending?pending:await load(pending);
  if(release){await loadView(release,window.location.search,levelsOff());draw(release,true);}else offer(null);}
 catch{setFailed(true);lookAgain.current(); /* The current comparison stays, and the button offers another try. */ }
 finally{setRefreshing(false);}
 };
 const setAside=(drawing:ReleaseDrawing)=>{setNext(null);offer(drawing.release);setFailed(drawing.asked);};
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
 shown.current=next.release.manifest;
 setActive(next);setNext(null);if(offered.current===next.release.revision)offer(null);
 }
 };
 const busy=refreshing||Boolean(next?.asked);
 const status=busy?'Loading new data.':pending?failed?'The new data could not load. This chart has not changed.':'New data is ready.':active.asked?'Data refreshed.':'';
 return <div ref={box} onPointerDownCapture={touched} onKeyDownCapture={touched} onPointerMoveCapture={()=>{lastTouch.current=Date.now();}}>
 {/* Always here, so a screen reader hears it change. The button stays focusable while it works. */}
 <div className="release-refresh"><p className="sr-only" role="status">{status}</p>
 {pending?<button type="button" aria-disabled={busy} onClick={()=>void refresh()}>{busy?'Refreshing…':failed?'Refresh failed. Try again':'Refresh data'}</button>:null}</div>
 {releaseDrawings(active,next).map(({release:{manifest,read,...urls},waiting,id})=>{
 const isBuild=manifest===initial,data=isBuild&&catalog?catalog:manifest;
 return <div key={id} hidden={waiting} ref={waiting?waitingBox:undefined}><CompareExplorer models={manifest.models} delivery={data.delivery}
 benchmarks={data.benchmarks} defaultModelIds={manifest.defaultModelIds} onDrawn={waiting?onDrawn:undefined}
 pickerPreview={isBuild&&!catalog?picker:undefined} catalogError={isBuild&&catalogFailed} onRetryCatalog={retry} taskSourcesUrl={urls.taskSourcesUrl??taskSourcesUrl}
 dataRevision={manifest.datasetRevision} read={read} levelsUrl={urls.levelsUrl??levelsUrl} levels={catalog?.levels??levels} levelsCounted={isBuild} still={still}/></div>;
 })}
 </div>;
}
