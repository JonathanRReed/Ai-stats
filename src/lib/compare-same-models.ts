import {hiddenMaxIds,leaveOutMax,type CompareDelivery} from './compare-delivery';
import {expandSelectionToFamilies} from './compare-family-lines';
import type {CompareChart} from './compare-state';
import {recordedSeconds} from './compare-task-time';
import {SCATTER_CHARTS,type ExplorerModel} from './compare-series';
import {displayName} from './model-name-parts';

/**
 * What a task costs, how long it takes and what its tokens cost are three readings of the same models. They open on
 * one set, the cost chart's, so switching between them moves the points and never swaps the models. A chart whose own
 * Pareto line runs through a model outside that set draws it as a reference (`lineOutside`), so the line stays true.
 */
const SAME_MODELS={
 'task-cost':{missing:'cost per task',value:(model:ExplorerModel)=>model.aaTaskCost},
 'task-time':{missing:'time per task',value:(model:ExplorerModel)=>recordedSeconds(model.aaTaskSeconds)},
 'cost-intelligence':{missing:'token price',value:(model:ExplorerModel)=>model.priceBlended},
} as const satisfies Partial<Record<CompareChart,{missing:string;value:(model:ExplorerModel)=>number|null|undefined}>>;
type SharedChart=keyof typeof SAME_MODELS;
const isShared=(chart:CompareChart):chart is SharedChart=>Object.hasOwn(SAME_MODELS,chart);

/** The chart whose suggestions this one opens on. Without any task cost to choose by, each chart keeps its own. */
export const modelsFrom=(chart:CompareChart,hasTaskCost:boolean):CompareChart=>hasTaskCost&&isShared(chart)?'task-cost':chart;
/** Whether a release gives the cost chart models to open on. */
export const choosesByCost=(delivery:CompareDelivery|undefined)=>Boolean(delivery?.suggestedModelIds?.['task-cost']?.length);
/** What a chart opens on: the Pareto line and the leading models, each with its reasoning levels. */
export function openingModels(chart:CompareChart,release:CompareDelivery|undefined,models:readonly ExplorerModel[],maxOn:boolean):string[]|undefined{
 const delivery=release&&!maxOn?leaveOutMax(release):release,from=modelsFrom(chart,choosesByCost(delivery)),ids=delivery?.suggestedModelIds?.[from];
 if(!ids||!SCATTER_CHARTS.includes(chart))return ids;
 const left=maxOn?null:hiddenMaxIds(release,from);
 return expandSelectionToFamilies(left?.size?models.filter(model=>!left.has(model.id)):models,[...ids,...delivery?.leadingModelIds?.[from]??[]]);
}
/** The chart's own Pareto line when some of it is outside the suggested models, and nothing when none is. */
export const lineOutside=(line:string[],suggested:readonly string[]):string[]=>{
 const held=new Set(suggested);return line.every(id=>held.has(id))?[]:line;
};

const AND=new Intl.ListFormat('en-US',{type:'conjunction'});
const NAMED=8;
/** Names for a list of records: a model once when every level of it is there, or else the levels that are. */
export function modelNames(records:readonly ExplorerModel[],among:readonly ExplorerModel[]):string[]{
 const key=(model:ExplorerModel)=>JSON.stringify([model.provider,model.family]),levels=new Map<string,number>(),groups=new Map<string,ExplorerModel[]>();
 for(const model of among)levels.set(key(model),(levels.get(key(model))??0)+1);
 for(const model of records)groups.set(key(model),[...groups.get(key(model))??[],model]);
 return [...groups].flatMap(([group,held])=>held.length===levels.get(group)&&held.length>1?[held[0].family]:held.map(model=>displayName(model.name)));
}
/** Says which of the chosen models this chart has to leave off, and why, with the records it names. Null when it draws them all. */
export function droppedNote(chart:CompareChart,chosen:readonly ExplorerModel[]):{text:string;named:ReadonlySet<string>}|null{
 if(!isShared(chart))return null;
 const {missing,value}=SAME_MODELS[chart],listed=chosen.filter(model=>model.source==='aa'),dropped=listed.filter(model=>typeof value(model)!=='number');
 if(!dropped.length)return null;
 const names=modelNames(dropped,listed),all=names.length<=NAMED,one=names.length===1;
 const shown=all?names:[...names.slice(0,NAMED),`${names.length-NAMED} more`];
 return {text:`${AND.format(shown)} ${one?'is':'are'} left off this chart. Artificial Analysis lists no ${missing} for ${one?'it':'them'}.`,
  named:new Set(all?dropped.map(model=>model.id):[])};
}
