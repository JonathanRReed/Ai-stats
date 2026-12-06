// Pure helpers for deciding when a backup run is complete and which older runs to delete.
// Every object in the ai-dex-backup bucket lives under `<run>/...`, and run ids start with a
// UTC date (the scheduled job uses YYYY-MM-DD), so sorting the ids sorts the runs by age.

export const DEFAULT_KEEP_RUNS = 4;
export const MAX_KEEP_RUNS = 52;
const RUN_ID = /^\d{4}-\d{2}-\d{2}(?:[T_.-][0-9A-Za-z_.:-]+)?$/;

export const isRunId = (value: unknown): value is string => typeof value === "string" && RUN_ID.test(value);

/** Never exported: the manifest is written while a run is in progress, so it has no fixed state to back up. */
export const EXCLUDED_TABLES = ["private.backup_manifest"];

/**
 * What a done marker says about one table. `snapshot_xmin` is the transaction horizon the whole run
 * started from; `consistent` is true when the table showed no insert, update or delete after it;
 * `changes_at_start` is the table's write counter when the run started.
 */
export type DoneMarker = {
  snapshot_xmin?: unknown;
  consistent?: unknown;
  note?: unknown;
  changes_at_start?: unknown;
};

/** Written by the export mode once a table's last chunk is stored. */
export const doneMarkerPath = (run: string, schema: string, table: string) => `${run}/_done/${schema}.${table}.json`;
export const schemaDumpPath = (run: string) => `${run}/schema.json.gz`;

/** `keep` from a request body: missing means the default, anything else must be a whole number from 1 to 52. */
export function parseKeepRuns(value: unknown): number {
  if (value === undefined || value === null) return DEFAULT_KEEP_RUNS;
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1 || value > MAX_KEEP_RUNS) {
    throw new Error(`keep must be a whole number from 1 to ${MAX_KEEP_RUNS}`);
  }
  return value;
}

/**
 * Names what a run still lacks before it counts as a complete backup: the schema dump and one done
 * marker per expected table (given as `schema.table`). An empty list means the run is complete.
 */
export function missingFromRun(run: string, objectNames: string[], expectedTables: string[]): string[] {
  const present = new Set(objectNames);
  const missing = present.has(schemaDumpPath(run)) ? [] : ["schema.json.gz"];
  for (const name of expectedTables) {
    const dot = name.indexOf(".");
    if (!present.has(doneMarkerPath(run, name.slice(0, dot), name.slice(dot + 1)))) missing.push(name);
  }
  return missing;
}

/**
 * Names every reason the run is not one consistent snapshot: a table whose marker is missing or
 * unreadable, one that changed while the run exported it, one whose write counter (from
 * `changesNow`, read at verify time) has moved since the start, and markers that started from
 * different snapshots. Postgres publishes write counters a few seconds late, so the verify-time
 * reading catches a delete that landed just before a table's export finished. An empty list means
 * every table matches the state it had when the run started.
 */
export function snapshotProblems(markers: Record<string, DoneMarker | null>, changesNow: Record<string, string | undefined> = {}): string[] {
  const problems: string[] = [];
  const starts = new Set<string>();
  for (const [name, marker] of Object.entries(markers)) {
    if (!marker) {
      problems.push(`${name}: no readable done marker`);
      continue;
    }
    if (typeof marker.snapshot_xmin !== "string" || !/^\d+$/.test(marker.snapshot_xmin)) {
      problems.push(`${name}: no snapshot recorded`);
      continue;
    }
    starts.add(marker.snapshot_xmin);
    if (marker.consistent !== true) {
      problems.push(`${name}: changed during the run${typeof marker.note === "string" ? ` (${marker.note})` : ""}`);
    } else if (String(marker.changes_at_start) !== changesNow[name]) {
      problems.push(`${name}: write counter ${String(marker.changes_at_start)} at the start, ${changesNow[name] ?? "missing"} now`);
    }
  }
  if (starts.size > 1) problems.push(`tables started from different snapshots: ${[...starts].sort().join(", ")}`);
  return problems;
}

/**
 * Keeps the newest `keep` runs and lists every object of the older ones. Objects outside a run id
 * prefix are never touched. Nothing is pruned when `currentRun` (the run that just passed
 * verification) is not among the runs kept, so re-verifying an old run cannot delete newer ones and
 * the run that triggered the prune always survives it.
 */
export function planRetention(objectNames: string[], currentRun: string, keep: number) {
  if (!Number.isInteger(keep) || keep < 1) throw new Error("keep must be at least 1");
  const runOf = (name: string) => {
    const slash = name.indexOf("/");
    const run = slash > 0 ? name.slice(0, slash) : "";
    return isRunId(run) ? run : null;
  };
  const runs = [...new Set(objectNames.map(runOf).filter((run): run is string => run !== null))].sort();
  const keptRuns = runs.slice(-keep);
  if (!keptRuns.includes(currentRun)) return { keptRuns: runs, prunedRuns: [] as string[], paths: [] as string[] };
  const pruned = new Set(runs.slice(0, -keep));
  return {
    keptRuns,
    prunedRuns: [...pruned],
    paths: objectNames.filter((name) => {
      const run = runOf(name);
      return run !== null && pruned.has(run);
    }),
  };
}
