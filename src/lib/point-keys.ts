import type {SeriesPoint} from './compare-series';
import {reasoningRank} from './compare-family-lines';
import {standsFirst} from './standing-level';

/** One model of one lab from one source: what a line, a label and a lane row stand for. */
export const chartFamilyKey=(point:Pick<SeriesPoint,'source'|'provider'|'family'>)=>JSON.stringify([point.source,point.provider??point.family,point.family]);
type Placed=Pick<SeriesPoint,'id'|'family'|'provider'|'source'|'reasoning'|'cohortKey'|'x'|'y'|'taskCost'>;
/** The point that stands for its model first: the same level the Models list shows beside the chart. */
export const standingFirst=(a:Placed,b:Placed)=>
 standsFirst({score:a.y,cost:a.taskCost,level:a.reasoning},{score:b.y,cost:b.taskCost,level:b.reasoning})||a.x-b.x||a.id.localeCompare(b.id);
/** A model's levels from least effort to most, then by the horizontal value. */
export const byEffort=(a:Pick<SeriesPoint,'id'|'reasoning'|'x'>,b:Pick<SeriesPoint,'id'|'reasoning'|'x'>)=>reasoningRank(a.reasoning)-reasoningRank(b.reasoning)||a.x-b.x||a.id.localeCompare(b.id);
/**
 * Where a key press moves from a point. Left and right walk one model from least effort to most; up and down go to the
 * next model by score, at its best level. Home and End are the best and the weakest model.
 */
export function pointAfterKey<T extends Placed>(key:string,from:T,points:readonly T[]):T|null{
 if(key==='ArrowLeft'||key==='ArrowRight'){
  const line=points.filter(point=>chartFamilyKey(point)===chartFamilyKey(from))
   .sort((a,b)=>(a.cohortKey??'').localeCompare(b.cohortKey??'')||byEffort(a,b));
  return line[line.findIndex(point=>point.id===from.id)+(key==='ArrowRight'?1:-1)]??null;
 }
 if(!['ArrowUp','ArrowDown','Home','End'].includes(key))return null;
 const best=new Map<string,T>();
 for(const point of points){const held=best.get(chartFamilyKey(point));if(!held||standingFirst(point,held)<0)best.set(chartFamilyKey(point),point);}
 const models=[...best.entries()].sort(([a,left],[b,right])=>right.y-left.y||left.x-right.x||a.localeCompare(b));
 const at=models.findIndex(([family])=>family===chartFamilyKey(from));
 const to=key==='Home'?0:key==='End'?models.length-1:at+(key==='ArrowDown'?1:-1);
 return to===at?null:models[to]?.[1]??null;
}
