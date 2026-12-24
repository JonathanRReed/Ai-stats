import type {ExplorerModel} from './compare-series';
import {isAutomaticCandidate} from './automatic-selection';
import {compareFamilyKey} from './compare-families';
import {compareIndexVersions} from './index-version';
import {modelLine} from './family-color';

export const LEADING_LINES=6;
/** One lab cannot fill the whole view. */
export const LEADING_LINES_PER_LAB=3;
const positive=(value:unknown):value is number=>typeof value==='number'&&Number.isFinite(value)&&value>0;

/**
 * The strongest models people can choose today: of each model line (every Claude Opus is one line) the newest
 * version, ranked by its best Intelligence Index. The Pareto line alone misses these, since a model can be second
 * best in the world and still cost more than the best one. Returns the best record of each, strongest first.
 */
export function leadingLines(models:readonly ExplorerModel[],coordinate:(model:ExplorerModel)=>number|null|undefined,limit=LEADING_LINES,perLab=LEADING_LINES_PER_LAB):string[]{
 const measured=models.filter(model=>model.source==='aa'&&model.current===true&&isAutomaticCandidate(model)&&
  positive(coordinate(model))&&positive(model.intelligence)&&/^\d+(?:\.\d+)*$/.test(model.indexVersion??''));
 // Scores from two index versions are not on one scale, so only the newest version is ranked.
 const version=measured.map(model=>model.indexVersion!).sort(compareIndexVersions).at(-1);
 const families=new Map<string,ExplorerModel[]>();
 for(const model of measured)if(model.indexVersion===version){
  const key=compareFamilyKey(model);families.set(key,[...families.get(key)??[],model]);
 }
 const best=[...families.values()].map(records=>({
  top:[...records].sort((a,b)=>b.intelligence!-a.intelligence!||coordinate(a)!-coordinate(b)!||a.id.localeCompare(b.id))[0],
  released:records.map(model=>model.releaseDate??'').sort().at(-1)!,
 }));
 const lines=new Map<string,typeof best[number]>();
 for(const family of best){
  const key=JSON.stringify([family.top.provider,modelLine(family.top.family)]),held=lines.get(key);
  if(!held||family.released>held.released||(family.released===held.released&&family.top.intelligence!>held.top.intelligence!))lines.set(key,family);
 }
 const perProvider=new Map<string,number>(),chosen:string[]=[];
 for(const {top} of [...lines.values()].sort((a,b)=>b.top.intelligence!-a.top.intelligence!||coordinate(a.top)!-coordinate(b.top)!||a.top.id.localeCompare(b.top.id))){
  const lab=top.provider??'',count=perProvider.get(lab)??0;
  if(chosen.length>=limit)break;
  if(count>=perLab)continue;
  perProvider.set(lab,count+1);chosen.push(top.id);
 }
 return chosen;
}
