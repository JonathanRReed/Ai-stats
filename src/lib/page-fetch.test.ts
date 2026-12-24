import { expect, test } from 'bun:test';
import { fetchPageJson, withinLimit } from './page-fetch';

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
/** Every request the charts make goes through a limit. */
test('no chart asks for data without a time limit', async () => {
  for (const file of ['use-page-data.ts', 'compare-delivery.ts', '../components/compare/CompareExplorer.tsx']) {
    const code = await Bun.file(new URL(file, import.meta.url)).text();
    for (const [call] of code.matchAll(/(?<![\w.])fetch\((?:[^()]|\([^()]*\))*\)/g)) expect(`${file}: ${call}`).toBe('');
  }
});

test('a script that never arrives gives way too, and one that does is passed on', async () => {
  expect(await nameOf(withinLimit(new Promise(() => {}), 5))).toBe('TimeoutError');
  expect(await withinLimit(Promise.resolve('here'), 5)).toBe('here');
});
/** React takes a whole island off the page when a part loaded on demand fails and nothing catches it. */
test('every view loaded on demand has something to show when its script fails', async () => {
  const files = [...new Bun.Glob('components/**/*.tsx').scanSync(new URL('..', import.meta.url).pathname)];
  expect(files.length).toBeGreaterThan(20);
  for (const file of files) {
    const code = await Bun.file(new URL('../' + file, import.meta.url)).text();
    for (const [line] of code.matchAll(/(?<!\w)lazy\(.*$/gm)) expect(`${file}: ${line}`).toMatch(/withinLimit\(import\(.*\.catch\(/);
  }
});
