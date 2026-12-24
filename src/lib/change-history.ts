/**
 * The committed log of score revisions and new results (public/data/change-history.json).
 *
 * Production builds run in a shallow clone, which holds one version of each snapshot and so cannot
 * tell what changed. The refresh job has every version, so it writes the differences down with
 * scripts/build-change-history.ts and the build only reads them. A file that is missing or damaged
 * reads as null, which the page shows as unknown and never as zero.
 */
import {readFile} from 'node:fs/promises';
import {diffHistory, type FirstRecorded, type HistoryVersion, type NewResult, type ScoreRevision} from './change-log-diff';

export const CHANGE_HISTORY_FILE = 'public/data/change-history.json';
/** Longer than the page's window, so a build some days after the last refresh still has all of it. */
export const CHANGE_HISTORY_DAYS = 100;

export type SourceHistory = {
  source: string;
  /** First and last retrieval AI Stats holds for this source. */
  firstFetchedAt: string;
  lastFetchedAt: string;
  revisions: Array<Omit<ScoreRevision, 'source'>>;
  newResults: Array<Omit<FirstRecorded, 'source'>>;
};
export type ChangeHistory = {schemaVersion: 1; /** UTC day the entries start on. */ since: string; sources: SourceHistory[]};

/** The last retrieval of each UTC day, so a score that moved twice in a day is one change from the day before. */
export function lastOfEachDay(versions: HistoryVersion[]): HistoryVersion[] {
  const days = new Map<string, HistoryVersion>();
  for (const version of versions) {
    const time = Date.parse(version.fetchedAt);
    if (!Number.isFinite(time)) continue;
    const day = new Date(time).toISOString().slice(0, 10), held = days.get(day);
    if (!held || Date.parse(held.fetchedAt) <= time) days.set(day, version);
  }
  return [...days].sort(([a], [b]) => a.localeCompare(b)).map(([, version]) => version);
}

/** The file names each source once, above its entries. */
function withoutSource<T extends {source: string}>(item: T): Omit<T, 'source'> {
  const entry: Partial<T> = {...item};
  delete entry.source;
  return entry as Omit<T, 'source'>;
}

/** Depends only on the versions passed in, so building twice from the same history gives the same file. */
export function buildChangeHistory(histories: HistoryVersion[][]): ChangeHistory {
  const kept = histories.map(lastOfEachDay).filter((versions) => versions.length > 0);
  const latest = Math.max(...kept.map((versions) => Date.parse(versions.at(-1)!.fetchedAt)));
  if (!Number.isFinite(latest)) throw new Error('No dated snapshot versions to compare');
  const since = new Date(latest - (CHANGE_HISTORY_DAYS - 1) * 86_400_000).toISOString().slice(0, 10);
  return {schemaVersion: 1, since, sources: kept.map((versions) => {
    const diff = diffHistory(versions);
    return {
      source: versions[0].source, firstFetchedAt: versions[0].fetchedAt, lastFetchedAt: versions.at(-1)!.fetchedAt,
      revisions: diff.revisions.filter((item) => item.afterFetchedAt >= since).map(withoutSource),
      newResults: diff.firstRecorded.filter((item) => item.fetchedAt >= since).map(withoutSource),
    };
  }).sort((a, b) => a.source.localeCompare(b.source))};
}

const object = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const dated = (value: unknown): value is string => typeof value === 'string' && Number.isFinite(Date.parse(value));
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const named = (row: Record<string, unknown>) => typeof row.benchmarkSlug === 'string' && typeof row.benchmarkName === 'string';
const result = (row: unknown): row is NewResult => object(row) && typeof row.model === 'string' && finite(row.score) && finite(row.rank) && finite(row.of);

/** The whole file or nothing: a log with a damaged part would count as fewer changes than there were. */
export function parseChangeHistory(raw: unknown): ChangeHistory | null {
  if (!object(raw) || raw.schemaVersion !== 1 || !dated(raw.since) || !Array.isArray(raw.sources) || !raw.sources.length) return null;
  const valid = raw.sources.every((source) => object(source) && typeof source.source === 'string' && dated(source.firstFetchedAt) && dated(source.lastFetchedAt)
    && Array.isArray(source.revisions) && source.revisions.every((row) => object(row) && named(row) && typeof row.model === 'string' && finite(row.before) && finite(row.after) && dated(row.afterFetchedAt))
    && Array.isArray(source.newResults) && source.newResults.every((row) => object(row) && named(row) && dated(row.fetchedAt) && Array.isArray(row.results) && row.results.length > 0 && row.results.every(result)));
  return valid ? raw as ChangeHistory : null;
}

export async function readChangeHistory(file = CHANGE_HISTORY_FILE): Promise<ChangeHistory | null> {
  try { return parseChangeHistory(JSON.parse(await readFile(file, 'utf8'))); } catch { return null; }
}
