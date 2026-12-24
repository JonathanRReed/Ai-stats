/**
 * Files with a new name in every build are gone once a newer build replaces the one a tab was opened from. Asking again
 * can't bring one back, but the new page names one that exists. So: ask twice, then reload, and only ever once.
 */

/** Enough for a weak phone connection. After this a request counts as hung, and the visitor is told. */
export const LOAD_LIMIT_MS = 15_000;
const REACH_LIMIT_MS = 5_000;
const timeLimit = () => new DOMException('Took too long', 'TimeoutError');

export function withinLimit<T>(work: Promise<T>, limit = LOAD_LIMIT_MS): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const late = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(timeLimit()), limit); });
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
}

export async function readJson<T>(url: string): Promise<T> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url} answered ${response.status}`);
  return response.json() as Promise<T>;
}

const reloadedFor = (name: string) => `ai-stats:reloaded-for:${name}`;
const leftBy = (name: string) => `ai-stats:left-by:${name}`;
const notes = new Map<string, () => string | null>();

/**
 * Keeps what a visitor set up in one section if this page reloads, whichever section's file was lost. `note` is asked at
 * that moment, and null leaves nothing. Returns the note of the page before, once.
 */
export function keepOverReload(name: string, note: () => string | null): string | null {
  notes.set(name, note);
  try {
    const left = sessionStorage.getItem(leftBy(name));
    sessionStorage.removeItem(leftBy(name));
    return left;
  } catch {
    return null;
  }
}

/** Offline it stays: a reload would swap a page that works for the browser's error. */
async function leave(): Promise<boolean> {
  const page = await fetch(location.href, { method: 'HEAD', cache: 'no-store', signal: AbortSignal.timeout(REACH_LIMIT_MS) }).catch(() => undefined);
  if (!page?.ok) return false;
  for (const [name, note] of notes) {
    const text = note();
    if (text !== null) sessionStorage.setItem(leftBy(name), text);
  }
  location.reload();
  return true;
}

let leaving: Promise<boolean> | undefined;
/** True when the page is about to reload. Loads that fail together share one reload. */
async function reloadOnce(name: string): Promise<boolean> {
  try {
    if (!leaving && sessionStorage.getItem(reloadedFor(name)) !== null) return false;
    sessionStorage.setItem(reloadedFor(name), '1');
    // Without this mark the next page could not know, and might reload for ever.
    if (sessionStorage.getItem(reloadedFor(name)) !== '1') return false;
  } catch {
    return false;
  }
  if (await (leaving ??= leave().catch(() => false))) return true;
  leaving = undefined;
  clearMark(name);
  return false;
}

function clearMark(name: string): void {
  try { sessionStorage.removeItem(reloadedFor(name)); } catch { /* storage blocked: then it never reloaded either */ }
}

/**
 * Loads what `name` needs. Rejects when it cannot be had, and then the caller says so. `wanted` is asked before a reload,
 * because the visitor may have moved on.
 */
export async function loadOrReload<T>(name: string, load: () => Promise<T>, wanted: () => boolean = () => true): Promise<T> {
  const attempt = () => withinLimit(load());
  const hung = (error: unknown) => error instanceof DOMException && error.name === 'TimeoutError';
  const loaded = await attempt()
    .catch((error) => { if (hung(error)) throw error; return attempt(); })
    .catch(async (error) => {
      if (!hung(error) && wanted() && await reloadOnce(name)) return new Promise<never>(() => {});
      throw error;
    });
  clearMark(name);
  return loaded;
}
