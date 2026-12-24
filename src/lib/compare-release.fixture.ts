import {measurementRevision} from '../../scripts/release-json.mjs';
import {releaseDatasetRevision} from '../../scripts/app-release.mjs';
import {AUTOMATIC_SELECTION_POLICY} from './automatic-selection';
import {compactCatalog} from './compare-delivery';
import type {TaskTimePart} from './compare-task-time';
import {availableCompareCharts,availableAaMetrics,buildComparePresets} from './compare-presets';
const rows=['a','b'].map(id=>({id,name:id,family:id,source:'aa' as const,sourceModelId:id,current:true,intelligence:42,priceBlended:1,indexVersion:'4.3'}));
export const fixture=()=>{const base={schemaVersion:'ai-stats-compare-release.v4',generatedAt:'2026-10-02T12:00:00.000Z',models:rows,defaultModelIds:['a','b'],benchmarks:[],
 sources:[{sourceKey:'artificial-analysis',fetchedAt:'2026-10-02T12:00:00.000Z',publishedAt:null,observedAt:null,contentHash:null,snapshotId:null,status:'healthy',available:true}],delivery:{automaticSelectionPolicy:AUTOMATIC_SELECTION_POLICY,frontierPolicy:'compatible-cohort-frontier.v1',revision:measurementRevision(rows),catalog:compactCatalog(rows),presets:buildComparePresets(rows),charts:availableCompareCharts(rows),aaMetrics:availableAaMetrics(rows),suggestedModelIds:{'task-cost':['a','b'],'cost-intelligence':['a','b'],'speed-intelligence':['a','b'],price:[], 'total-cost':['a','b']},suggestionFrontierCounts:{'task-cost':{total:2,truncated:false},'cost-intelligence':{total:2,truncated:false},'speed-intelligence':{total:2,truncated:false},'total-cost':{total:2,truncated:false}},taskTime:{readAt:null,seconds:[],rank:null,withMax:{suggested:[],leading:[],total:0},withoutMax:{suggested:[],leading:[],total:0}} as TaskTimePart}};return {...base,datasetRevision:releaseDatasetRevision(base,[])};};
