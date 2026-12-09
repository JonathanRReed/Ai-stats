import { expect, mock, test } from 'bun:test';

const published = { fetchedAt: '2026-10-01T00:00:00Z', epochModels: [], epochBenchmarks: [],
  epochRuns: [{ id: 'r', model_version: 'x', benchmark_id: 'b', score: 8,
    release_date: null, organization: null, country: null, stderr: null }] };

let publishedReads = 0;
mock.module('./epoch-snapshot', () => ({
  getPublicEpochSnapshot: async () => {
    if (++publishedReads === 1) throw new Error('temporary artifact failure');
    return published;
  },
}));
const unexpectedLegacyRead = async () => { throw new Error('unexpected legacy read'); };
mock.module('./supabase', () => ({
  getEpochBenchmarks: unexpectedLegacyRead,
  getEpochBenchmarkRuns: unexpectedLegacyRead,
  getHydratedEpochModels: unexpectedLegacyRead,
  supabase: {
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({ data: null, error: new Error('cache unavailable') }),
        }),
      }),
    }),
  },
}));
const evidence = await import('./epoch-evidence');

test('a present invalid cache falls back to the validated artifact, never uncommitted legacy rows', async () => {
  let legacyCalls = 0;
  const result = await evidence.readEpochEvidence?.({
    published: async () => published,
    cache: async () => ({ found: true, evidence: null }),
    receipt: async () => '2026-10-02T00:00:00Z',
    legacy: async () => { legacyCalls++; return { ...published, fetchedAt: '2026-10-02T00:00:00Z' }; },
  });
  expect(result).toEqual(published);
  expect(legacyCalls).toBe(0);
});
test('a valid newer cache replaces the artifact without loading legacy corpus tables', async () => {
  let legacyCalls = 0;
  const cached = { ...published, fetchedAt: '2026-10-02T00:00:00Z' };
  const result = await evidence.readEpochEvidence?.({
    published: async () => published,
    cache: async () => ({ found: true, evidence: cached }),
    receipt: async () => '2026-10-03T00:00:00Z',
    legacy: async () => { legacyCalls++; return published; },
  });
  expect(result).toEqual(cached);
  expect(legacyCalls).toBe(0);
});

test('cache query failure cannot expose a newer unvalidated legacy import',async()=>{
  let calls=0;
  const result=await evidence.readEpochEvidence({published:async()=>published,
    cache:async()=>{throw new Error('timeout');},receipt:async()=>'2026-10-02T00:00:00Z',
    legacy:async()=>{calls++;return {...published,fetchedAt:'2026-10-02T00:00:00Z'};}});
  expect(result).toEqual(published);expect(calls).toBe(0);
});
test('an absent cache still prefers the validated artifact over legacy row freshness',async()=>{
  let calls=0;
  const result=await evidence.readEpochEvidence({published:async()=>published,
    cache:async()=>({found:false,evidence:null}),receipt:async()=>'2026-10-02T00:00:00Z',
    legacy:async()=>{calls++;return {...published,fetchedAt:'2026-10-02T00:00:00Z'};}});
  expect(result).toEqual(published);expect(calls).toBe(0);
});

test('a wholly unavailable first Epoch read is retried and recovered evidence is cached', async () => {
  expect(await evidence.getEpochEvidence()).toEqual({
    fetchedAt: null, epochBenchmarks: [], epochRuns: [], epochModels: [],
  });
  const [first, second] = await Promise.all([evidence.getEpochEvidence(), evidence.getEpochEvidence()]);
  expect(first).toEqual(published);
  expect(first).toBe(second);
  expect(await evidence.getEpochEvidence()).toBe(first);
  expect(publishedReads).toBe(2);
});
