import {modelDisplayFacets} from './model-name';
import {standsFirst} from './standing-level';

export type ReleaseCandidate={id:string;name:string|null;family:string;provider:string;releaseDate:string|null;current:boolean|null;score:number|null;taskCost?:number|null};

const valid=(date:string|null,referenceDate:string):date is string=>Boolean(date&&/^\d{4}-\d{2}-\d{2}$/.test(date)&&Number.isFinite(Date.parse(date))&&new Date(date).toISOString().slice(0,10)===date&&date<=referenceDate);
export const releaseFamily=({provider,family}:Pick<ReleaseCandidate,'provider'|'family'>):string=>JSON.stringify([provider,family]);
/** Every dated current record, newest first, each model's standing level ahead of its others. */
export function releaseOrder<T extends ReleaseCandidate>(models:T[],referenceDate=new Date().toISOString().slice(0,10)):T[]{
 const standing=(model:T)=>({score:model.score,cost:model.taskCost,level:modelDisplayFacets(model.name??'').reasoning});
 return models.filter(model=>model.current===true&&valid(model.releaseDate,referenceDate)).sort((a,b)=>b.releaseDate!.localeCompare(a.releaseDate!)||standsFirst(standing(a),standing(b))||a.id.localeCompare(b.id));
}
export function recentModelReleases<T extends ReleaseCandidate>(models:T[],referenceDate?:string,limit=6):T[]{
 const families=new Set<string>();
 return releaseOrder(models,referenceDate).filter(model=>{const key=releaseFamily(model);if(families.has(key))return false;families.add(key);return true;}).slice(0,Math.max(0,limit));
}
