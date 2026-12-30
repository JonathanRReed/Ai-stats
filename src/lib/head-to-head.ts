/**
 * Head-to-head matchup pages: two model FAMILIES (every reasoning level of one model) compared
 * on the measurements both of them have. Everything here is pure so the pages, the /compare
 * index, the palette data and the tests share one definition. Loading lives in
 * head-to-head-data.ts.
 *
 * Nothing here ranks one family over the other. compare-measures.ts states the differences.
 */
import {compareFamilyKey} from './compare-families';
import {reasoningRank} from './compare-family-lines';
import type {ExplorerModel} from './compare-series';
import {AA_METRIC_LABELS,serializeCompareState,type CompareChart} from './compare-state';
import {AA_ADDITIONAL_METRICS,isAaAdditionalMetric} from './aa-metrics';
import {slugify} from './model-pages';
import {standsFirst} from './standing-level';
import {familySlug,matchupPath} from './site-routes';

export type H2HFamily={
 /** compareFamilyKey of the records, unique per source/provider/family. */
 key:string;
 /** URL slug, unique across all current AA families (see assignFamilySlugs). */
 slug:string;
 name:string;
 provider:string;
 /** Current AA records, lowest reasoning effort first. */
 records:ExplorerModel[];
 /** Highest AA Intelligence Index on the ranking index version, or null. */
 topIndex:number|null;
 /** 1-based position by topIndex among ranked families; null when unranked. */
 rank:number|null;
};

export type MatchupSide={slug:string;name:string;provider:string};
export type MatchupReason='top'|'lab'|'top-and-lab'|'kept';
export type Matchup={
 /** /compare/{a}-vs-{b}; a and b are in slug order, so the order implies nothing. */
 path:string;
 a:MatchupSide;
 b:MatchupSide;
 reason:MatchupReason;
};

/** Every pair among this many highest-Index families gets a page. */
export const MATCHUP_TOP_FAMILIES=24;
/** Same-lab pairs are added among this many highest-Index families. */
export const MATCHUP_LAB_POOL=48;

const finite=(value:number|null|undefined):value is number=>typeof value==='number'&&Number.isFinite(value);

const versionCompare=(left:string,right:string)=>{
 const a=left.split('.').map(Number),b=right.split('.').map(Number);
 for(let i=0;i<Math.max(a.length,b.length);i++){const d=(a[i]??0)-(b[i]??0);if(d)return d;}
 return left.localeCompare(right);
};

/** The newest AA Intelligence Index version among records that carry a score. */
export function latestIndexVersion(records:readonly ExplorerModel[]):string|null{
 const versions=[...new Set(records.filter(model=>finite(model.intelligence)&&model.indexVersion).map(model=>model.indexVersion!))];
 return versions.sort(versionCompare).at(-1)??null;
}

/**
 * Slugs start from familySlug(family). When several families share that slug:
 *  1. if they come from different labs, each gets "-{lab slug}" appended;
 *  2. if still shared (same lab, e.g. "Command A" and "Command A+"), a "+" in the family
 *     name is spelled out as "plus" ("command-a-plus");
 *  3. anything still shared gets "-2", "-3", ... in (family name, provider, key) order.
 * The rules only look at the colliding names, so a slug changes only when a new family
 * collides with it.
 */
export function assignFamilySlugs(families:ReadonlyArray<{key:string;name:string;provider:string}>):Map<string,string>{
 const result=new Map<string,string>();
 const byBase=new Map<string,typeof families[number][]>();
 for(const family of families){const base=familySlug(family.name);(byBase.get(base)??byBase.set(base,[]).get(base)!).push(family);}
 for(const [base,group] of byBase){
  if(group.length===1){result.set(group[0].key,base);continue;}
  const multiLab=new Set(group.map(family=>family.provider)).size>1;
  const first=group.map(family=>({family,slug:multiLab?`${base}-${slugify(family.provider)||'lab'}`:base}));
  const counts=(rows:{slug:string}[])=>rows.reduce((map,row)=>map.set(row.slug,(map.get(row.slug)??0)+1),new Map<string,number>());
  const firstCounts=counts(first);
  const second=first.map(row=>firstCounts.get(row.slug)!>1&&row.family.name.includes('+')
   ?{...row,slug:(multiLab?`${familySlug(row.family.name.replace(/\+/g,' plus '))}-${slugify(row.family.provider)||'lab'}`:familySlug(row.family.name.replace(/\+/g,' plus ')))}:row);
  const order=[...second].sort((x,y)=>x.family.name.localeCompare(y.family.name,'en')||x.family.provider.localeCompare(y.family.provider,'en')||x.family.key.localeCompare(y.family.key));
  const seen=new Map<string,number>();
  for(const row of order){
   const n=(seen.get(row.slug)??0)+1;seen.set(row.slug,n);
   result.set(row.family.key,n===1?row.slug:`${row.slug}-${n}`);
  }
 }
 // A suffixed slug could, in principle, equal another family's bare slug; settle that too.
 const taken=new Map<string,string>();
 for(const family of [...families].sort((x,y)=>x.key.localeCompare(y.key))){
  let slug=result.get(family.key)!;const original=slug;let n=1;
  while(taken.has(slug)&&taken.get(slug)!==family.key)slug=`${original}-${++n}`;
  taken.set(slug,family.key);result.set(family.key,slug);
 }
 return result;
}

/** Current AA families, ranked by their highest AA Intelligence Index on the newest index version. */
export function buildH2HFamilies(records:readonly ExplorerModel[]):H2HFamily[]{
 const current=records.filter(model=>model.source==='aa'&&model.current===true);
 const version=latestIndexVersion(current);
 const groups=new Map<string,ExplorerModel[]>();
 for(const model of current){const key=compareFamilyKey(model);(groups.get(key)??groups.set(key,[]).get(key)!).push(model);}
 const base=[...groups.entries()].map(([key,group])=>{
  const scored=group.filter(model=>finite(model.intelligence)&&model.indexVersion===version).map(model=>model.intelligence!);
  return {key,name:group[0].family,provider:group[0].provider??group[0].family,
   records:[...group].sort((a,b)=>reasoningRank(a.reasoning)-reasoningRank(b.reasoning)||a.name.localeCompare(b.name)||a.id.localeCompare(b.id)),
   topIndex:scored.length?Math.max(...scored):null};
 });
 const slugs=assignFamilySlugs(base);
 const ranked=base.filter(family=>family.topIndex!==null).sort(rankOrder);
 const ranks=new Map(ranked.map((family,index)=>[family.key,index+1]));
 return base.map(family=>({...family,slug:slugs.get(family.key)!,rank:ranks.get(family.key)??null}))
  .sort((a,b)=>(a.rank??Infinity)-(b.rank??Infinity)||a.name.localeCompare(b.name,'en')||a.key.localeCompare(b.key));
}
function rankOrder(a:{topIndex:number|null;name:string;key:string},b:{topIndex:number|null;name:string;key:string}){
 return (b.topIndex??-Infinity)-(a.topIndex??-Infinity)||a.name.localeCompare(b.name,'en')||a.key.localeCompare(b.key);
}

export const matchupKey=(slugA:string,slugB:string)=>[slugA,slugB].sort((a,b)=>a.localeCompare(b)).join('\u0000');
const side=(family:H2HFamily):MatchupSide=>({slug:family.slug,name:family.name,provider:family.provider});

/**
 * The bounded page set: every pair among the MATCHUP_TOP_FAMILIES highest-Index families,
 * plus every same-lab pair among the MATCHUP_LAB_POOL highest. Families without an Index on
 * the newest version are never in a matchup. Ordered by the better-ranked family's rank, then
 * the other's, so lists read from the top of the index down.
 */
export function selectMatchups(families:readonly H2HFamily[],top=MATCHUP_TOP_FAMILIES,labPool=MATCHUP_LAB_POOL):Matchup[]{
 const ranked=families.filter(family=>family.rank!==null).sort((a,b)=>a.rank!-b.rank!);
 const pool=ranked.slice(0,Math.max(top,labPool));
 const pairs=new Map<string,{x:H2HFamily;y:H2HFamily;reason:MatchupReason}>();
 for(let i=0;i<pool.length;i++)for(let j=i+1;j<pool.length;j++){
  const x=pool[i],y=pool[j];
  const isTop=i<top&&j<top,isLab=i<labPool&&j<labPool&&x.provider===y.provider;
  if(!isTop&&!isLab)continue;
  pairs.set(matchupKey(x.slug,y.slug),{x,y,reason:isTop&&isLab?'top-and-lab':isTop?'top':'lab'});
 }
 return [...pairs.values()].map(({x,y,reason})=>{
  const [a,b]=[x,y].sort((m,n)=>m.slug.localeCompare(n.slug));
  return {path:matchupPath(a.slug,b.slug),a:side(a),b:side(b),reason};
 });
}

/**
 * Pairs that had a page before and are no longer selected. A new model pushes older pairs out of the ranking, and
 * search engines still send people to them, so they stay while both families are in the data.
 */
export function keptMatchups(published:readonly (readonly string[])[],families:readonly H2HFamily[],selected:readonly Matchup[]):Matchup[]{
 const bySlug=new Map(families.map(family=>[family.slug,family])),{has}=createMatchupLookup(selected);
 return published.flatMap(([slugA,slugB])=>{
  const a=bySlug.get(slugA),b=bySlug.get(slugB);
  return a&&b&&!has(slugA,slugB)?[{path:matchupPath(slugA,slugB),a:side(a),b:side(b),reason:'kept' as const}]:[];
 });
}

/** O(1) membership test over a matchup list, independent of argument order. */
export function createMatchupLookup(matchups:readonly Matchup[]){
 const keys=new Map(matchups.map(matchup=>[matchupKey(matchup.a.slug,matchup.b.slug),matchup]));
 return {
  has:(slugA:string,slugB:string)=>slugA!==slugB&&keys.has(matchupKey(slugA,slugB)),
  get:(slugA:string,slugB:string)=>slugA===slugB?undefined:keys.get(matchupKey(slugA,slugB)),
 };
}

/** The route param for a matchup path ("/compare/a-vs-b" gives "a-vs-b"). */
export const matchupParam=(matchup:Pick<Matchup,'path'>)=>matchup.path.replace(/^\/compare\//,'');

/** Other matchups for one family, best-ranked opponent first. */
export function matchupsFor(slug:string,matchups:readonly Matchup[],families:readonly H2HFamily[],exclude?:string):Array<{path:string;opponent:MatchupSide}>{
 const rank=new Map(families.map(family=>[family.slug,family.rank??Infinity]));
 return matchups.filter(matchup=>(matchup.a.slug===slug||matchup.b.slug===slug)&&matchup.path!==exclude)
  .map(matchup=>({path:matchup.path,opponent:matchup.a.slug===slug?matchup.b:matchup.a}))
  .sort((x,y)=>(rank.get(x.opponent.slug)??Infinity)-(rank.get(y.opponent.slug)??Infinity)||x.opponent.name.localeCompare(y.opponent.name));
}

export type LevelRows={level:string;rows:{side:'a'|'b';record:ExplorerModel}[]};
/**
 * Every record of both families by reasoning level, lowest effort first, each family's records together.
 * A record with no recorded level never shares a group with the other family: an unrecorded level is not
 * evidence of equal settings.
 */
export function levelRows(a:readonly ExplorerModel[],b:readonly ExplorerModel[]):LevelRows[]{
 const groups=new Map<string,LevelRows>();
 for(const [side,records] of [['a',a],['b',b]] as const)for(const record of records){
  const level=record.reasoning??'unknown',key=level==='unknown'?`unknown-${side}`:level;
  (groups.get(key)??groups.set(key,{level,rows:[]}).get(key)!).rows.push({side,record});
 }
 return [...groups.values()].sort((x,y)=>reasoningRank(x.level)-reasoningRank(y.level));
}

export const levelLabel=(level:string|undefined)=>{
 if(!level||level==='unknown')return 'Not recorded';
 if(level==='none')return 'No reasoning';
 if(level==='xhigh')return 'Extra high';
 return level.charAt(0).toUpperCase()+level.slice(1);
};

/** The family's highest-Index record. A tie is settled by `standsFirst`, as on every other page. */
export function strongestRecord(records:readonly ExplorerModel[]):ExplorerModel|null{
 const level=(record:ExplorerModel)=>({score:record.intelligence,cost:record.aaTaskCost,level:record.reasoning});
 return records.filter(record=>finite(record.intelligence)).sort((x,y)=>standsFirst(level(x),level(y))||x.id.localeCompare(y.id))[0]??null;
}

export type H2HAxis='task-cost'|'blended-price';
export type H2HChartPoint={id:string;side:'a'|'b';family:string;level:string;name:string;x:number;y:number};
export type H2HChart={
 axis:H2HAxis;
 points:H2HChartPoint[];
 /** Families with an Index and nothing to place it by on the x-axis. */
 levels:Array<{side:'a'|'b';y:number}>;
};

const hasTaskPoint=(records:readonly ExplorerModel[])=>records.some(record=>finite(record.intelligence)&&finite(record.aaTaskCost)&&record.aaTaskCost>0);
const hasPricePoint=(records:readonly ExplorerModel[])=>records.some(record=>finite(record.intelligence)&&finite(record.priceBlended)&&record.priceBlended>0);

/**
 * Index against cost per task, unless a family has only a token price, when both use the blended price so
 * the two lines always share one x-axis. A family with neither keeps the other on cost per task, and is
 * drawn at its highest Index as a level line, because where it sits on cost is not known.
 */
export function buildH2HChart(a:Pick<H2HFamily,'name'|'records'>,b:Pick<H2HFamily,'name'|'records'>):H2HChart{
 const sits=(family:typeof a)=>hasTaskPoint(family.records)||!hasPricePoint(family.records);
 const axis:H2HAxis=sits(a)&&sits(b)&&(hasTaskPoint(a.records)||hasTaskPoint(b.records))?'task-cost':'blended-price';
 const xOf=(record:ExplorerModel)=>axis==='task-cost'?record.aaTaskCost:record.priceBlended;
 const points:H2HChartPoint[]=[];const levels:H2HChart['levels']=[];
 for(const [side,family] of [['a',a],['b',b]] as const){
  const scored=family.records.filter(record=>finite(record.intelligence));
  // A log axis has no place for a recorded $0, which is unreported in any case.
  const placed=scored.flatMap(record=>{const x=xOf(record);return finite(x)&&x>0?[{id:record.id,side,family:family.name,level:record.reasoning??'unknown',name:record.name,x,y:record.intelligence!}]:[];});
  points.push(...placed);
  if(!placed.length&&scored.length)levels.push({side,y:Math.max(...scored.map(record=>record.intelligence!))});
 }
 return {axis,points,levels};
}

export type FamilyBenchmark={key:string;label:string;scale:'points'|'percent'};
const INDEX_KEYS=new Set(['aa_intelligence_index','aa_coding_index','aa_agentic_index','aa_math_index']);
const scaleOf=(key:string):FamilyBenchmark['scale']=>INDEX_KEYS.has(key)||(isAaAdditionalMetric(key)&&AA_ADDITIONAL_METRICS[key].unit==='points')?'points':'percent';

/** Benchmarks (other than the Intelligence Index itself) that both families have a score on, at any level. */
export function sharedBenchmarks(a:readonly ExplorerModel[],b:readonly ExplorerModel[]):FamilyBenchmark[]{
 const scored=(records:readonly ExplorerModel[],key:string)=>records.some(record=>finite(record.metrics?.[key]));
 return Object.entries(AA_METRIC_LABELS).filter(([key])=>key!=='aa_intelligence_index'&&scored(a,key)&&scored(b,key))
  .map(([key,label])=>({key,label,scale:scaleOf(key)}));
}
/** One record's score on that benchmark's own scale: points, or percent correct. */
export const benchmarkScore=(record:ExplorerModel,{key,scale}:FamilyBenchmark):number|null=>{
 const value=record.metrics?.[key];
 return finite(value)?(scale==='points'?value:value*100):null;
};

/** The /explore link with every record of both families selected. */
export function compareHrefFor(ids:readonly string[],chart:CompareChart='task-cost'):string{
 const params=serializeCompareState({chart,modelIds:[...ids],missingModelIds:[],metricId:'aa_intelligence_index',
  scoreMetricKey:null,conditionKey:null,scale:'log',labels:true,frontier:true,includeHistory:false});
 return `/explore?${params.toString()}`;
}

/** Latest observation timestamp across records, or null. */
export function latestObservationAt(records:readonly ExplorerModel[]):string|null{
 const dates=records.map(record=>record.observedAt).filter((value):value is string=>Boolean(value)).map(value=>new Date(value))
  .filter(date=>!Number.isNaN(date.getTime())).sort((x,y)=>x.getTime()-y.getTime());
 return dates.at(-1)?.toISOString()??null;
}

/** Latest observation date (YYYY-MM-DD) across records, or null. */
export function latestObservation(records:readonly ExplorerModel[]):string|null{
 return latestObservationAt(records)?.slice(0,10)??null;
}

/** Specific, length-bounded <title> in the style of modelPageTitle. */
export function matchupTitle(a:string,b:string):string{
 const detailed=`${a} vs ${b}: price, speed and AA Index | AI Stats`;
 if(detailed.length<=70)return detailed;
 const branded=`${a} vs ${b} | AI Stats`;
 return branded.length<=70?branded:`${a} vs ${b}`;
}

/** The record a family is shown by: its highest Index on the newest version. Null for a family with none. */
export const topRecord=(family:Pick<H2HFamily,'records'|'topIndex'>):ExplorerModel|null=>
 strongestRecord(family.records.filter(record=>record.intelligence===family.topIndex));
