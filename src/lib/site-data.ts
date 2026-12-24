/**
 * The saved copy of the database that site builds read.
 *
 * The refresh is what changes the data, so it saves every read a build makes in one file, attached to the "site-data"
 * release on GitHub. `src/data/site-data.json` names that file and its hash, so a commit always builds from the
 * data it was made with. Builds, previews and local servers then leave the database alone.
 *
 * A read the copy does not hold goes to the database and is listed in the build log. A copy that is missing, damaged or
 * locked with another key stops a preview build. Production says so and reads the database; if that fails too, the build
 * fails and the last good site stays up.
 *
 * The file is encrypted with a key made from PUBLIC_SUPABASE_ANON_KEY, so opening it takes what already reads the same
 * rows from the database. That key is public, on the site itself: this keeps plain rows off GitHub, not a secret.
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

const KEY_NAME = 'PUBLIC_SUPABASE_ANON_KEY', LABEL = 'ai-stats site-data v1', IV = 12, TAG = 16;
/** Throws for a key that can read more than the public can: the copy must hold only public rows. */
export function publicKey(value: string | undefined): string {
  const key = value?.trim();
  if (!key) throw new Error(`${KEY_NAME} is not set, so the saved site data cannot be opened`);
  if (key.startsWith('sb_publishable_')) return key;
  let role: unknown;
  try { role = JSON.parse(Buffer.from(key.split('.')[1], 'base64url').toString('utf8')).role; } catch { /* Not a key at all. */ }
  if (role !== 'anon') throw new Error(`${KEY_NAME} does not hold a public key`);
  return key;
}
async function cipherKey(key: string | undefined): Promise<Uint8Array> {
  const { hkdfSync } = await import('node:crypto');
  return new Uint8Array(hkdfSync('sha256', publicKey(key), '', LABEL, 32));
}
/** Gzip, then AES-256-GCM. The file is the IV, the tag and the encrypted bytes. */
export async function packSiteData(data: SiteData, key: string | undefined): Promise<Uint8Array> {
  const [{ gzipSync }, { createCipheriv, randomBytes }] = await Promise.all([import('node:zlib'), import('node:crypto')]);
  const iv = randomBytes(IV), cipher = createCipheriv('aes-256-gcm', await cipherKey(key), iv, { authTagLength: TAG }).setAAD(Buffer.from(LABEL));
  const sealed = Buffer.concat([cipher.update(gzipSync(JSON.stringify(checkSiteData(data)), { level: 9 })), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), sealed]);
}
export async function unpackSiteData(bytes: Uint8Array, key: string | undefined, sha256?: string): Promise<SiteData> {
  if (sha256 && await hashOf(bytes) !== sha256) throw new Error('The file is damaged: it does not match its hash');
  const [{ gunzipSync }, { createDecipheriv }] = await Promise.all([import('node:zlib'), import('node:crypto')]);
  const secret = await cipherKey(key);
  let packed: Buffer;
  try {
    const cipher = createDecipheriv('aes-256-gcm', secret, bytes.subarray(0, IV), { authTagLength: TAG }).setAAD(Buffer.from(LABEL)).setAuthTag(bytes.subarray(IV, IV + TAG));
    packed = Buffer.concat([cipher.update(bytes.subarray(IV + TAG)), cipher.final()]);
  } catch {
    // The hash already matched, so the bytes are right and the key is not.
    throw new Error(sha256 ? `${KEY_NAME} here is not the key the file was saved with` : `${KEY_NAME} is not the key the file was saved with, or the file is damaged`);
  }
  return checkSiteData(JSON.parse(gunzipSync(packed).toString('utf8')));
}

export function readPointer(value: unknown): SiteDataPointer {
  const pointer = value as SiteDataPointer;
  if (pointer?.schemaVersion !== 1) throw new Error('The site data pointer has the wrong shape');
  if (pointer.url !== null && (!pointer.url.startsWith(RELEASE) || !/^[a-f0-9]{64}$/.test(pointer.sha256 ?? ''))) throw new Error('The site data pointer names an unexpected file');
  return pointer;
}

async function download(pointer: SiteDataPointer & { url: string; sha256: string }): Promise<Uint8Array> {
  const [{ mkdir, readFile, rename, writeFile }, { tmpdir }, { join }] = await Promise.all([import('node:fs/promises'), import('node:os'), import('node:path')]);
  const folder = join(tmpdir(), 'ai-stats-reads'), path = join(folder, `site-data-${pointer.sha256}.bin`);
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

async function open(source: string, key: string | undefined): Promise<SiteData | null> {
  if (source === 'live') return null;
  const { readFile } = await import('node:fs/promises');
  if (source !== 'pointer') return unpackSiteData(await readFile(source), key);
  const pointer = readPointer(JSON.parse(await readFile(POINTER, 'utf8')));
  // Before the first refresh with this code there is no copy yet.
  if (!pointer.url || !pointer.sha256) return null;
  return unpackSiteData(await download({ ...pointer, url: pointer.url, sha256: pointer.sha256 }), key, pointer.sha256);
}

/** Opened once per process. A copy that cannot be used throws where one is required, and otherwise warns once. */
export const openSiteData = (env: Env, inAstro: boolean): Promise<SiteData | null> => shared.aiStatsSiteData ??= open(siteDataSource(env, inAstro), env.PUBLIC_SUPABASE_ANON_KEY).catch(error => {
  if (mustUseCopy(env)) throw new Error(`The saved site data cannot be used: ${error instanceof Error ? error.message : error}`);
  console.warn(`[site-data] WARNING: the saved copy cannot be used, so pages read the database instead. ${error instanceof Error ? error.message : error}`);
  return null;
});
