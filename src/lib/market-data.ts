/**
 * Pure builders for the /market page. Every join here is an exact identity match; no name is ever guessed.
 *
 * - Usage versus score joins an AA model to OpenRouter through the reviewed binding its record carries
 *   (catalog.openRouterId) or the reviewed list in usage-identities.ts, then to the daily usage dataset
 *   through that OpenRouter model's own permaslug. OpenRouter does not split tokens by effort level, so
 *   a model has one point, at the level Home shows for it: the best below Max, or the best of all with "Max reasoning" on.
 * - Route prices compare the lab's own OpenRouter route with the cheapest one for the same model id.
 * - Latency versus speed uses two Artificial Analysis measurements from the same record.
 */
import type {ModelPageRecord} from './model-pages';
import type {UsageSnapshot} from './openrouter-usage';
import {modelDisplayFacets} from './compare-catalog';
import {answerWait} from './compare-measures';
import {modelNameParts, modelTitle} from './model-name-parts';
import {blendedPrice, type PricedRoute} from './openrouter-routes';
import {CHANGES_PATH, MARKET_PATH} from './site-routes';
import {datasetMetadata} from './dataset-metadata';
import {standingLevels} from './market-chart';

/** The routes this lane adds. The lead wires nav, sitemap and cross-links from this list. */
export const marketLaneRoutes = (): {path: string; title: string; kind: 'page' | 'feed'}[] => [
  {path: MARKET_PATH, title: 'Usage, speed and price', kind: 'page'},
  {path: CHANGES_PATH, title: 'New AI models', kind: 'page'},
  {path: `${CHANGES_PATH}.xml`, title: 'What changed (Atom feed)', kind: 'feed'},
];

export type MarketRecord = Pick<ModelPageRecord, 'id' | 'name' | 'provider' | 'path' | 'aaSlug' | 'lastSeen' | 'aaEvidenceNote' | 'indexes' | 'speed'> & {
  catalog: Pick<ModelPageRecord['catalog'], 'openRouterId'>;
};

const metricValue = (group: {key: string; value: number | null}[], key: string): number | null => {
  const value = group.find((metric) => metric.key === key)?.value;
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
};

const aaSourceUrl = (record: Pick<MarketRecord, 'aaSlug'>): string =>
  record.aaSlug ? `https://artificialanalysis.ai/models/${encodeURIComponent(record.aaSlug)}` : 'https://artificialanalysis.ai/';

/** The last `days` days of a snapshot, so a model a year old and one a month old are counted over the same time. */
export function recentUsage(snapshot: UsageSnapshot, days: number): UsageSnapshot {
  const first = new Date(Date.parse(`${snapshot.endDate}T00:00:00Z`) - (days - 1) * 864e5).toISOString().slice(0, 10);
  if (first <= snapshot.startDate) return snapshot;
  return {...snapshot, startDate: first, rows: snapshot.rows.filter((row) => row.date >= first), missingDays: snapshot.missingDays.filter((day) => day >= first)};
}

export type UsageTotal = {permaslug: string; tokens: number; daysListed: number};

/** Sum each model's daily token buckets across the snapshot window. "other" is not a model. */
export function usageTotals(snapshot: Pick<UsageSnapshot, 'rows'>): Map<string, UsageTotal> {
  const totals = new Map<string, {tokens: bigint; days: Set<string>}>();
  for (const row of snapshot.rows) {
    if (row.modelPermaslug === 'other') continue;
    const entry = totals.get(row.modelPermaslug) ?? {tokens: 0n, days: new Set<string>()};
    entry.tokens += BigInt(row.totalTokens);
    entry.days.add(row.date);
    totals.set(row.modelPermaslug, entry);
  }
  return new Map([...totals].map(([permaslug, entry]) => [permaslug, {permaslug, tokens: Number(entry.tokens), daysListed: entry.days.size}]));
}

function withFreeRoute(totals: Map<string, UsageTotal>, permaslug: string): UsageTotal | null {
  const own = totals.get(permaslug), free = totals.get(`${permaslug}:free`);
  if (!own || !free) return own ?? free ?? null;
  return {permaslug, tokens: own.tokens + free.tokens, daysListed: Math.max(own.daysListed, free.daysListed)};
}

export type OpenRouterCatalogRow = {openrouter_id: string; canonical_slug?: string | null; name?: string | null};

export type UsageScorePoint = {
  id: string; name: string; provider: string; path: string; family: string; reasoning: string;
  openRouterId: string; permaslug: string; tokens: number; daysListed: number;
  intelligenceIndex: number; observedAt: string | null; sourceUrl: string;
  /** The records that can stand for the model, best first. The last one is the default, and is what the fields above say. */
  levels: {name: string; path: string; index: number; level: string}[];
};

export type UsageScoreExclusion = 'no-openrouter-binding' | 'not-in-usage-dataset';

export type UsageScoreResult = {
  points: UsageScorePoint[];
  scoredModels: number;
  usageModels: number;
  excluded: Record<UsageScoreExclusion, number>;
  window: {startDate: string; endDate: string; asOf: string; missingDays: number} | null;
};

/** What one Index task cost, by record id. It settles which of two tied levels stands for a model. */
export type TaskCosts = ReadonlyMap<string, number>;

/** The records that can stand for each model with a score, best first, keyed by lab and name. */
function scoredModels(records: MarketRecord[], costs: TaskCosts): {record: MarketRecord; level: string}[][] {
  const model = (record: MarketRecord) => `${record.provider}\n${modelTitle(modelNameParts(record.name))}`;
  const levels = standingLevels(records, (record) => ({model: model(record), score: metricValue(record.indexes, 'aa_intelligence_index'), cost: costs.get(record.id), level: modelDisplayFacets(record.name).reasoning}));
  return [...Map.groupBy(levels, ([record]) => model(record)).values()].map((own) => own.map(([record, level]) => ({record, level})));
}

/**
 * Exact joins only. A model joins usage when its reviewed OpenRouter id, or that OpenRouter model's
 * canonical permaslug, is literally a key in the usage dataset. OpenRouter counts a model's free route
 * apart, as the same key with ":free" after it, so the two are added.
 */
export function buildUsageScore(records: MarketRecord[], snapshot: UsageSnapshot | null, catalog: OpenRouterCatalogRow[], reviewed: Readonly<Record<string, string>> = {}, costs: TaskCosts = new Map()): UsageScoreResult {
  const scored = scoredModels(records, costs);
  const totals = snapshot ? usageTotals(snapshot) : new Map<string, UsageTotal>();
  const permaslugs = new Map(catalog.filter((row) => row.canonical_slug).map((row) => [row.openrouter_id, row.canonical_slug as string]));
  const excluded: Record<UsageScoreExclusion, number> = {'no-openrouter-binding': 0, 'not-in-usage-dataset': 0};
  const points: UsageScorePoint[] = [];
  for (const own of scored) {
    const {record} = own.at(-1)!;
    const title = modelTitle(modelNameParts(record.name));
    const openRouterId = own.map((at) => at.record.catalog.openRouterId).find(Boolean) ?? (Object.hasOwn(reviewed, title) ? reviewed[title] : null);
    if (!openRouterId) { excluded['no-openrouter-binding']++; continue; }
    const candidates = [permaslugs.get(openRouterId), openRouterId].filter((key): key is string => Boolean(key));
    const usage = candidates.map((key) => withFreeRoute(totals, key)).find((value): value is UsageTotal => value !== null);
    if (!usage || usage.tokens <= 0) { excluded['not-in-usage-dataset']++; continue; }
    const facets = modelDisplayFacets(record.name);
    points.push({
      id: record.id, name: title, provider: record.provider, path: record.path, family: facets.family, reasoning: facets.reasoning,
      openRouterId, permaslug: usage.permaslug, tokens: usage.tokens, daysListed: usage.daysListed,
      intelligenceIndex: metricValue(record.indexes, 'aa_intelligence_index') as number,
      observedAt: record.lastSeen, sourceUrl: aaSourceUrl(record),
      levels: own.map(({record: at, level}) => ({name: at.name, path: at.path, index: metricValue(at.indexes, 'aa_intelligence_index') as number, level})),
    });
  }
  points.sort((a, b) => b.tokens - a.tokens || a.name.localeCompare(b.name));
  return {
    points, scoredModels: scored.length, usageModels: totals.size, excluded,
    window: snapshot ? {startDate: snapshot.startDate, endDate: snapshot.endDate, asOf: snapshot.asOf, missingDays: snapshot.missingDays.length} : null,
  };
}

export type RouteSummaryRow = {
  openrouter_id: string; provider_count?: number | null;
  cheapest_route?: PricedRoute | null; own_route?: PricedRoute | null; fetched_at?: string | null;
};

/** The lab's price on OpenRouter, the cheapest single route's price, and the share saved: below zero when the route asks more. */
export type PricePair = {lab: number; cheapest: number; gap: number};

export type RoutePriceRow = {
  openRouterId: string; name: string; family: string;
  input: PricePair; output: PricePair;
  /** What the model's own page gives as its price, which can differ from what the lab asks on OpenRouter that day. */
  list: {input: number | null; output: number | null; seenAt: string | null};
  /** Share saved on three input tokens for each output token; the sort key. Zero when nobody undercuts the lab. */
  saving: number;
  /** Who runs the cheapest route, and the precision it states. */
  provider: string; quantization: string | null;
  providerCount: number | null; routeFetchedAt: string | null;
  path: string | null; openRouterUrl: string;
};

export type RoutePriceResult = {rows: RoutePriceRow[]; withoutLabRoute: number};

const pricePair = (lab: number, cheapest: number): PricePair => ({lab, cheapest, gap: (lab - cheapest) / lab});

const openRouterDisplayName = (name: string | null | undefined, id: string): string => {
  const value = (name ?? '').trim();
  return value ? value.replace(/^[^:]{1,40}:\s+/, '') : id;
};

/** One row per OpenRouter model that its own lab sells there, against the cheapest single route. */
export function buildRoutePrices(catalog: OpenRouterCatalogRow[], summaries: RouteSummaryRow[], records: (Pick<MarketRecord, 'path' | 'catalog'> & Partial<Pick<ModelPageRecord, 'pricing' | 'lastSeen'>>)[]): RoutePriceResult {
  const byId = new Map(catalog.map((row) => [row.openrouter_id, row]));
  const pages = new Map(records.flatMap((record) => record.catalog.openRouterId ? [[record.catalog.openRouterId, record] as const] : []));
  const rows = summaries.flatMap((summary): RoutePriceRow[] => {
    const {own_route: own, cheapest_route: cheapest} = summary, listing = byId.get(summary.openrouter_id);
    if (!own || !cheapest || !listing) return [];
    const name = openRouterDisplayName(listing.name, summary.openrouter_id), page = pages.get(summary.openrouter_id);
    const listed = (key: string) => metricValue(page?.pricing ?? [], key) || null;
    return [{
      openRouterId: summary.openrouter_id, name, family: modelDisplayFacets(name).family,
      input: pricePair(own.input, cheapest.input), output: pricePair(own.output, cheapest.output),
      list: {input: listed('price_1m_input_tokens'), output: listed('price_1m_output_tokens'), seenAt: page?.lastSeen ?? null},
      saving: 1 - blendedPrice(cheapest) / blendedPrice(own),
      provider: cheapest.provider, quantization: cheapest.quantization,
      providerCount: summary.provider_count ?? null, routeFetchedAt: summary.fetched_at ?? null,
      path: page?.path ?? null,
      openRouterUrl: `https://openrouter.ai/${summary.openrouter_id}`,
    }];
  });
  rows.sort((a, b) => b.saving - a.saving || a.name.localeCompare(b.name) || a.openRouterId.localeCompare(b.openRouterId));
  return {rows, withoutLabRoute: summaries.length - rows.length};
}

/** Log-scale positions in percent for a shared price axis. Zero and missing prices have no position. */
export function logAxis(values: (number | null)[]): {min: number; max: number; position: (value: number | null) => number | null; ticks: {value: number; position: number}[]} | null {
  const positive = values.filter((value): value is number => value !== null && value > 0);
  if (!positive.length) return null;
  let low = Math.floor(Math.log10(Math.min(...positive))), high = Math.ceil(Math.log10(Math.max(...positive)));
  if (low === high) { low -= 1; high += 1; }
  const position = (value: number | null) => value === null || value <= 0 ? null : ((Math.log10(value) - low) / (high - low)) * 100;
  const ticks = [];
  for (let exponent = low; exponent <= high; exponent++) ticks.push({value: 10 ** exponent, position: ((exponent - low) / (high - low)) * 100});
  return {min: 10 ** low, max: 10 ** high, position, ticks};
}

export type LatencySpeedPoint = {
  id: string; name: string; provider: string; path: string; family: string; reasoning: string;
  answerSeconds: number; speed: number; index: number | null; cost: number | null; observedAt: string | null; sourceUrl: string; note: string;
};

export type LatencySpeedResult = {points: LatencySpeedPoint[]; missing: number; notes: string[]};

export function buildLatencySpeed(records: MarketRecord[], costs: TaskCosts = new Map()): LatencySpeedResult {
  const points: LatencySpeedPoint[] = [];
  let missing = 0;
  for (const record of records) {
    const answerSeconds = answerWait(record.speed);
    const speed = metricValue(record.speed, 'median_output_tokens_per_second');
    if (answerSeconds === null || speed === null || speed <= 0) { missing++; continue; }
    const facets = modelDisplayFacets(record.name);
    points.push({id: record.id, name: record.name, provider: record.provider, path: record.path, family: facets.family, reasoning: facets.reasoning,
      answerSeconds, speed, index: metricValue(record.indexes, 'aa_intelligence_index'), cost: costs.get(record.id) ?? null, observedAt: record.lastSeen, sourceUrl: aaSourceUrl(record), note: record.aaEvidenceNote});
  }
  points.sort((a, b) => a.answerSeconds - b.answerSeconds || b.speed - a.speed || a.name.localeCompare(b.name));
  return {points, missing, notes: [...new Set(points.map((point) => point.note))]};
}

export type PageDataset = {id: string; name: string; description: string; isBasedOn: string[]; dateModified: string | null; variables: string[]; license?: string};

/** Dataset and breadcrumb nodes appended to the Layout's page graph, one Dataset per chart. */
export function pageJsonLd(page: {url: string; name: string; datasets: PageDataset[]}, origin: string, author: Record<string, unknown>): Record<string, unknown>[] {
  return [
    ...page.datasets.map((dataset) => ({
      '@type': 'Dataset',
      '@id': `${page.url}#${dataset.id}`,
      name: dataset.name,
      description: dataset.description,
      url: `${page.url}#${dataset.id}`,
      creator: author,
      ...datasetMetadata(origin, dataset.license),
      isBasedOn: dataset.isBasedOn,
      ...(dataset.dateModified ? {dateModified: dataset.dateModified} : {}),
      variableMeasured: dataset.variables.map((name) => ({'@type': 'PropertyValue', name})),
      inLanguage: 'en-US',
    })),
    {
      '@type': 'BreadcrumbList',
      '@id': `${page.url}#breadcrumb`,
      itemListElement: [
        {'@type': 'ListItem', position: 1, name: 'AI Stats', item: `${origin}/`},
        {'@type': 'ListItem', position: 2, name: page.name, item: page.url},
      ],
    },
  ];
}

export {axisScale, type AxisScale} from './market-axis';
