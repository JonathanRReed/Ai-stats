/**
 * The saved copy of the database that site builds read.
 *
 * The refresh is what changes the data, so it saves every read a build makes in one file, attached to the "site-data"
 * release on GitHub. `src/data/site-data.json` names that file and its hash, so a commit always builds from the
 * data it was made with. Builds, previews and local servers then leave the database alone.
 *
 * A read the copy does not hold goes to the database and is listed in the build log. A copy that is missing or
 * damaged stops a preview build. Production says so and reads the database, so a deploy is never blocked.
 */
import type { SavedRead } from './steady-reads';

export type SiteData = { schemaVersion: 1; savedAt: string; reads: Record<string, SavedRead> };
export type SiteDataPointer = { schemaVersion: 1; url: string | null; sha256: string | null; savedAt: string | null };
type Env = Record<string, string | undefined>;
type Fetch = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;
/** What a build read, for its log. Lives on globalThis, because the build and its pages are separate module graphs. */
export type ReadReport = { copy: Map<string, number>; database: Map<string, number>; failed: Set<string> };

const RELEASE = 'https://github.com/JonathanRReed/Ai-stats/releases/download/site-data/';
const POINTER = 'src/data/site-data.json';
const megabytes = (reads: Map<string, number>) => ([...reads.values()].reduce((sum, bytes) => sum + bytes, 0) / 1e6).toFixed(1);
export const describeReads = ({ copy, database, failed }: ReadReport): string =>
  `${database.size} database reads (${megabytes(database)} MB), ${copy.size} from the saved copy (${megabytes(copy)} MB), ${failed.size} failed`;

const shared = globalThis as typeof globalThis & { aiStatsSiteData?: Promise<SiteData | null>; aiStatsReadReport?: ReadReport };

export const readReport = (): ReadReport => shared.aiStatsReadReport ??= { copy: new Map(), database: new Map(), failed: new Set() };
export function noteRead(from: 'copy' | 'database' | 'failed', key: string, bytes: number): void {
  const report = readReport();
  if (from === 'failed') { report.failed.add(key); return; }
  report.failed.delete(key);
  report[from].set(key, bytes);
}

/** 'live': read the database. 'pointer': the copy this commit names. Anything else is a file on disk. */
export function siteDataSource(env: Env, inAstro: boolean): string {
  if (env.NODE_ENV === 'test' || env.AI_STATS_LIVE_READS) return 'live';
  // Scripts write what they read back to the database, so one uses the copy only when it is told to.
  return env.AI_STATS_SITE_DATA || (inAstro ? 'pointer' : 'live');
}
/** A preview must not fall back: many of them build in a row, and that is what wears the database out. */
export const mustUseCopy = (env: Env) => Boolean(env.AI_STATS_COPY_ONLY || (env.CF_PAGES && env.CF_PAGES_BRANCH !== 'main'));

/** With AI_STATS_COPY_ONLY set, a read the copy lacks fails instead of reaching the database, and so does the build. */
export const copyOnly = (fetchImpl: Fetch): Fetch => async (input, init) => {
  const address = input instanceof Request ? input.url : String(input);
  if (typeof process === 'undefined' || !process.env.AI_STATS_COPY_ONLY || !address.includes('/rest/v1/')) return fetchImpl(input, init);
  throw new Error(`The saved site data does not hold ${address}`);
};

const TABLES = { aa_models: 100, canonical_models: 1000, model_aliases: 1000, intelligence_sources: 1, source_freshness_v1: 1 };
const CACHES = ['epoch-ai', 'openrouter', 'huggingface', 'litellm', 'openrouter-usage', 'artificial-analysis'];

/** Throws unless every table and catalog the site is made of is here and has rows. */
export function checkSiteData(value: unknown): SiteData {
  const data = value as SiteData;
  if (data?.schemaVersion !== 1 || !Number.isFinite(Date.parse(data.savedAt)) || !data.reads || typeof data.reads !== 'object') throw new Error('Site data has the wrong shape');
  const rows = new Map<string, number>(), caches = new Set<string>();
  for (const [key, read] of Object.entries(data.reads)) {
    if (read.status !== 200 && read.status !== 206) throw new Error('Site data holds a failed read');
    const address = new URL(key.split('\n')[0]), table = address.pathname.split('/').at(-1)!;
    const body: unknown = JSON.parse(read.body), list = Array.isArray(body) ? body : body ? [body] : [];
    if (address.searchParams.has('payload') || address.searchParams.get('select')?.includes('payload')) {
      if (list.length && list[0].payload) caches.add(address.searchParams.get('source_key')?.replace(/^eq\./, '') ?? '');
    } else if (address.searchParams.get('select')?.includes(',')) rows.set(table, (rows.get(table) ?? 0) + list.length);
  }
  for (const [table, least] of Object.entries(TABLES)) if ((rows.get(table) ?? 0) < least) throw new Error(`Site data holds ${rows.get(table) ?? 0} rows of ${table}; at least ${least} are expected`);
  for (const key of CACHES) if (!caches.has(key)) throw new Error(`Site data does not hold ${key}`);
  return data;
}

export async function hashOf(bytes: Uint8Array): Promise<string> {
  const { createHash } = await import('node:crypto');
  return createHash('sha256').update(bytes).digest('hex');
}
export async function packSiteData(data: SiteData): Promise<Uint8Array> {
  const { gzipSync } = await import('node:zlib');
  return gzipSync(JSON.stringify(checkSiteData(data)), { level: 9 });
}
export async function unpackSiteData(bytes: Uint8Array, sha256?: string): Promise<SiteData> {
  if (sha256 && await hashOf(bytes) !== sha256) throw new Error('Site data does not match its hash');
  const { gunzipSync } = await import('node:zlib');
  return checkSiteData(JSON.parse(gunzipSync(bytes).toString('utf8')));
}

export function readPointer(value: unknown): SiteDataPointer {
  const pointer = value as SiteDataPointer;
  if (pointer?.schemaVersion !== 1) throw new Error('The site data pointer has the wrong shape');
  if (pointer.url !== null && (!pointer.url.startsWith(RELEASE) || !/^[a-f0-9]{64}$/.test(pointer.sha256 ?? ''))) throw new Error('The site data pointer names an unexpected file');
  return pointer;
}

async function download(pointer: SiteDataPointer & { url: string; sha256: string }): Promise<Uint8Array> {
  const [{ mkdir, readFile, rename, writeFile }, { tmpdir }, { join }] = await Promise.all([import('node:fs/promises'), import('node:os'), import('node:path')]);
  const folder = join(tmpdir(), 'ai-stats-reads'), path = join(folder, `site-data-${pointer.sha256}.json.gz`);
  const kept = await readFile(path).catch(() => null);
  if (kept && await hashOf(kept) === pointer.sha256) return kept;
  let failure: unknown;
  for (const wait of [0, 2_000, 10_000]) {
    if (wait) await new Promise(done => setTimeout(done, wait));
    try {
      const response = await fetch(pointer.url, { signal: AbortSignal.timeout(60_000) });
      if (!response.ok) throw new Error(`The site data download answered ${response.status}`);
      const bytes = new Uint8Array(await response.arrayBuffer());
      await mkdir(folder, { recursive: true, mode: 0o700 });
      await writeFile(`${path}.${process.pid}`, bytes, { mode: 0o600 });
      await rename(`${path}.${process.pid}`, path);
      return bytes;
    } catch (error) { failure = error; }
  }
  throw failure;
}

async function open(source: string): Promise<SiteData | null> {
  if (source === 'live') return null;
  const { readFile } = await import('node:fs/promises');
  if (source !== 'pointer') return unpackSiteData(await readFile(source));
  const pointer = readPointer(JSON.parse(await readFile(POINTER, 'utf8')));
  // Before the first refresh with this code there is no copy yet.
  if (!pointer.url || !pointer.sha256) return null;
  return unpackSiteData(await download({ ...pointer, url: pointer.url, sha256: pointer.sha256 }), pointer.sha256);
}

/** Opened once per process. A copy that cannot be used throws where one is required, and otherwise warns once. */
export const openSiteData = (env: Env, inAstro: boolean): Promise<SiteData | null> => shared.aiStatsSiteData ??= open(siteDataSource(env, inAstro)).catch(error => {
  if (mustUseCopy(env)) throw new Error(`The saved site data cannot be used: ${error instanceof Error ? error.message : error}`);
  console.warn(`[site-data] WARNING: the saved copy cannot be used, so this build reads the database. ${error instanceof Error ? error.message : error}`);
  return null;
});
