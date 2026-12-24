import {modelDisplayFacets} from './model-name';
import {standsFirst} from './standing-level';

export type ReleaseCandidate={id:string;name:string|null;family:string;provider:string;releaseDate:string|null;current:boolean|null;score:number|null;taskCost?:number|null};

export function recentModelReleases<T extends ReleaseCandidate>(models:T[],referenceDate=new Date().toISOString().slice(0,10),limit=6):T[]{
 const valid=(date:string|null):date is string=>Boolean(date&&/^\d{4}-\d{2}-\d{2}$/.test(date)&&Number.isFinite(Date.parse(date))&&new Date(date).toISOString().slice(0,10)===date&&date<=referenceDate);
 const standing=(model:T)=>({score:model.score,cost:model.taskCost,level:modelDisplayFacets(model.name??'').reasoning});
 const ordered=models.filter(model=>model.current===true&&valid(model.releaseDate)).sort((a,b)=>b.releaseDate!.localeCompare(a.releaseDate!)||standsFirst(standing(a),standing(b))||a.id.localeCompare(b.id));
 const families=new Set<string>();
 return ordered.filter(model=>{const key=JSON.stringify([model.provider,model.family]);if(families.has(key))return false;families.add(key);return true;}).slice(0,Math.max(0,limit));
}
