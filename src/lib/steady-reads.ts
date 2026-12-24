/**
 * Database requests that survive a short overload and do not cause one.
 *
 * `createSteadyFetch` tries a request again after a timeout or 5xx, but only when repeating it is safe.
 * `createSharedReads` reads each address once per process, however many pages ask for it.
 */
type Fetch = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;
type Wait = (ms: number) => Promise<unknown>;
type Files = {
  read: (name: string) => Promise<string | null>;
  write: (name: string, text: string) => Promise<void>;
};
export type SavedRead = { at: number; status: number; headers: [string, string][]; body: string };

const pause: Wait = ms => new Promise(done => setTimeout(done, ms));
const addressOf = (input: string | URL | Request) => input instanceof Request ? input.url : String(input);
const methodOf = (input: string | URL | Request, init?: RequestInit) =>
  (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase();
const isDatabase = (address: string) => address.includes('/rest/v1/');

/** Functions that return the same receipt when called twice with the same release or snapshot. */
const REPEATABLE_CALLS = ['stage_source_snapshot', 'promote_source_snapshot', 'publish_app_release'];
const STATEMENT_CANCELLED = '57014';

function repeatable(address: string, method: string) {
  if (method === 'GET' || method === 'HEAD') return true;
  const url = new URL(address);
  // An upsert on a natural key writes the same rows again.
  return method === 'POST' && (url.searchParams.has('on_conflict') ||
    REPEATABLE_CALLS.some(name => url.pathname.endsWith('/rpc/' + name)));
}

/** Postgres rolls a cancelled statement back, so nothing was written and any call can be repeated. */
async function wasCancelled(response: Response) {
  try { return (await response.clone().json())?.code === STATEMENT_CANCELLED; } catch { return false; }
}

export function createSteadyFetch({ fetchImpl = (input, init) => globalThis.fetch(input, init), waits = [5_000, 20_000, 60_000],
  timeoutMs = 60_000, wait = pause }: { fetchImpl?: Fetch; waits?: number[]; timeoutMs?: number; wait?: Wait } = {}): Fetch {
  return async (input, init) => {
    const address = addressOf(input);
    if (!isDatabase(address)) return fetchImpl(input, init);
    const safe = repeatable(address, methodOf(input, init)), caller = init?.signal;
    for (let attempt = 0; ; attempt++) {
      const last = attempt >= waits.length, limit = AbortSignal.timeout(timeoutMs);
      try {
        const response = await fetchImpl(input, { ...init, signal: caller ? AbortSignal.any([caller, limit]) : limit });
        if (response.status < 500 || last || !(safe || await wasCancelled(response))) return response;
      } catch (error) {
        if (last || !safe || caller?.aborted) throw error;
      }
      await wait(waits[attempt]);
    }
  };
}

const RESPONSE_HEADERS = ['content-type', 'content-range'];
const replay = (saved: SavedRead) => new Response(saved.body, { status: saved.status, headers: saved.headers });
/** What changes the answer: the address, the shape asked for and the range. Never the key. */
const readKey = (address: string, headers: Headers) =>
  [address, headers.get('accept'), headers.get('range'), headers.get('prefer')].join('\n');

async function fileName(key: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key));
  return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join('') + '.json';
}

class FailedRead extends Error {
  response: Response;
  constructor(response: Response) { super('Database read failed'); this.response = response; }
}

export function createSharedReads({ fetchImpl, files, copy, onRead, maxAgeMs = 3_600_000, now = Date.now, reads = new Map() }: {
  fetchImpl: Fetch; files?: Files | null;
  /** The saved copy a site build reads first (site-data.ts), by read key. It has no age limit: its date is on the page. */
  copy?: () => Promise<Record<string, SavedRead> | null>;
  /** Told about each read once, with its size, and about each one that failed. */
  onRead?: (from: 'copy' | 'database' | 'failed', key: string, bytes: number) => void;
  maxAgeMs?: number; now?: () => number; reads?: Map<string, Promise<SavedRead>>;
}): Fetch {
  const fresh = (saved: SavedRead) => now() - saved.at < maxAgeMs && saved.at <= now();
  const load = async (key: string, input: string | URL | Request, init?: RequestInit): Promise<SavedRead> => {
    const kept = (await copy?.())?.[key];
    if (kept) { onRead?.('copy', key, kept.body.length); return { ...kept, at: now() }; }
    const name = files ? await fileName(key) : '';
    const stored = await files?.read(name).catch(() => null);
    if (stored) {
      try { const saved = JSON.parse(stored) as SavedRead; if (fresh(saved)) return saved; } catch { /* Read it again. */ }
    }
    const response = await fetchImpl(input, init);
    if (!response.ok) throw new FailedRead(response);
    const saved: SavedRead = { at: now(), status: response.status, body: await response.text(),
      headers: RESPONSE_HEADERS.flatMap(header => { const value = response.headers.get(header); return value ? [[header, value] as [string, string]] : []; }) };
    onRead?.('database', key, saved.body.length);
    await files?.write(name, JSON.stringify(saved)).catch(() => undefined);
    return saved;
  };
  return async (input, init) => {
    const address = addressOf(input);
    if (methodOf(input, init) !== 'GET' || !isDatabase(address)) return fetchImpl(input, init);
    const key = readKey(address, new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined)));
    const held = reads.get(key);
    if (held) {
      const saved = await held.catch(() => null);
      if (saved && fresh(saved)) return replay(saved);
      if (reads.get(key) === held) reads.delete(key);
    }
    const pending = reads.get(key) ?? load(key, input, init);
    reads.set(key, pending);
    try { return replay(await pending); }
    catch (error) {
      if (reads.get(key) === pending) reads.delete(key);
      onRead?.('failed', key, 0);
      if (error instanceof FailedRead) return error.response.clone();
      throw error;
    }
  };
}

/**
 * Copies on this computer, shared by every checkout, so several local servers and site builds do not each
 * read the whole database. Published builds and tests never use them: CI always reads the database,
 * and a test's made-up rows must not reach a page. Nor do scripts, because some save what they read for good.
 */
export function localFiles(env: Record<string, string | undefined>): Files | null {
  if (env.CI || env.CF_PAGES || env.NODE_ENV === 'test' || env.AI_STATS_LIVE_READS) return null;
  const folder = async () => {
    const [{ mkdir }, { tmpdir }, { join }] = await Promise.all([import('node:fs/promises'), import('node:os'), import('node:path')]);
    const directory = join(tmpdir(), 'ai-stats-reads');
    await mkdir(directory, { recursive: true, mode: 0o700 });
    return (name: string) => join(directory, name);
  };
  return {
    read: async name => { const { readFile } = await import('node:fs/promises'); return readFile((await folder())(name), 'utf8'); },
    write: async (name, text) => {
      const { rename, writeFile } = await import('node:fs/promises'), path = (await folder())(name), draft = path + '.' + process.pid;
      await writeFile(draft, text, { mode: 0o600 });
      await rename(draft, path);
    },
  };
}
