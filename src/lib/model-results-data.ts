/** Every model's benchmark results, built once per build from the same pages Benchmarks shows. */
import { getBenchmarkPageData } from './benchmark-pages-data';
import { getModelPageRecords } from './model-pages-data';
import { buildModelResults, type ModelResult } from './model-results';

let cached: Promise<Map<string, ModelResult[]>> | undefined;
export const getModelResults = (): Promise<Map<string, ModelResult[]>> =>
  (cached ??= Promise.all([getModelPageRecords(), getBenchmarkPageData()]).then(([records, pages]) => buildModelResults(records, pages))
    .catch((error) => { cached = undefined; throw error; }));
