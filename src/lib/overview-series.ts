import {automaticFrontier} from './automatic-selection';
import { buildCompareSeries, type CompareSeries, type ExplorerModel } from './compare-series';
import { parseCompareState } from './compare-state';
import {expandSelectionToFamilies} from './compare-family-lines';
import {compareIndexVersions} from './index-version';
import {leadingLines} from './leading-lines';
import {catalogLevel,hiddenMax} from './max-reasoning';

export const OVERVIEW_METRICS = ['task-cost', 'cost-intelligence'] as const;
export type OverviewMetric = typeof OVERVIEW_METRICS[number];
export const UNKNOWN_VERSION = 'unknown';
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


export function overviewSuggestions(models:ExplorerModel[],metric:OverviewMetric,cohort:string,provider=''):string[]{
  const rows=models.filter(model=>model.indexVersion===cohort&&(!provider||(model.provider??'Unknown provider')===provider));
  const cost=(model:ExplorerModel)=>metric==='task-cost'?model.aaTaskCost:model.priceBlended;
  return [...new Set([...automaticFrontier(rows,cost).modelIds,...leadingLines(rows,cost)])];
}

/** The Max records this chart leaves out until "Max reasoning" is on. */
export function overviewHiddenMax(models:ExplorerModel[],metric:OverviewMetric,cohort:string):Set<ExplorerModel>{
 const cost=(model:ExplorerModel)=>metric==='task-cost'?model.aaTaskCost:model.priceBlended;
 return hiddenMax(models,catalogLevel(model=>model.indexVersion===cohort&&typeof model.intelligence==='number'&&typeof cost(model)==='number'));
}
/** The Pareto line and the leading models, each with its reasoning levels: the same rule as Explore. */
export const overviewSelection=(models:ExplorerModel[],metric:OverviewMetric,cohort:string,provider=''):string[]=>
 expandSelectionToFamilies(models,overviewSuggestions(models,metric,cohort,provider));

export function buildOverviewInitial(models:ExplorerModel[],metric=defaultOverviewMetric(models)){
 const cohorts=overviewCohorts(models);
 const cohort=cohorts[0]??UNKNOWN_VERSION;
 const hidden=overviewHiddenMax(models,metric,cohort);
 const select=(rows:ExplorerModel[])=>cohort===UNKNOWN_VERSION?[]:overviewSelection(rows,metric,cohort);
 const selectedIds=select(models.filter(model=>!hidden.has(model))),selectedWithMax=select(models);
 const selected=new Set([...selectedIds,...selectedWithMax]);
 const cohortModels=models.filter(model=>model.source==='aa'&&model.current===true&&
  (cohort===UNKNOWN_VERSION?!isKnownVersion(model.indexVersion):model.indexVersion===cohort));
 return {
  models:models.filter(model=>selected.has(model.id)),metric,cohorts,selectedIds,selectedWithMax,
  providers:[...new Set(cohortModels.map(model=>model.provider??'Unknown provider'))].sort((a,b)=>a.localeCompare(b)),
  withMeasure:cohortModels.filter(model=>metric==='task-cost'?typeof model.aaTaskCost==='number'&&model.aaTaskCost>0:typeof model.priceBlended==='number').length,
  cohortSize:cohortModels.length,
  observedAt:overviewObservationDate(cohortModels,cohort),
  costAvailable:cohort!==UNKNOWN_VERSION&&buildOverviewSeries(models,'task-cost',cohort).points.length>0,
 };
}

export type OverviewInitial=ReturnType<typeof buildOverviewInitial>;
