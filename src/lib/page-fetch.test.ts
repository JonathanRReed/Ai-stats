import { expect, test } from 'bun:test';
import type { ExplorerModel } from './compare-series';
import { createMeasurementLoader, measurementBucket } from './compare-delivery';
import { fetchPageJson } from './page-fetch';

/** A server that never answers, and stops only when the request is given up. */
const silent = (_url: string, init: RequestInit) => new Promise<Response>((_, reject) => {
  const stop = () => reject(init.signal!.reason);
  if (init.signal!.aborted) stop(); else init.signal!.addEventListener('abort', stop);
});
/** Sends one piece every 20 ms, as a slow connection does. After null, nothing more comes. */
const drip = (pieces: (string | null)[]) => async (_url: string, init: RequestInit) => new Response(new ReadableStream<Uint8Array>({
  async start(body) {
    init.signal!.addEventListener('abort', () => { try { body.error(init.signal!.reason); } catch { /* already sent */ } });
    for (const piece of pieces) {
      if (piece === null) return;
      await Bun.sleep(20);
      body.enqueue(new TextEncoder().encode(piece));
    }
    body.close();
  },
}));
const nameOf = (request: Promise<unknown>) => request.then(() => 'answered', (error: Error) => error.name);

test('a connection that never answers ends as a failure, not as an endless wait', async () => {
  expect(await nameOf(fetchPageJson('/x.json', undefined, { limitMs: 5, fetchImpl: silent }))).toBe('TimeoutError');
  // A body that stops halfway is the same thing to a visitor.
  expect(await nameOf(fetchPageJson('/x.json', undefined, { limitMs: 20, fetchImpl: drip(['{"a":', null]) }))).toBe('TimeoutError');
});
test('a download cut short keeps its reason, whatever the browser calls it', async () => {
  // Chromium reports a plain TypeError here, and leaving a view then showed "could not load".
  const vague = async (_url: string, init: RequestInit) => new Response(new ReadableStream<Uint8Array>({
    start(body) { body.enqueue(new Uint8Array([123])); init.signal!.addEventListener('abort', () => body.error(new TypeError('network error'))); },
  }));
  expect(await nameOf(fetchPageJson('/x.json', undefined, { limitMs: 20, fetchImpl: vague }))).toBe('TimeoutError');
  const leaving = new AbortController(), request = nameOf(fetchPageJson('/x.json', leaving.signal, { fetchImpl: vague }));
  await Bun.sleep(10);
  leaving.abort();
  expect(await request).toBe('AbortError');
});
test('a slow download that keeps arriving is never cut off, however long it takes', async () => {
  const pieces = ['{"a":', ...'123456789012', '}'], started = performance.now();
  expect(await fetchPageJson<{ a: number }>('/x.json', undefined, { limitMs: 200, fetchImpl: drip(pieces) })).toEqual({ a: 123456789012 });
  expect(performance.now() - started).toBeGreaterThan(200);
});
test('leaving the view is told apart from a failure', async () => {
  const leaving = new AbortController(), request = nameOf(fetchPageJson('/x.json', leaving.signal, { fetchImpl: silent }));
  leaving.abort();
  expect(await request).toBe('AbortError');
  expect(await nameOf(fetchPageJson('/x.json', AbortSignal.abort(), { fetchImpl: silent }))).toBe('AbortError');
});
test('an answer comes back whole, and an error page does not pass for data', async () => {
  expect(await fetchPageJson<{ a: number }>('/x.json', undefined, { fetchImpl: async () => Response.json({ a: 1 }) })).toEqual({ a: 1 });
  expect(await nameOf(fetchPageJson('/x.json', undefined, { fetchImpl: async () => new Response('gone', { status: 404 }) }))).toBe('Error');
});
/** Every request the charts make goes through a limit. Plain `fetch` has none, whether it is called or handed to a loader. */
test('no chart asks for data without a time limit', async () => {
  for (const file of ['use-page-data.ts', 'compare-delivery.ts', '../components/compare/CompareExplorer.tsx']) {
    const code = await Bun.file(new URL(file, import.meta.url)).text();
    for (const [use] of code.matchAll(/.{0,60}(?<![\w-])fetch\b.{0,30}/g)) expect(`${file}: ${use}`).toBe('');
  }
});
test('the measurement files are given up on too when nothing arrives', async () => {
  const before = globalThis.fetch, signals: (AbortSignal | null | undefined)[] = [];
  globalThis.fetch = (async (_url: string, init?: RequestInit) => { signals.push(init?.signal); throw new TypeError('no connection'); }) as unknown as typeof fetch;
  try {
    const { failedIds } = await createMeasurementLoader('r', [{ id: 'a' }] as ExplorerModel[]).loadPartial(['a']);
    expect(failedIds).toEqual(['a']);
    expect(signals).toEqual([expect.any(AbortSignal)]);
  } finally { globalThis.fetch = before; }
});

test('a dead connection fails every measurement file at once, not four at a time', async () => {
  const ids = Array.from({ length: 40 }, (_, index) => `model-${index}`), files = new Set(ids.map(measurementBucket)).size;
  let asked = 0, dead = true;
  const loader = createMeasurementLoader('r', ids.map((id) => ({ id })) as ExplorerModel[], async () => {
    asked += 1;
    if (!dead) return new Response('', { status: 500 });
    await Bun.sleep(5);
    throw new DOMException('No answer in time', 'TimeoutError');
  });
  expect((await loader.loadPartial(ids)).failedIds).toEqual(ids);
  expect(asked).toBe(4);
  // Retry asks for each of them again.
  dead = false; asked = 0;
  await loader.loadPartial(ids);
  expect(asked).toBe(files);
});

/** React takes a whole island off the page when a part loaded on demand fails and nothing catches it. */
test('every view loaded on demand has something to show when its script fails', async () => {
  const files = [...new Bun.Glob('components/**/*.tsx').scanSync(new URL('..', import.meta.url).pathname)];
  expect(files.length).toBeGreaterThan(20);
  for (const file of files) {
    const code = await Bun.file(new URL('../' + file, import.meta.url)).text();
    for (const [line] of code.matchAll(/(?<!\w)lazy\(.*$/gm)) expect(`${file}: ${line}`).toMatch(/loadOrReload\(.*import\(.*\.catch\(/);
  }
});
test('an answer that comes after the visitor left is not used, also when it was kept', async () => {
  const leave = new AbortController(), answer = Promise.withResolvers<Response>();
  const request = nameOf(fetchPageJson('/x.json', leave.signal, { fetchImpl: () => answer.promise }));
  leave.abort(); answer.resolve(Response.json({}));
  expect(await request).toBe('AbortError');
});
