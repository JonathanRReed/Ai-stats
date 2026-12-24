/**
 * Reader for the committed history of the public snapshot files. The scheduled refresh job commits
 * public/data/*.json on every successful run, so each commit is a dated version of what AI Stats
 * published. Only scripts/build-change-history.ts uses it, in a full clone. Nothing is written.
 */
import {execFileSync, spawn} from 'node:child_process';
import type {HistoryRun, HistoryVersion} from './change-log-diff';
import {PUBLISHER_NAMES} from './publisher-evidence';
import {benchmarkHigherIsBetter, publisherSettings} from './epoch-observations';

export const EPOCH_SNAPSHOT_FILE = 'public/data/epoch-benchmark-snapshot.json';
export const publisherSnapshotFile = (key: string) => `public/data/publisher-benchmarks/${key}.json`;

type Json = Record<string, unknown>;
const object = (value: unknown): Json | null => value && typeof value === 'object' && !Array.isArray(value) ? value as Json : null;
const text = (value: unknown): string | null => typeof value === 'string' && value.trim() ? value.trim() : null;
const finite = (value: unknown): number | null => typeof value === 'number' && Number.isFinite(value) ? value : null;

/** Epoch's columns that say how a model was run. Shots, versions and organizations are left out. */
const EPOCH_SETUP = ['Agent', 'Harness', 'Scaffold', 'Reasoning effort', 'Reasoning level', 'Tools', 'Tool setting'];
/** What the row was run with, leaving out what its name already says. */
const detail = (name: string, values: unknown[]): string | null => {
  const said = name.toLowerCase();
  return [...new Set(values.map(text).filter((value): value is string => value !== null && value.toLowerCase() !== 'default' && !said.includes(value.toLowerCase())))].join(', ') || null;
};

/** One Epoch snapshot file as dated runs. Returns null for a file that is not a snapshot. */
export function epochVersion(raw: unknown): HistoryVersion | null {
  const data = object(raw);
  const fetchedAt = text(data?.fetched_at);
  if (!data || !fetchedAt || !Array.isArray(data.runs)) return null;
  const names = new Map<string, string>();
  for (const item of Array.isArray(data.benchmarks) ? data.benchmarks : []) {
    const benchmark = object(item), slug = text(benchmark?.slug), name = text(benchmark?.name);
    if (slug && name) names.set(slug, name);
  }
  const runs: HistoryRun[] = [];
  for (const item of data.runs) {
    const row = object(item);
    const slug = text(row?.benchmark_slug) ?? text(row?.benchmark_id), model = text(row?.model_version);
    if (!row || !slug || !model) continue;
    const conditions = object(row.conditions);
    runs.push({benchmarkSlug: slug, benchmarkName: text(row.benchmark_name) ?? names.get(slug) ?? slug, model, score: finite(row.score),
      unit: text(row.score_unit), version: text(row.benchmark_version), metric: text(row.score_metric), conditions,
      detail: detail(model, EPOCH_SETUP.map((key) => conditions?.[key])), higherIsBetter: benchmarkHigherIsBetter({benchmarkSlug: slug})});
  }
  return {source: 'epoch-ai', fetchedAt, runs};
}

/** Same benchmark slug the publisher adapter gives these runs (src/lib/publisher-evidence.ts). */
export const publisherBenchmarkSlug = (sourceKey: string, version: string) =>
  'publisher_' + sourceKey.replaceAll('-', '_') + '_' + version.replace(/[^a-zA-Z0-9]+/g, '_').toLowerCase();

export function publisherVersion(raw: unknown, sourceKey: string): HistoryVersion | null {
  const data = object(raw);
  const fetchedAt = text(data?.fetchedAt), version = text(data?.benchmarkVersion);
  if (!data || !fetchedAt || !version || !Array.isArray(data.records)) return null;
  const slug = publisherBenchmarkSlug(sourceKey, version), name = `${PUBLISHER_NAMES[sourceKey] ?? sourceKey} ${version}`;
  const runs: HistoryRun[] = [];
  for (const item of data.records) {
    const row = object(item), model = text(row?.modelId) ?? text(row?.label), systemId = text(row?.systemId);
    if (!row || !model || !systemId) continue;
    const conditions = object(row.conditions), label = text(row.label);
    runs.push({benchmarkSlug: slug, benchmarkName: name, model, modelLabel: label ?? undefined, score: finite(row.score), unit: text(row.unit), version,
      metric: text(row.metric), publisherIdentity: [sourceKey, version, systemId], conditions: publisherSettings(conditions, sourceKey),
      detail: detail(label ?? model, [conditions?.agent, conditions?.reasoningEffort]), higherIsBetter: row.higherIsBetter !== false});
  }
  return {source: sourceKey, fetchedAt, runs};
}

const git = (args: string[], cwd: string) => execFileSync('git', args, {cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore']});

/** Blob ids of a file, one per commit that wrote it, oldest first. */
const blobIds = (file: string, cwd: string): string[] =>
  git(['log', '--no-abbrev', '--raw', '--format=', '--', file], cwd).split('\n')
    .map((line) => line.match(/^:\d+ \d+ [0-9a-f]+ ([0-9a-f]+) [AM]/)?.[1]).filter((id): id is string => Boolean(id)).reverse();

/** Stream blobs through one `git cat-file --batch` process, handing each to `each` as it completes. */
function readBlobs(ids: string[], cwd: string, each: (content: Buffer | null) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn('git', ['cat-file', '--batch'], {cwd, stdio: ['pipe', 'pipe', 'ignore']});
    let pending: Buffer = Buffer.alloc(0), remaining = ids.length, size: number | null = null;
    child.stdout.on('data', (chunk: Buffer) => {
      pending = pending.length ? Buffer.concat([pending, chunk]) : chunk;
      for (;;) {
        if (size === null) {
          const newline = pending.indexOf(10);
          if (newline < 0) return;
          const header = pending.subarray(0, newline).toString('utf8');
          pending = pending.subarray(newline + 1);
          const match = header.match(/^[0-9a-f]+ blob (\d+)$/);
          // A missing object still reports once, so results stay aligned with the ids requested.
          if (!match) { each(null); remaining--; if (!remaining) child.stdin.end(); continue; }
          size = Number(match[1]);
        }
        if (pending.length < size + 1) return;
        each(pending.subarray(0, size));
        pending = pending.subarray(size + 1);
        size = null;
        if (!--remaining) child.stdin.end();
      }
    });
    child.on('error', reject);
    child.on('close', () => resolve());
    if (!ids.length) child.stdin.end(); else child.stdin.end(ids.join('\n') + '\n');
  });
}

/** Every committed version of one file, oldest first. Identical blobs are read once. Throws in a shallow clone, which has no history to read. */
export async function readFileHistory(file: string, adapt: (raw: unknown) => HistoryVersion | null, cwd = process.cwd()): Promise<HistoryVersion[]> {
  if (git(['rev-parse', '--is-shallow-repository'], cwd).trim() === 'true') {
    throw new Error('This is a shallow clone, so the snapshot history is not here. Run git fetch --unshallow first.');
  }
  const ids = [...new Set(blobIds(file, cwd))], versions: HistoryVersion[] = [];
  await readBlobs(ids, cwd, (content) => {
    try {
      const version = content && adapt(JSON.parse(content.toString('utf8')));
      if (version) versions.push(version);
    } catch { /* an unparsable historical file is skipped, not guessed at */ }
  });
  return versions;
}
