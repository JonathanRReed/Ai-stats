/** Every model's benchmark results, built once per build from the same pages Benchmarks shows. */
import { getBenchmarkPageData } from './benchmark-pages-data';
import { getModelCatalogData } from './model-catalog-data';
import { getModelPageRecords } from './model-pages-data';
import { buildLevelPanels, buildModelResults, indexTaskCosts } from './model-results';

async function load() {
  const [records, pages, catalog] = await Promise.all([getModelPageRecords(), getBenchmarkPageData(), getModelCatalogData()]);
  return { results: buildModelResults(records, pages, indexTaskCosts(catalog.records)), panels: buildLevelPanels(records, pages) };
}
let cached: ReturnType<typeof load> | undefined;
export const getModelResults = (): ReturnType<typeof load> => (cached ??= load().catch((error) => { cached = undefined; throw error; }));
