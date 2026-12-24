/**
 * Pure builders for /changes and /changes.xml. Every entry comes from a recorded date: a source's
 * release date, AI Stats' first observation, or the retrieval that first held a result or a new
 * score. Nothing is interpolated, and what the build could not read stays null.
 */
import type {NewResult} from './change-log-diff';
import type {SourceHistory} from './change-history';
import {displayScale, formatScore, type BenchmarkRun} from './benchmark-pages';
import {formatPoints} from './format-utils';
import {displayLevel, displayName, modelNameParts, modelTitle} from './model-name-parts';

export type ChangeWindow = {start: string; end: string};
export type ChangeKind = 'models' | 'results' | 'revisions';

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
  name: string; provider: string; path: string | null;
  /** Highest effort first. */
  levels: ModelLevel[];
  /** The best level's Index, with the price and speed measured at that same level. */
  index: number | null; price: number | null; speed: number | null;
};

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
  for (const record of records) {
    if (record.current === false) continue;
    const released = day(record.releaseDate), seen = day(record.firstSeen);
    const releasedEarlier = released === null || released < window.start, onRelease = inWindow(released, window);
    if (!onRelease && !(releasedEarlier && inWindow(seen, window) && seen !== observationStart)) continue;
    const date = (onRelease ? released : seen) as string;
    const key = JSON.stringify([date, onRelease, record.provider, modelTitle(modelNameParts(record.name))]);
    const group = groups.get(key) ?? {date, added: !onRelease, members: []};
    group.members.push(record);
    groups.set(key, group);
  }
  return [...groups.values()].map(({date, added, members}) => {
    const step = (record: ModelRecord) => modelNameParts(record.name).effortStep ?? -1;
    const sorted = [...members].sort((a, b) => step(b) - step(a) || a.name.localeCompare(b.name));
    const best = sorted.reduce((held, record) => (record.index ?? -Infinity) > (held.index ?? -Infinity) ? record : held);
    const first = [...members].sort((a, b) => (a.firstSeen ?? '9').localeCompare(b.firstSeen ?? '9') || a.id.localeCompare(b.id))[0];
    return {
      id: `${added ? 'model-added' : 'model-release'}:${first.id}`, date, timestamp: stamp(added ? first.firstSeen as string : date), added,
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
  const known = names.model(row.model);
  return {name: known?.name ?? row.model.replace(/_unknown$/, '').replaceAll('_', ' '), lab: known?.lab ?? null, detail: row.detail};
};
const scoreUnit = (unit: string | null) => (unit === 'fraction' || unit === 'percent' || unit === 'points' ? unit : 'native');
export function scoreText(score: number, unit: string | null): string {
  const shown = displayScale(score, scoreUnit(unit));
  return shown.unit === 'percent' ? formatScore(shown.value, 'percent') : unit === 'elo' ? String(Math.round(score)) : unit === 'points' ? formatPoints(score) : formatScore(shown.value, shown.unit as BenchmarkRun['unit']);
}

/**
 * Old score, new score and the difference, all at one precision: the fewest decimals that keep the
 * difference between the two printed scores within a quarter of the real one.
 */
export function formatRevision(before: number, after: number, unit: string | null): {before: string; after: string; change: string} {
  const scale = unit === 'fraction' ? 100 : 1, suffix = unit === 'fraction' || unit === 'percent' ? '%' : '';
  const real = (after - before) * scale;
  for (let digits = unit === 'elo' ? 0 : 1; ; digits++) {
    const from = (before * scale).toFixed(digits), to = (after * scale).toFixed(digits), change = Number(to) - Number(from);
    if (digits < 12 && Math.abs(change - real) > Math.abs(real) / 4) continue;
    return {before: from + suffix, after: to + suffix, change: `${change < 0 ? '−' : '+'}${Math.abs(change).toFixed(digits)}`};
  }
}

const entry = (kind: string, date: string, fetchedAt: string, source: string, row: {benchmarkSlug: string; benchmarkName: string}, names: ChangeNames): BenchmarkChange => {
  const page = names.benchmark(row.benchmarkSlug);
  return {id: `${kind}:${date}|${source}|${row.benchmarkSlug}`, date, timestamp: stamp(fetchedAt), benchmark: page?.name ?? row.benchmarkName, path: page?.path ?? null, source: names.source(source)};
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

/** Revised scores per benchmark per day, largest move first. */
export function revisionChanges(histories: SourceHistory[], window: ChangeWindow, names: ChangeNames): RevisionChange[] {
  return histories.flatMap((history) => {
    const groups = new Map<string, {date: string; rows: SourceHistory['revisions']}>();
    for (const revision of history.revisions) {
      const date = day(revision.afterFetchedAt);
      if (!inWindow(date, window)) continue;
      const key = `${date}|${revision.benchmarkSlug}`, group = groups.get(key) ?? {date, rows: []};
      group.rows.push(revision);
      groups.set(key, group);
    }
    return [...groups.values()].map(({date, rows}) => ({
      ...entry('score-revised', date, rows[0].afterFetchedAt, history.source, rows[0], names),
      rows: [...rows].sort((a, b) => Math.abs(b.after - b.before) - Math.abs(a.after - a.before) || a.model.localeCompare(b.model))
        .map((row): RevisionRow => ({...subject(row, names), ...formatRevision(row.before, row.after, row.unit)})),
    }));
  }).sort((a, b) => a.benchmark.localeCompare(b.benchmark));
}

/* Days -------------------------------------------------------------------- */

/** Results and revisions are null when the build could not read the history, which is not the same as none. */
export type Changes = {models: ModelChange[]; results: ResultChange[] | null; revisions: RevisionChange[] | null};
export type ChangeDay = {date: string; models: ModelChange[]; results: ResultChange[]; revisions: RevisionChange[]};

/** Newest day first. A day with nothing on it is left out. */
export function groupByDay(changes: Changes): ChangeDay[] {
  const days = new Map<string, ChangeDay>();
  const on = (date: string) => days.get(date) ?? days.set(date, {date, models: [], results: [], revisions: []}).get(date)!;
  for (const item of changes.models) on(item.date).models.push(item);
  for (const item of changes.results ?? []) on(item.date).results.push(item);
  for (const item of changes.revisions ?? []) on(item.date).revisions.push(item);
  return [...days.values()].sort((a, b) => b.date.localeCompare(a.date));
}

const sum = (items: Array<{rows: unknown[]}> | null) => items && items.reduce((total, item) => total + item.rows.length, 0);
/** How many models, results and scores changed. Null is unknown and must never be printed as a number. */
export const changeCounts = (changes: Changes): Record<ChangeKind, number | null> =>
  ({models: changes.models.length, results: sum(changes.results), revisions: sum(changes.revisions)});

/* Feed -------------------------------------------------------------------- */

const xml = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
const listed = (texts: string[], limit = 20) => texts.slice(0, limit).join('; ') + (texts.length > limit ? `; and ${texts.length - limit} more.` : '.');
const label = (row: Subject) => displayName(row.name) + (row.detail ? ` (${displayLevel(row.detail)})` : '');

type FeedEntry = {id: string; date: string; timestamp: string; title: string; path: string | null; summary: string};
function feedEntries(group: ChangeDay): FeedEntry[] {
  return [
    ...group.models.map((item) => {
      const scores = item.levels.filter((level) => level.index !== null).map((level) => `${level.name ? `${level.name} ` : ''}${formatPoints(level.index as number)}`);
      const summary = [`${item.provider}.`, scores.length ? `AA Intelligence Index: ${scores.join(', ')}.` : null,
        item.added ? item.releaseDate ? `Released ${item.releaseDate}.` : 'Release date not recorded.' : null, 'Source: Artificial Analysis.'].filter(Boolean).join(' ');
      return {...item, title: `${item.added ? 'Model added' : 'Model released'}: ${item.name}`, summary};
    }),
    ...group.results.map((item) => ({...item, title: `${item.newBenchmark ? 'New benchmark' : 'New results recorded'}: ${item.benchmark}`,
      summary: `${listed(item.rows.map((row) => `${label(row)} ${row.score}, ranked ${row.rank} of ${row.of}`))} Source: ${item.source}.`})),
    ...group.revisions.map((item) => ({...item, title: `Scores revised: ${item.benchmark}`,
      summary: `${listed(item.rows.map((row) => `${label(row)}: ${row.before} → ${row.after}`))} Source: ${item.source}.`})),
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
