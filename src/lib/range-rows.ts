import {reasoningLabel,reasoningRank} from './compare-family-lines';
import type {SeriesPoint} from './compare-series';

export type RangeLevel={id:string;modelId:string;reasoning:string;initial:string;levelLabel:string;x:number;y:number;label:string};
export type RangeRow={
 key:string;family:string;provider:string|null;
 /** Family name, with the lab added when two labs share a family name in this view. */
 label:string;
 /** Levels in ascending reasoning effort. */
 levels:RangeLevel[];
 /** Cheapest and dearest measured level. The bar runs between them. */
 min:number;max:number;
 /** One measured level: drawn as a single tick, never as a zero-length bar. */
 single:boolean;
};

const INITIALS:Record<string,string>={none:'N',minimal:'Mn',low:'L',medium:'M',high:'H',xhigh:'X',max:'Mx',persistent:'P'};
/** Short mark for a reasoning level. The full word travels in the tooltip and the accessible name. */
export const reasoningInitial=(reasoning:string|undefined)=>INITIALS[reasoning??'unknown']??'?';

/**
 * One row per model family, lab and index cohort, from the cheapest measured level to the dearest.
 * Points without a finite horizontal value never reach a row, so a level with no cost is left out, not drawn at zero.
 * Rows run cheapest first.
 */
export function buildRangeRows(points:readonly SeriesPoint[]):RangeRow[]{
 const groups=new Map<string,{family:string;provider:string|null;version:string|null;points:SeriesPoint[]}>();
 for(const point of points){
  if(!Number.isFinite(point.x))continue;
  // Costs measured under different index versions are not one range, so each cohort gets its own row.
  const provider=point.provider??null,key=JSON.stringify([provider,point.family,point.cohortKey]);
  const group=groups.get(key)??{family:point.family,provider,version:point.receipt.indexVersion??null,points:[]};
  group.points.push(point);groups.set(key,group);
 }
 const familyLabs=new Map<string,Set<string>>();
 const cohorts=new Map<string,number>(),family=(group:{family:string;provider:string|null})=>JSON.stringify([group.provider,group.family]);
 for(const group of groups.values()){
  familyLabs.set(group.family,(familyLabs.get(group.family)??new Set()).add(group.provider??''));
  cohorts.set(family(group),(cohorts.get(family(group))??0)+1);
 }
 const rows=[...groups].map(([key,group])=>{
  const levels=group.points.map(point=>({id:point.id,modelId:point.modelId,reasoning:point.reasoning,initial:reasoningInitial(point.reasoning),
   levelLabel:reasoningLabel(point.reasoning),x:point.x,y:point.y,label:point.label}))
   .sort((a,b)=>reasoningRank(a.reasoning)-reasoningRank(b.reasoning)||a.x-b.x||a.id.localeCompare(b.id));
  const costs=levels.map(level=>level.x);
  return {key,family:group.family,provider:group.provider,
   label:((familyLabs.get(group.family)?.size??0)>1&&group.provider?group.family+' · '+group.provider:group.family)+
    (cohorts.get(family(group))!>1?' · Index '+(group.version??'not recorded'):''),
   levels,min:Math.min(...costs),max:Math.max(...costs),single:levels.length<2};
 });
 return rows.sort((a,b)=>a.min-b.min||a.label.localeCompare(b.label));
}

/** The view needs at least one family with two measured levels; otherwise a range has nothing to show. */
export const hasRange=(rows:readonly RangeRow[])=>rows.some(row=>!row.single);
