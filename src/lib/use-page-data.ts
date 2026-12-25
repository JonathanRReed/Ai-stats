import {useEffect,useState} from 'react';
import {fetchPageJson} from './page-fetch';

/** `read`: what gets the file, when a data set keeps its own (compare-release-client.ts). */
export function usePageData<T>(url:string|undefined,enabled=true,read?:(url:string)=>Promise<Response>){
 const [data,setData]=useState<T|null>(null);
 const [failed,setFailed]=useState(false);
 const [attempt,setAttempt]=useState(0);
 useEffect(()=>{
  if(!url||!enabled)return;
  const controller=new AbortController();
  fetchPageJson<T>(url,controller.signal,{fetchImpl:read})
   .then(value=>{if(!controller.signal.aborted)setData(value);})
   .catch(()=>{if(!controller.signal.aborted)setFailed(true);});
  return()=>controller.abort();
 },[url,enabled,attempt,read]);
 return {data,failed,retry:()=>{setFailed(false);setAttempt(previous=>previous+1);}};
}
