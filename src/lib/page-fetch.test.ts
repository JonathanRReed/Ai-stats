import { expect, test } from 'bun:test';
import { fetchPageJson } from './page-fetch';

/** A server that never answers, and stops only when the request is given up. */
const silent = (_url: string, init: RequestInit) => new Promise<Response>((_, reject) => {
  const stop = () => reject(init.signal!.reason);
  if (init.signal!.aborted) stop(); else init.signal!.addEventListener('abort', stop);
});
const nameOf = (request: Promise<unknown>) => request.then(() => 'answered', (error: Error) => error.name);

test('a connection that never answers ends as a failure, not as an endless wait', async () => {
  expect(await nameOf(fetchPageJson('/x.json', undefined, { limitMs: 5, fetchImpl: silent }))).toBe('TimeoutError');
  // A body that stops halfway is the same thing to a visitor.
  const half = (_url: string, init: RequestInit) => Promise.resolve({ ok: true, json: () => silent('', init) } as unknown as Response);
  expect(await nameOf(fetchPageJson('/x.json', undefined, { limitMs: 5, fetchImpl: half }))).toBe('TimeoutError');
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
    for (const [call] of code.matchAll(/(?<![\w.])fetch\((?:[^()]|\([^()]*\))*\)/g)) expect(call).toContain('AbortSignal.timeout(');
  }
});
