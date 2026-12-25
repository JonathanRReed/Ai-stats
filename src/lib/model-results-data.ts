/** Every model's benchmark results, built once per build from the same pages Benchmarks shows. */
import { getBenchmarkPageData } from './benchmark-pages-data';
import { getModelCatalogData } from './model-catalog-data';
import { getModelPageRecords } from './model-pages-data';
import type { ModelPageRecord } from './model-pages';
import { buildLevelPanels, buildModelResults, indexTaskCosts, type ShownFacts } from './model-results';

async function load() {
  const [records, pages, catalog] = await Promise.all([getModelPageRecords(), getBenchmarkPageData(), getModelCatalogData()]);
  const taskCosts = indexTaskCosts(catalog.records), results = buildModelResults(records, pages, taskCosts);
  const releaseDates = new Map(catalog.records.flatMap((model) => model.source === 'aa' && model.releaseDate ? [[model.id, model.releaseDate] as const] : []));
  const factsOf = ({ id, slug }: Pick<ModelPageRecord, 'id' | 'slug'>): ShownFacts =>
    ({ results: results.get(slug) ?? [], taskCostUsd: taskCosts.get(id) ?? null, releaseDate: releaseDates.get(id) ?? null });
  return { factsOf, panels: buildLevelPanels(records, pages) };
}
let cached: ReturnType<typeof load> | undefined;
export const getModelResults = (): ReturnType<typeof load> => (cached ??= load().catch((error) => { cached = undefined; throw error; }));
