import {useEffect,useState} from 'react';

export function usePageData<T>(url:string|undefined,enabled=true){
 const [data,setData]=useState<T|null>(null);
 const [failed,setFailed]=useState(false);
 const [attempt,setAttempt]=useState(0);
 useEffect(()=>{
  if(!url||!enabled)return;
  const controller=new AbortController();
  fetch(url,{signal:controller.signal})
   .then(response=>{
    if(!response.ok)throw new Error('Page data unavailable');
    return response.json() as Promise<T>;
   })
   .then(value=>{if(!controller.signal.aborted)setData(value);})
   .catch(()=>{if(!controller.signal.aborted)setFailed(true);});
  return()=>controller.abort();
 },[url,enabled,attempt]);
 return {data,failed,retry:()=>{setFailed(false);setAttempt(previous=>previous+1);}};
}
