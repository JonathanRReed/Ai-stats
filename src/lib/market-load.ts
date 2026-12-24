/**
 * Build-time inputs for /market, read only through the existing loaders.
 * One promise per build so the page and any future endpoint share the same rows.
 */
import {getModelPageRecords} from './model-pages-data';
import {getOpenRouterUsageSnapshot} from './openrouter-usage-server';
import {fetchOpenRouterEndpointSummaries, getPublicCatalogModels, type OpenRouterModel} from './supabase';
import {buildLatencySpeed, buildRoutePrices, buildUsageScore, recentUsage, usageTotals, type RouteCatalogRow} from './market-data';
import {OPENROUTER_IDS} from './usage-identities';

/** Routes are one request per model, so they are read for the models people use most. */
const ROUTED_MODELS = 60;
const USAGE_DAYS = 7;

async function load() {
  const [records, usage, catalogs] = await Promise.all([getModelPageRecords(), getOpenRouterUsageSnapshot(), getPublicCatalogModels()]);
  const catalog = catalogs.openRouterModels as unknown as RouteCatalogRow[];
  const listFetchedAt = catalog.map((row) => row.fetched_at).filter((value): value is string => Boolean(value)).sort().at(-1) ?? null;
  const recent = usage && recentUsage(usage.snapshot, USAGE_DAYS);
  const totals = usageTotals(recent ?? {rows: []});
  const tokens = (row: OpenRouterModel) => totals.get(row.canonical_slug ?? row.openrouter_id)?.tokens ?? 0;
  const used = catalogs.openRouterModels.filter((row) => tokens(row) > 0).sort((a, b) => tokens(b) - tokens(a));
  const routes = await fetchOpenRouterEndpointSummaries(used, ROUTED_MODELS);
  return {
    usageScore: buildUsageScore(records, recent, catalog, OPENROUTER_IDS),
    usageReceipt: usage?.receipt ?? null,
    routes: buildRoutePrices(catalog, routes, records),
    listFetchedAt,
    latency: buildLatencySpeed(records),
    recordCount: records.length,
    boundRecords: records.filter((record) => record.catalog.openRouterId).length,
  };
}

let cached: ReturnType<typeof load> | undefined;
export const getMarketData = () => cached ??= load().catch((error) => { cached = undefined; throw error; });
