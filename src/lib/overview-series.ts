import {automaticFrontier} from './automatic-selection';
import { buildCompareSeries, type CompareSeries, type ExplorerModel } from './compare-series';
import { parseCompareState } from './compare-state';
import {expandSelectionToFamilies} from './compare-family-lines';
import {compareIndexVersions} from './index-version';
import {leadingLines} from './leading-lines';
import {modelsFrom} from './compare-same-models';
import {recordedSeconds} from './compare-task-time';
import {DEFAULT_OFF,levelCounts,type LevelsOff} from './levels';
import {catalogLevel,levelsHidden} from './max-reasoning';

export const OVERVIEW_METRICS = ['task-cost', 'task-time', 'cost-intelligence'] as const;
export type OverviewMetric = typeof OVERVIEW_METRICS[number];
export const UNKNOWN_VERSION = 'unknown';
/** What the horizontal axis reads from a model, or null when it is not recorded. */
const measureOf = (metric: OverviewMetric) => (model: ExplorerModel) =>
  metric === 'task-cost' ? model.aaTaskCost : metric === 'task-time' ? recordedSeconds(model.aaTaskSeconds) : model.priceBlended;
export function retainAvailableProvider(current:string,available:string[]):string{
  return current&&available.includes(current)?current:'';
}

const isKnownVersion = (value: string | null | undefined): value is string =>
  Boolean(value && /^\d+(?:\.\d+)*$/.test(value));

export function overviewCohorts(models: ExplorerModel[]): string[] {
  const known = [...new Set(models.filter(model => model.source === 'aa' && model.current === true &&
    isKnownVersion(model.indexVersion)).map(model => model.indexVersion!))].sort(compareIndexVersions).reverse();
  const hasUnknown = models.some(model => model.source === 'aa' && model.current === true && !isKnownVersion(model.indexVersion));
  return [...known, ...(hasUnknown ? [UNKNOWN_VERSION] : [])];
}

export function defaultOverviewMetric(models: ExplorerModel[]): OverviewMetric {
  const latest = overviewCohorts(models).find(version => version !== UNKNOWN_VERSION);
  return latest && buildOverviewSeries(models, 'task-cost', latest).points.length > 0
    ? 'task-cost'
    : 'cost-intelligence';
}

export function buildOverviewSeries(
  models: ExplorerModel[],
  metric: OverviewMetric,
  cohort: string,
  scale: 'linear' | 'log' = 'log',
): CompareSeries {
  const inCohort = models.filter(model => model.source === 'aa' && model.current === true &&
    (cohort === UNKNOWN_VERSION ? !isKnownVersion(model.indexVersion) : model.indexVersion === cohort));
  const state = parseCompareState(new URLSearchParams(), inCohort, inCohort.map(model => model.id), metric);
  return buildCompareSeries({ models: inCohort, observations: [] }, { ...state, modelIds: inCohort.map(model => model.id), chart: metric, scale });
}

export function latestObservationDate(series: CompareSeries): string | null {
  const values = series.points.map(point => point.receipt.observedAt)
    .filter((value): value is string => Boolean(value && Number.isFinite(Date.parse(value))))
    .sort((a, b) => Date.parse(b) - Date.parse(a));
  return values[0] ?? null;
}

export function overviewObservationDate(models: ExplorerModel[], cohort: string): string | null {
  const values = models.filter(model => model.source === 'aa' && model.current === true &&
    (cohort === UNKNOWN_VERSION ? !isKnownVersion(model.indexVersion) : model.indexVersion === cohort))
    .map(model => model.observedAt)
    .filter((value): value is string => Boolean(value && Number.isFinite(Date.parse(value))))
    .sort((a, b) => Date.parse(b) - Date.parse(a));
  return values[0] ?? null;
}


const cohortOf=(models:ExplorerModel[],cohort:string,provider:string)=>
 models.filter(model=>model.indexVersion===cohort&&(!provider||(model.provider??'Unknown provider')===provider));
const measured=(metric:OverviewMetric)=>(model:ExplorerModel)=>typeof model.intelligence==='number'&&typeof measureOf(metric)(model)==='number';
/** The measure whose models this one opens on: cost, for all three, whenever any of these records has one. */
const openedBy=(rows:ExplorerModel[],metric:OverviewMetric)=>modelsFrom(metric,rows.some(measured('task-cost'))) as OverviewMetric;
/** The measure's own Pareto line, which can run through models the chart does not open on. */
export const overviewLine=(models:ExplorerModel[],metric:OverviewMetric,cohort:string,provider=''):string[]=>
 automaticFrontier(cohortOf(models,cohort,provider),measureOf(metric)).modelIds;
export function overviewSuggestions(models:ExplorerModel[],metric:OverviewMetric,cohort:string,provider=''):string[]{
  const rows=cohortOf(models,cohort,provider),measure=measureOf(openedBy(rows,metric));
  return [...new Set([...automaticFrontier(rows,measure).modelIds,...leadingLines(rows,measure)])];
}

/** The records this chart leaves out at these levels. */
export function overviewHidden(models:ExplorerModel[],metric:OverviewMetric,cohort:string,off:LevelsOff=DEFAULT_OFF):Set<ExplorerModel>{
 const hiddenBy=(by:OverviewMetric)=>levelsHidden(models,catalogLevel(()=>true),model=>model.indexVersion===cohort&&measured(by)(model),off);
 const from=openedBy(cohortOf(models,cohort,''),metric),hidden=hiddenBy(from);
 // The models this chart opens on decide first, so a level they keep is not taken away here.
 if(from!==metric)for(const model of hiddenBy(metric))if(!measured(from)(model))hidden.add(model);
 return hidden;
}
/** The Pareto line and the leading models, each with its reasoning levels: the same rule as Explore. */
export const overviewSelection=(models:ExplorerModel[],metric:OverviewMetric,cohort:string,provider=''):string[]=>
 expandSelectionToFamilies(models,overviewSuggestions(models,metric,cohort,provider));

/** The Levels menu's rows for one chart: how many current records it can draw at each level. */
export const overviewLevels=(models:readonly ExplorerModel[],metric:OverviewMetric,cohort:string)=>
 levelCounts(models.filter(model=>model.source==='aa'&&model.current===true&&model.indexVersion===cohort&&measured(metric)(model)).map(model=>model.reasoning));

/** Whether one index version has anything to show against this measure. */
export const overviewHas=(models:ExplorerModel[],metric:OverviewMetric,cohort:string)=>cohort!==UNKNOWN_VERSION&&buildOverviewSeries(models,metric,cohort).points.length>0;
/** The current models of one index version, and those of them without a time per task. */
export function overviewUntimed(models:readonly ExplorerModel[],cohort:string){
 const scored=models.filter(model=>model.source==='aa'&&model.current===true&&model.indexVersion===cohort&&typeof model.intelligence==='number');
 return {total:scored.length,models:scored.filter(model=>recordedSeconds(model.aaTaskSeconds)===null).map(({id,name})=>({id,name}))};
}
/** What one horizontal axis opens on, for the default levels and for Max on. */
export type OverviewOpening={selectedIds:string[];selectedWithMax:string[];levels:ReturnType<typeof overviewLevels>};
/** Everything Home's chart and its model search read from a model. A catalog record holds twice as much, most of it scores this chart has no axis for. */
const READ=['id','name','family','provider','reasoning','source','sourceModelId','current','intelligence','aaTaskCost','aaTaskSeconds','priceInput','priceOutput','priceBlended','outputSpeed',
 'detailAvailable','indexVersion','performancePrompt','observedAt','fetchedAt','sourceUrl','releaseDate'] as const satisfies ReadonlyArray<keyof ExplorerModel>;
export const overviewModel=(model:ExplorerModel):ExplorerModel=>Object.fromEntries(READ.filter(field=>field in model).map(field=>[field,model[field]])) as unknown as ExplorerModel;
/**
 * What Home's chart needs to draw each axis, at the default levels and with Max on, before the rest of the catalog is
 * there: the models it opens on and those its Pareto line runs through.
 */
export function buildOverviewInitial(models:ExplorerModel[],metric=defaultOverviewMetric(models)){
 const cohorts=overviewCohorts(models);
 const cohort=cohorts[0]??UNKNOWN_VERSION;
 const needed=new Set<string>();
 const open=(axis:OverviewMetric):OverviewOpening=>{
  const hidden=overviewHidden(models,axis,cohort),shown=models.filter(model=>!hidden.has(model));
  const select=(rows:ExplorerModel[])=>{
   if(cohort===UNKNOWN_VERSION)return [];
   const ids=overviewSelection(rows,axis,cohort);
   for(const id of [...ids,...overviewLine(rows,axis,cohort)])needed.add(id);
   return ids;
  };
  return {selectedIds:select(shown),selectedWithMax:select(models),levels:overviewLevels(models,axis,cohort)};
 };
 const openings=Object.fromEntries(OVERVIEW_METRICS.map(axis=>[axis,open(axis)])) as Record<OverviewMetric,OverviewOpening>;
 const cohortModels=models.filter(model=>model.source==='aa'&&model.current===true&&
  (cohort===UNKNOWN_VERSION?!isKnownVersion(model.indexVersion):model.indexVersion===cohort));
 return {
  models:models.filter(model=>needed.has(model.id)),metric,cohorts,openings,untimed:overviewUntimed(models,cohort),
  providers:[...new Set(cohortModels.map(model=>model.provider??'Unknown provider'))].sort((a,b)=>a.localeCompare(b)),
  withMeasure:cohortModels.filter(model=>metric==='task-cost'?typeof model.aaTaskCost==='number'&&model.aaTaskCost>0:typeof model.priceBlended==='number').length,
  cohortSize:cohortModels.length,
  observedAt:overviewObservationDate(cohortModels,cohort),
  costAvailable:overviewHas(models,'task-cost',cohort),timeAvailable:overviewHas(models,'task-time',cohort),
 };
}

export type OverviewInitial=ReturnType<typeof buildOverviewInitial>;
