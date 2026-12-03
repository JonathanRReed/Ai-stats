import { describe, expect, test } from 'bun:test';
import { fetchAllPages, PAGE_RETRY_DELAYS_MS, SUPABASE_PAGE_SIZE } from './supabase-pages';

// What PostgREST returned to the refresh job on 2026-12-02 and 2026-12-03, seconds
// after its own bulk publishes: the aa_models read cancelled under the anon role's
// 3 second statement timeout.
const statementTimeout = { code: '57014', details: null, hint: null, message: 'canceling statement due to statement timeout' };
const page = (count: number, offset = 0) => Array.from({ length: count }, (_, index) => ({ id: offset + index }));

function recorder() {
  const waits: number[] = [];
  return { waits, sleep: async (ms: number) => { waits.push(ms); } };
}

describe('fetchAllPages', () => {
  test('retries a page that hit the statement timeout, then returns every row once', async () => {
    const { waits, sleep } = recorder();
    const calls: Array<[number, number]> = [];
    const results = [
      { data: null, error: statementTimeout },
      { data: null, error: statementTimeout },
      { data: page(817), error: null },
    ];
    const rows = await fetchAllPages((from, to) => { calls.push([from, to]); return Promise.resolve(results.shift()!); }, { sleep, warn: () => {} });
    expect(rows).toHaveLength(817);
    expect(calls).toEqual([[0, 999], [0, 999], [0, 999]]);
    expect(waits).toEqual(PAGE_RETRY_DELAYS_MS.slice(0, 2));
  });

  test('retries only the page that timed out, keeping earlier pages and their order', async () => {
    const { waits, sleep } = recorder();
    const calls: number[] = [];
    let secondPageAttempts = 0;
    const rows = await fetchAllPages<{ id: number }>((from) => {
      calls.push(from);
      if (from === 0) return Promise.resolve({ data: page(SUPABASE_PAGE_SIZE), error: null });
      secondPageAttempts += 1;
      return Promise.resolve(secondPageAttempts === 1
        ? { data: null, error: statementTimeout }
        : { data: page(5, SUPABASE_PAGE_SIZE), error: null });
    }, { sleep, warn: () => {} });
    expect(calls).toEqual([0, SUPABASE_PAGE_SIZE, SUPABASE_PAGE_SIZE]);
    expect(rows).toHaveLength(SUPABASE_PAGE_SIZE + 5);
    expect(rows.map((row) => row.id)).toEqual(page(SUPABASE_PAGE_SIZE + 5).map((row) => row.id));
    expect(waits).toEqual([PAGE_RETRY_DELAYS_MS[0]]);
  });

  test('gives up after the bounded retries and throws the timeout itself', async () => {
    const { waits, sleep } = recorder();
    let calls = 0;
    const attempt = fetchAllPages(() => { calls += 1; return Promise.resolve({ data: null, error: statementTimeout }); }, { sleep, warn: () => {} });
    await expect(attempt).rejects.toEqual(statementTimeout);
    expect(calls).toBe(PAGE_RETRY_DELAYS_MS.length + 1);
    expect(waits).toEqual([...PAGE_RETRY_DELAYS_MS]);
  });

  test.each([
    { code: '42501', message: 'permission denied for table aa_models' },
    { code: 'PGRST301', message: 'JWT expired' },
    { message: 'fetch failed' },
  ])('does not retry any other error ($message)', async (error) => {
    const { waits, sleep } = recorder();
    let calls = 0;
    const attempt = fetchAllPages(() => { calls += 1; return Promise.resolve({ data: null, error }); }, { sleep, warn: () => {} });
    await expect(attempt).rejects.toEqual(error);
    expect(calls).toBe(1);
    expect(waits).toEqual([]);
  });

  test('says which attempt is being retried, without the query or a key', async () => {
    const warnings: string[] = [];
    const results = [{ data: null, error: statementTimeout }, { data: page(1), error: null }];
    await fetchAllPages(() => Promise.resolve(results.shift()!), { sleep: async () => {}, warn: (message) => warnings.push(message) });
    expect(warnings).toEqual([`[supabase] page read hit the statement timeout; retry 1 of ${PAGE_RETRY_DELAYS_MS.length} in ${PAGE_RETRY_DELAYS_MS[0]} ms`]);
  });
});
