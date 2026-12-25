/**
 * How long a chart waits with nothing arriving before it says so and offers Retry. Each piece that arrives starts the
 * wait again, so a slow phone still gets the largest file (150 kB), and a dead connection is told within 20 seconds.
 */
export const QUIET_LIMIT_MS = 20_000;
type Fetch = (url: string, init: RequestInit) => Promise<Response>;
type Limits = { limitMs?: number; fetchImpl?: Fetch };
const tooLate = () => new DOMException('No answer in time', 'TimeoutError');

/**
 * `fetch` that gives up when nothing arrives for `limitMs`, headers or body, and answers once all of it is here.
 * Leaving (`signal`) rejects as an AbortError, silence as a TimeoutError. The reason is taken from the request itself,
 * because browsers name a download that was cut short differently.
 */
export async function quietFetch(url: string, signal?: AbortSignal, { limitMs = QUIET_LIMIT_MS, fetchImpl = (address, init) => fetch(address, init) }: Limits = {}): Promise<Response> {
  const request = new AbortController();
  const leave = () => request.abort();
  const wait = () => setTimeout(() => request.abort(tooLate()), limitMs);
  let timer = wait();
  const arrived = () => { clearTimeout(timer); timer = wait(); };
  if (signal?.aborted) leave();
  signal?.addEventListener('abort', leave, { once: true });
  try {
    const response = await fetchImpl(url, { signal: request.signal });
    arrived();
    const reader = response.body?.getReader(), pieces: Uint8Array<ArrayBuffer>[] = [];
    for (let piece = await reader?.read(); piece && !piece.done; piece = await reader?.read()) { pieces.push(piece.value); arrived(); }
    request.signal.throwIfAborted();
    return new Response(reader ? new Blob(pieces) : null, { status: response.status, headers: response.headers });
  } catch (error) {
    throw request.signal.aborted ? request.signal.reason : error;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', leave);
  }
}

/** One JSON file, under the same limit. */
export async function fetchPageJson<T>(url: string, signal?: AbortSignal, limits?: Limits): Promise<T> {
  const response = await quietFetch(url, signal, limits);
  if (!response.ok) throw new Error('Page data unavailable');
  return await response.json() as T;
}
