/**
 * Loads the enriched model set once per build and turns it into page records.
 * Shared by the model pages, the per-model JSON endpoints, the sitemap, and
 * llms-full.txt so every surface describes the same rows.
 */
import { withReviewedRoutes } from './catalog-bindings';
import { enrichModelsWithPublicCatalogData, fetchOpenRouterEndpointSummaries, getPublicCatalogModels } from './supabase';
import { OPENROUTER_IDS } from './usage-identities';
import { getModelCatalogData } from './model-catalog-data';
import { getPublicPoliBenchSnapshot } from './polibench-snapshot';
import { buildModelPageRecords, type ModelPageRecord } from './model-pages';

const load = async (): Promise<ModelPageRecord[]> => {
  const [catalog, publicCatalogs, poliBench] = await Promise.all([
    getModelCatalogData(),
    getPublicCatalogModels(),
    getPublicPoliBenchSnapshot(),
  ]);
  const {currentAaModels:baseModels,epoch:epochEvidence}=catalog;
  const bindings = withReviewedRoutes(catalog.bindings, baseModels, OPENROUTER_IDS);
  const matched = new Set(Object.values(bindings).map((binding) => binding.openrouter));
  const routed = publicCatalogs.openRouterModels.filter((row) => matched.has(row.openrouter_id));
  const openRouterEndpointSummaries = await fetchOpenRouterEndpointSummaries(routed, routed.length);
  const models = enrichModelsWithPublicCatalogData(baseModels, { ...publicCatalogs, openRouterEndpointSummaries }, bindings);
  return buildModelPageRecords(models, {
    epochBenchmarks: epochEvidence.epochBenchmarks,
    epochRuns: epochEvidence.epochRuns,
    publisherRuns: catalog.publishers.runs,
    poliBench,
    verifiedBindings:bindings,
  });
};

let cached: Promise<ModelPageRecord[]> | undefined;
export const getModelPageRecords = (): Promise<ModelPageRecord[]> =>
  (cached ??= load().catch((error) => { cached = undefined; throw error; }));
