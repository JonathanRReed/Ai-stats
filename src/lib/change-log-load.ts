/**
 * Build-time assembly of the change log from the existing loaders and the committed change history.
 * One promise per build so /changes and /changes.xml agree.
 */
import {getModelPageRecords} from './model-pages-data';
import {getModelCatalogData} from './model-catalog-data';
import {getBenchmarkPageData} from './benchmark-pages-data';
import {PUBLISHER_NAMES} from './publisher-evidence';
import {siteModelName} from './source-model-names';
import {readChangeHistory} from './change-history';
import {changeCounts, changeWindow, groupByDay, modelChanges, ratingChanges, resultChanges, revisionChanges, type Changes, type ChangeNames} from './change-log';

export const CHANGE_WINDOW_DAYS = 90;

async function load(now = new Date()) {
  const window = changeWindow(now, CHANGE_WINDOW_DAYS);
  const [records, catalog, benchmarks, history] = await Promise.all([getModelPageRecords(), getModelCatalogData(), getBenchmarkPageData(), readChangeHistory()]);

  const observed = catalog.aaModels.map((model) => model.first_seen?.slice(0, 10)).filter((value): value is string => Boolean(value)).sort();
  const pages = new Map(records.map((record) => [record.id, record.path]));
  const measured = new Map(catalog.records.map((record) => [record.id, record]));
  const models = modelChanges(catalog.aaModels.map((model) => {
    const record = measured.get(model.id);
    return {
      id: model.id, name: model.name ?? model.slug ?? model.id, provider: model.company_name ?? model.creator_name ?? 'Unknown lab', path: pages.get(model.id) ?? null,
      releaseDate: model.source_metadata?.release_date ?? null, firstSeen: model.first_seen ?? null, current: record?.current ?? null,
      index: record?.intelligence ?? null, price: record?.priceBlended ?? null, speed: record?.outputSpeed ?? null,
    };
  }), window, observed[0] ?? null);

  const benchmarkPages = new Map(benchmarks.map((page) => [page.slug, page]));
  const epochModels = new Map(catalog.epoch.epochModels.map((model) => [model.model_version, model]));
  // The history holds each publisher's own wording. Where two write it the same, the one that names the lab comes last and counts.
  const listed = new Map(catalog.publishers.models.map((model) => [model.sourceModelId, model]));
  const published = new Map(catalog.publishers.snapshots.flatMap((snapshot) => snapshot.records.map(({systemId, label}) => {
    const model = listed.get(systemId);
    return [label, {name: model?.family ?? label, lab: model?.provider && model.provider !== 'Unknown' ? model.provider : null}] as const;
  })).sort(([, a], [, b]) => Number(Boolean(a.lab)) - Number(Boolean(b.lab))));
  const names: ChangeNames = {
    benchmark: (slug) => benchmarkPages.get(slug) ?? null,
    model: (key) => {
      const epoch = epochModels.get(key), name = epoch?.display_name ?? epoch?.model_name;
      if (name) return {name, lab: epoch?.organization ?? null};
      // A name a publisher used before, such as LiveBench's ids.
      const spelled = siteModelName(key, catalog.ours);
      return published.get(key) ?? (spelled === key ? null : {name: spelled, lab: null});
    },
    source: (key) => key === 'epoch-ai' ? 'Epoch AI' : PUBLISHER_NAMES[key] ?? key,
  };
  const changes: Changes = {
    models,
    results: history && resultChanges(history.sources, window, names),
    revisions: history && revisionChanges(history.sources, window, names),
    ratings: history && ratingChanges(history.sources, window, names),
  };
  const days = groupByDay(changes);

  return {
    window, days, counts: changeCounts(changes), observationStart: observed[0] ?? null,
    sources: history?.sources.map((source) => ({name: names.source(source.source), first: source.firstFetchedAt, last: source.lastFetchedAt})) ?? null,
    /** The last day the history covers, when the snapshots in this build are newer than it. */
    behindSince: history && historyBehind(history.sources.map((source) => source.lastFetchedAt), catalog.epoch.fetchedAt ?? null),
    updated: days.flatMap((group) => [...group.models, ...group.results, ...group.revisions, ...group.ratings]).map((item) => item.timestamp).sort().at(-1) ?? now.toISOString(),
  };
}

/** The history's newest day when a snapshot was fetched on a later one, else null. */
export function historyBehind(fetched: string[], snapshot: string | null): string | null {
  const last = [...fetched].sort().at(-1)?.slice(0, 10) ?? null;
  return last && snapshot && snapshot.slice(0, 10) > last ? last : null;
}

let cached: ReturnType<typeof load> | undefined;
export const getChangeLog = () => cached ??= load().catch((error) => { cached = undefined; throw error; });
