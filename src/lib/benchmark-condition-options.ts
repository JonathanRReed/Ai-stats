import {epochScoreKey} from './compare-series';
import {epochConditionKey,type EpochObservation} from './epoch-observations';
export function benchmarkConditionOptions(rows:EpochObservation[],scoreMetricKey:string|null):string[]{
 return [...new Set(rows.filter(row=>typeof row.value==='number'&&Number.isFinite(row.value)&&(!scoreMetricKey||epochScoreKey(row)===scoreMetricKey)).map(row=>epochConditionKey(row.conditions, row.sourceKey)))].sort();
}
