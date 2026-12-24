/**
 * Pure builders for /changes and /changes.xml. Every entry comes from a recorded date: a source's
 * release date, AI Stats' first observation, or the retrieval that first held a result or a new
 * score. Nothing is interpolated, and what the build could not read stays null.
 */
import type {NewResult} from './change-log-diff';
import type {SourceHistory} from './change-history';
import {displayScale, formatScore, scoreDigits} from './benchmark-pages';
import {benchmarkName} from './benchmark-names';
import {formatPoints} from './format-utils';
import {number} from './measure-format';
import {displayLevel, displayName, modelNameParts, modelTitle, statedLevel} from './model-name-parts';

export type ChangeWindow = {start: string; end: string};
export type ChangeKind = 'models' | 'results' | 'revisions' | 'ratings';

const day = (value: string | null | undefined): string | null => {
  if (!value) return null;
  const time = Date.parse(value);
  return Number.isFinite(time) ? new Date(time).toISOString().slice(0, 10) : null;
};
const stamp = (value: string): string => new Date(Date.parse(value)).toISOString();
const inWindow = (date: string | null, window: ChangeWindow): date is string => date !== null && date >= window.start && date <= window.end;

/** A window of `days` UTC days ending on `now`. */
export const changeWindow = (now: Date, days: number): ChangeWindow => ({
  start: new Date(now.getTime() - (days - 1) * 86_400_000).toISOString().slice(0, 10),
  end: now.toISOString().slice(0, 10),
});

/* Models ------------------------------------------------------------------ */

export type ModelRecord = {
  id: string; name: string; provider: string; path: string | null; releaseDate: string | null; firstSeen: string | null;
  /** False once Artificial Analysis has replaced or withdrawn the record. */
  current: boolean | null;
  index: number | null; price: number | null; speed: number | null;
};
export type ModelLevel = {name: string | null; path: string | null; index: number | null};
export type ModelChange = {
  id: string; date: string; timestamp: string;
  /** Added: released before the window or on no recorded date, and first seen inside it. */
  added: boolean; releaseDate: string | null;
  /** A level of a model that was already out, so the row is not a new model. */
  newLevel: boolean;
  name: string; provider: string; path: string | null;
  /** Highest effort first. */
  levels: ModelLevel[];
  /** The best level's Index, with the price and speed measured at that same level. */
  index: number | null; price: number | null; speed: number | null;
};

const modelKey = (record: ModelRecord) => JSON.stringify([record.provider, modelTitle(modelNameParts(record.name))]);

/**
 * One entry per model, whatever number of effort levels it has. A model released inside the window
 * is listed on its release date. One released earlier, or on no recorded date, is listed on the day
 * AI Stats first saw it, except the day observation began, when every model was first seen at once.
 *
 * The id is the record of the level seen first, which the feed has always used for that level, so a
 * level that arrives later joins the entry without changing its id.
 */
export function modelChanges(records: ModelRecord[], window: ChangeWindow, observationStart: string | null): ModelChange[] {
  const groups = new Map<string, {date: string; added: boolean; members: ModelRecord[]}>();
  const sameModel = new Map<string, ModelRecord[]>();
  for (const record of records) {
    sameModel.set(modelKey(record), [...(sameModel.get(modelKey(record)) ?? []), record]);
    if (record.current === false) continue;
    const released = day(record.releaseDate), seen = day(record.firstSeen);
    const releasedEarlier = released === null || released < window.start, onRelease = inWindow(released, window);
    if (!onRelease && !(releasedEarlier && inWindow(seen, window) && seen !== observationStart)) continue;
    const date = (onRelease ? released : seen) as string;
    const key = JSON.stringify([date, onRelease, modelKey(record)]);
    const group = groups.get(key) ?? {date, added: !onRelease, members: []};
    group.members.push(record);
    groups.set(key, group);
  }
  return [...groups.values()].map(({date, added, members}) => {
    const step = (record: ModelRecord) => modelNameParts(record.name).effortStep ?? -1;
    const sorted = [...members].sort((a, b) => step(b) - step(a) || a.name.localeCompare(b.name));
    const best = sorted.reduce((held, record) => (record.index ?? -Infinity) > (held.index ?? -Infinity) ? record : held);
    const first = [...members].sort((a, b) => (a.firstSeen ?? '9').localeCompare(b.firstSeen ?? '9') || a.id.localeCompare(b.id))[0];
    const effort = (record: ModelRecord) => modelNameParts(record.name).effort;
    const earlier = (sameModel.get(modelKey(best)) ?? []).filter((record) => (day(record.releaseDate) ?? day(record.firstSeen) ?? date) < date);
    return {
      id: `${added ? 'model-added' : 'model-release'}:${first.id}`, date, timestamp: stamp(added ? first.firstSeen as string : date), added,
      newLevel: earlier.length > 0 && members.every((record) => effort(record) !== null && !earlier.some((other) => effort(other) === effort(record))),
      releaseDate: day(best.releaseDate), name: modelTitle(modelNameParts(best.name)), provider: best.provider, path: best.path,
      levels: sorted.map((record) => ({name: modelNameParts(record.name).effort, path: record.path, index: record.index})),
      index: best.index, price: best.price, speed: best.speed,
    };
  }).sort((a, b) => (b.index ?? -1) - (a.index ?? -1) || a.name.localeCompare(b.name));
}

/* Benchmarks -------------------------------------------------------------- */

/** What the current site knows about a benchmark or a model, for names and links. A retired benchmark has no page. */
export type ChangeNames = {
  benchmark: (slug: string) => {name: string; path: string} | null;
  model: (key: string) => {name: string; lab: string | null} | null;
  source: (key: string) => string;
};
/** Names and settings as recorded. The page and the feed each put them into words. */
type Subject = {name: string; lab: string | null; detail: string | null};
export type ResultRow = Subject & {score: string; rank: number; of: number};
export type RevisionRow = Subject & {before: string; after: string; change: string};
type BenchmarkChange = {id: string; date: string; timestamp: string; benchmark: string; path: string | null; source: string};
export type ResultChange = BenchmarkChange & {newBenchmark: boolean; rows: ResultRow[]};
export type RevisionChange = BenchmarkChange & {rows: RevisionRow[]};

const subject = (row: {model: string; detail: string | null}, names: ChangeNames): Subject => {
  const known = names.model(row.model), name = known?.name ?? row.model.replace(/_unknown$/, '').replaceAll('_', ' ');
  // Some sources give the level in the name and again beside it.
  const stated = statedLevel({reasoningEffort: row.detail}), repeated = stated?.effort && !stated.qualifiers.length && stated.effort === modelNameParts(name).effort;
  return {name, lab: known?.lab ?? null, detail: repeated ? null : row.detail};
};
/** A score with the digits its benchmark's own page gives it. */
export function scoreText(score: number, unit: string | null): string {
  const shown = displayScale(score, unit === 'fraction' || unit === 'percent' ? unit : 'native');
  return formatScore(shown.value, shown.unit);
}

/**
 * Old score, new score and the difference, all at one precision: the digits the benchmark's own page uses,
 * or more when the difference between the two printed scores would be over a quarter off the real one.
 */
export function formatRevision(before: number, after: number, unit: string | null): {before: string; after: string; change: string} {
  const scale = unit === 'fraction' ? 100 : 1, suffix = unit === 'fraction' || unit === 'percent' ? '%' : '';
  const real = (after - before) * scale, least = suffix ? 1 : 0;
  // Zeros at the end of both scores say nothing, and the page leaves them out too.
  let digits = Math.max(least, scoreDigits(after * scale));
  while (digits > least && [before, after].every((score) => (score * scale).toFixed(digits).endsWith('0'))) digits--;
  for (; ; digits++) {
    const from = Number((before * scale).toFixed(digits)), to = Number((after * scale).toFixed(digits)), change = to - from;
    if (digits < 12 && Math.abs(change - real) > Math.abs(real) / 4) continue;
    const text = number(digits).format;
    return {before: text(from) + suffix, after: text(to) + suffix, change: `${change < 0 ? '−' : '+'}${text(Math.abs(change))}`};
  }
}

const entry = (kind: string, date: string, fetchedAt: string, source: string, row: {benchmarkSlug: string; benchmarkName: string}, names: ChangeNames): BenchmarkChange => {
  const page = names.benchmark(row.benchmarkSlug);
  return {id: `${kind}:${date}|${source}|${row.benchmarkSlug}`, date, timestamp: stamp(fetchedAt), benchmark: page?.name ?? benchmarkName(row.benchmarkSlug, null, row.benchmarkName), path: page?.path ?? null, source: names.source(source)};
};

/** New results per benchmark per day, best place first. */
export function resultChanges(histories: SourceHistory[], window: ChangeWindow, names: ChangeNames): ResultChange[] {
  return histories.flatMap((history) => history.newResults.flatMap((group) => {
    const date = day(group.fetchedAt);
    if (!inWindow(date, window)) return [];
    const row = (result: NewResult): ResultRow => ({...subject(result, names), score: scoreText(result.score, result.unit), rank: result.rank, of: result.of});
    return [{...entry('results-recorded', date, group.fetchedAt, history.source, group, names), newBenchmark: group.newBenchmark, rows: group.results.map(row)}];
  })).sort((a, b) => Number(b.newBenchmark) - Number(a.newBenchmark) || a.rows[0].rank - b.rows[0].rank || a.benchmark.localeCompare(b.benchmark));
}

/** What a source calls a rating. Epoch AI records the arena's rating under its own metric name and no unit. */
const RATING_METRICS = ['Elo', 'Arena rating', 'Arena Score'];
/**
 * A rating is recomputed for every model each time a match or a vote comes in, so it moves at every update
 * with nobody correcting anything. Decided by the measure alone: how far it moved says nothing about why.
 */
export const isRating = (row: {unit: string | null; metric: string | null}): boolean => row.unit === 'elo' || RATING_METRICS.includes(row.metric ?? '');

/** Scores a source corrected, and ratings that moved, are two different kinds of news. */
export const revisionChanges = (histories: SourceHistory[], window: ChangeWindow, names: ChangeNames) => scoreChanges('score-revised', (row) => !isRating(row), histories, window, names);
export const ratingChanges = (histories: SourceHistory[], window: ChangeWindow, names: ChangeNames) => scoreChanges('ratings-moved', isRating, histories, window, names);

/** One entry per benchmark per day, largest move first. */
function scoreChanges(kind: string, keep: (row: SourceHistory['revisions'][number]) => boolean, histories: SourceHistory[], window: ChangeWindow, names: ChangeNames): RevisionChange[] {
  return histories.flatMap((history) => {
    const groups = new Map<string, {date: string; rows: SourceHistory['revisions']}>();
    for (const revision of history.revisions) {
      const date = day(revision.afterFetchedAt);
      if (!inWindow(date, window) || !keep(revision)) continue;
      const key = `${date}|${revision.benchmarkSlug}`, group = groups.get(key) ?? {date, rows: []};
      group.rows.push(revision);
      groups.set(key, group);
    }
    return [...groups.values()].map(({date, rows}) => ({
      ...entry(kind, date, rows[0].afterFetchedAt, history.source, rows[0], names),
      rows: [...rows].sort((a, b) => Math.abs(b.after - b.before) - Math.abs(a.after - a.before) || a.model.localeCompare(b.model))
        .map((row): RevisionRow => ({...subject(row, names), ...formatRevision(row.before, row.after, row.unit)})),
    }));
  }).sort((a, b) => a.benchmark.localeCompare(b.benchmark));
}

/* Days -------------------------------------------------------------------- */

/** Results, revisions and ratings are null when the build could not read the history, which is not the same as none. */
export type Changes = {models: ModelChange[]; results: ResultChange[] | null; revisions: RevisionChange[] | null; ratings: RevisionChange[] | null};
export type ChangeDay = {date: string; models: ModelChange[]; results: ResultChange[]; revisions: RevisionChange[]; ratings: RevisionChange[]};

/** Newest day first. A day with nothing on it is left out. */
export function groupByDay(changes: Changes): ChangeDay[] {
  const days = new Map<string, ChangeDay>();
  const on = (date: string) => days.get(date) ?? days.set(date, {date, models: [], results: [], revisions: [], ratings: []}).get(date)!;
  for (const item of changes.models) on(item.date).models.push(item);
  for (const item of changes.results ?? []) on(item.date).results.push(item);
  for (const item of changes.revisions ?? []) on(item.date).revisions.push(item);
  for (const item of changes.ratings ?? []) on(item.date).ratings.push(item);
  return [...days.values()].sort((a, b) => b.date.localeCompare(a.date));
}

const sum = (items: Array<{rows: unknown[]}> | null) => items && items.reduce((total, item) => total + item.rows.length, 0);
/** How many models are new, and how many results, scores and ratings changed. Null is unknown and must never be printed as a number. */
export const changeCounts = (changes: Changes): Record<ChangeKind, number | null> =>
  ({models: changes.models.filter((item) => !item.newLevel).length, results: sum(changes.results), revisions: sum(changes.revisions), ratings: sum(changes.ratings)});

/* Feed -------------------------------------------------------------------- */

const xml = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
const listed = (texts: string[], limit = 20) => texts.slice(0, limit).join('; ') + (texts.length > limit ? `; and ${texts.length - limit} more.` : '.');
const label = (row: Subject) => displayName(row.name) + (row.detail ? ` (${displayLevel(row.detail)})` : '');

type FeedEntry = {id: string; date: string; timestamp: string; title: string; path: string | null; summary: string};
const scoreEntry = (what: string, item: RevisionChange): FeedEntry => ({...item, title: `${what}: ${item.benchmark}`,
  summary: `${listed(item.rows.map((row) => `${label(row)}: ${row.before} → ${row.after}`))} Source: ${item.source}.`});
function feedEntries(group: ChangeDay): FeedEntry[] {
  return [
    ...group.models.map((item) => {
      const scores = item.levels.filter((level) => level.index !== null).map((level) => `${level.name ? `${level.name} ` : ''}${formatPoints(level.index as number)}`);
      const summary = [`${item.provider}.`, scores.length ? `AA Intelligence Index: ${scores.join(', ')}.` : null,
        item.added ? item.releaseDate ? `Released ${item.releaseDate}.` : 'Release date not recorded.' : null, 'Source: Artificial Analysis.'].filter(Boolean).join(' ');
      return {...item, title: item.newLevel ? `New level: ${item.name} ${item.levels.map((level) => level.name).join(', ')}` : `${item.added ? 'Model added' : 'Model released'}: ${item.name}`, summary};
    }),
    ...group.results.map((item) => ({...item, title: `${item.newBenchmark ? 'New benchmark' : 'New results recorded'}: ${item.benchmark}`,
      summary: `${listed(item.rows.map((row) => `${label(row)} ${row.score}, ranked ${row.rank} of ${row.of}`))} Source: ${item.source}.`})),
    ...group.revisions.map((item) => scoreEntry('Scores revised', item)),
    ...group.ratings.map((item) => scoreEntry('Ratings moved', item)),
  ];
}

/** Atom 1.0 feed of the newest entries. An entry's id holds its own year, so it stays the same into the next one. */
export function atomFeed(days: ChangeDay[], options: {origin: string; pagePath: string; feedPath: string; updated: string; limit?: number}): string {
  const host = new URL(options.origin).host;
  const absolute = (path: string) => new URL(path, options.origin).href;
  const body = days.flatMap(feedEntries).slice(0, options.limit ?? 200).map((item) => [
    '  <entry>',
    `    <id>tag:${host},${item.date.slice(0, 4)}:changes/${xml(encodeURIComponent(item.id))}</id>`,
    `    <title>${xml(item.title)}</title>`,
    `    <link rel="alternate" href="${xml(absolute(item.path ?? `${options.pagePath}#day-${item.date}`))}"/>`,
    `    <updated>${item.timestamp}</updated>`,
    `    <summary>${xml(item.summary)}</summary>`,
    '  </entry>',
  ].join('\n'));
  return [
    '<?xml version="1.0" encoding="utf-8"?>',
    '<feed xmlns="http://www.w3.org/2005/Atom">',
    '  <title>AI Stats: what changed</title>',
    '  <subtitle>New models, new benchmark results and revised scores.</subtitle>',
    `  <id>${xml(absolute(options.pagePath))}</id>`,
    `  <link rel="self" type="application/atom+xml" href="${xml(absolute(options.feedPath))}"/>`,
    `  <link rel="alternate" type="text/html" href="${xml(absolute(options.pagePath))}"/>`,
    `  <updated>${options.updated}</updated>`,
    '  <author><name>Jonathan R. Reed</name></author>',
    ...body,
    '</feed>',
    '',
  ].join('\n');
}
