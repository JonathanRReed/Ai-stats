/**
 * How long a chart waits for its data before it says so and offers Retry. Long enough for the largest file (180 kB)
 * on a very slow phone; without a limit, a connection that never answers leaves "Loading" on the page for good.
 */
export const PAGE_DATA_LIMIT_MS = 60_000;
type Fetch = (url: string, init: RequestInit) => Promise<Response>;

/** `work`, or a TimeoutError once the limit has passed. For what cannot be given up, such as a script. */
export function withinLimit<T>(work: Promise<T>, limitMs = PAGE_DATA_LIMIT_MS): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const late = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new DOMException('No answer in time', 'TimeoutError')), limitMs); });
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
}

/** One JSON file, headers and body, within the limit. Leaving (`signal`) rejects as an AbortError, running out of time as a TimeoutError. */
export async function fetchPageJson<T>(url: string, signal?: AbortSignal, { limitMs = PAGE_DATA_LIMIT_MS, fetchImpl = (address, init) => fetch(address, init) }: { limitMs?: number; fetchImpl?: Fetch } = {}): Promise<T> {
  const request = new AbortController();
  const leave = () => request.abort();
  if (signal?.aborted) leave();
  signal?.addEventListener('abort', leave, { once: true });
  const timer = setTimeout(() => request.abort(new DOMException('No answer in time', 'TimeoutError')), limitMs);
  try {
    const response = await fetchImpl(url, { signal: request.signal });
    if (!response.ok) throw new Error('Page data unavailable');
    return await response.json() as T;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', leave);
  }
}
