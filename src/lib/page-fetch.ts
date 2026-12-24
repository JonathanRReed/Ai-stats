/**
 * How long a chart waits with nothing arriving before it says so and offers Retry. Each piece that arrives starts the
 * wait again, so a slow phone still gets the largest file (150 kB), and a dead connection is told within 20 seconds.
 */
export const QUIET_LIMIT_MS = 20_000;
type Fetch = (url: string, init: RequestInit) => Promise<Response>;
type Limits = { limitMs?: number; fetchImpl?: Fetch };
const tooLate = () => new DOMException('No answer in time', 'TimeoutError');

/** `work`, or a TimeoutError once the limit has passed. For what cannot be given up or watched, such as a script. */
export function withinLimit<T>(work: Promise<T>, limitMs = QUIET_LIMIT_MS): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const late = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(tooLate()), limitMs); });
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
}

/** `fetch` that gives up when nothing arrives for `limitMs`, headers or body. Leaving (`signal`) rejects as an AbortError, silence as a TimeoutError. */
export async function quietFetch(url: string, signal?: AbortSignal, { limitMs = QUIET_LIMIT_MS, fetchImpl = (address, init) => fetch(address, init) }: Limits = {}): Promise<Response> {
  const request = new AbortController();
  const leave = () => { clearTimeout(timer); request.abort(); };
  const wait = () => setTimeout(() => request.abort(tooLate()), limitMs);
  let timer = wait();
  const done = () => { clearTimeout(timer); signal?.removeEventListener('abort', leave); };
  if (signal?.aborted) leave();
  signal?.addEventListener('abort', leave, { once: true });
  try {
    const response = await fetchImpl(url, { signal: request.signal });
    if (!response.body) { done(); return response; }
    const watched = new TransformStream<Uint8Array, Uint8Array>({
      transform(piece, next) { clearTimeout(timer); timer = wait(); next.enqueue(piece); },
      flush: done,
    });
    return new Response(response.body.pipeThrough(watched), { status: response.status, headers: response.headers });
  } catch (error) { done(); throw error; }
}

/** One JSON file, under the same limit. */
export async function fetchPageJson<T>(url: string, signal?: AbortSignal, limits?: Limits): Promise<T> {
  const response = await quietFetch(url, signal, limits);
  if (!response.ok) { void response.body?.cancel(); throw new Error('Page data unavailable'); }
  return await response.json() as T;
}
