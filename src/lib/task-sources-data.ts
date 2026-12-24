/** Build-time reader for the per-task sources. The page gets plain rows and merges them itself. */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { getModelCatalogData } from './model-catalog-data';
import { buildTaskEntries, TASK_SOURCES, unreviewedLookalikes, type AaTaskRow, type PublisherTaskRow, type PublisherTaskRows, type TaskEntry, type TaskSource } from './task-sources';

/** `measuredAt` is the publisher's own date for its numbers, or the day we read them when it gives none. */
export type DatedTaskSource = TaskSource & { measuredAt: string | null };
type Snapshot = { observedAt?: string | null; fetchedAt?: string | null; records: PublisherTaskRow[] };

async function load(): Promise<{ entries: TaskEntry[]; sources: DatedTaskSource[] }> {
  const catalog = await getModelCatalogData();
  const aa: AaTaskRow[] = catalog.records.filter((row) => row.source === 'aa').map((row) => ({
    name: row.name, cost: row.aaTaskCost ?? null, seconds: row.aaTaskSeconds ?? null, outputTokens: row.aaTaskTokens ?? null,
  }));
  const publishers: PublisherTaskRows = {}, dates = new Map<string, string | null>([['artificial-analysis', catalog.aaPagesReadAt]]);
  for (const { key } of TASK_SOURCES) {
    if (key === 'artificial-analysis') continue;
    const snapshot = JSON.parse(await readFile(path.join(process.cwd(), `public/data/publisher-benchmarks/${key}.json`), 'utf8')) as Snapshot;
    publishers[key] = snapshot.records;
    dates.set(key, snapshot.observedAt ?? snapshot.fetchedAt ?? null);
  }
  for (const names of unreviewedLookalikes(aa, publishers)) console.warn(`[task-sources] same name, not reviewed in task-identities.ts: ${names}`);
  const entries = buildTaskEntries(aa, publishers);
  const present = new Set(entries.flatMap((entry) => Object.keys(entry.values)));
  return { entries, sources: TASK_SOURCES.filter((source) => present.has(source.key)).map((source) => ({ ...source, measuredAt: dates.get(source.key) ?? null })) };
}
let cached: ReturnType<typeof load> | undefined;
export const getTaskSources = () => cached ??= load().catch((error) => { cached = undefined; throw error; });
