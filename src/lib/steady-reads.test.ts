import { expect, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createSharedReads, createSteadyFetch, localFiles } from './steady-reads';

const base = 'https://example.test/rest/v1/';
const cancelled = () => Response.json({ code: '57014', message: 'canceling statement due to statement timeout' }, { status: 500 });
const answers = (...list: (() => Response)[]) => {
  const calls: string[] = [], waits: number[] = [];
  const fetchImpl = async (url: string | URL | Request) => { calls.push(String(url)); return (list[calls.length - 1] ?? list.at(-1)!)(); };
  return { calls, waits, steady: createSteadyFetch({ fetchImpl, waits: [1, 2, 3], wait: async ms => { waits.push(ms); } }) };
};
const ok = () => Response.json([{ id: 1 }]);
const post = { method: 'POST', body: '{}' };

test('a read is tried again with growing waits, then gives up', async () => {
  const recovers = answers(cancelled, cancelled, ok);
  expect((await recovers.steady(base + 'aa_models')).status).toBe(200);
  expect(recovers.waits).toEqual([1, 2]);
  const down = answers(cancelled);
  expect((await down.steady(base + 'aa_models')).status).toBe(500);
  expect(down.waits).toEqual([1, 2, 3]);
});

test('a dropped connection is tried again only for calls that can be repeated', async () => {
  const drop = () => { throw new Error('dropped'); };
  for (const path of ['aa_models', 'canonical_models?on_conflict=canonical_key', 'rpc/stage_source_snapshot', 'rpc/promote_source_snapshot']) {
    const calls = answers(drop, ok);
    expect((await calls.steady(base + path, path === 'aa_models' ? {} : post)).status).toBe(200);
  }
  for (const path of ['rpc/claim_catalog_refresh', 'rpc/publish_catalog_refresh', 'rpc/start_intelligence_ingestion', 'aa_models']) {
    const calls = answers(drop, ok);
    await expect(calls.steady(base + path, post)).rejects.toThrow('dropped');
    expect(calls.calls).toHaveLength(1);
  }
});

test('a call that must not run twice is repeated only when Postgres cancelled it', async () => {
  const rolledBack = answers(cancelled, ok);
  expect((await rolledBack.steady(base + 'rpc/publish_catalog_refresh', post)).status).toBe(200);
  const unknown = answers(() => new Response('gateway', { status: 502 }), ok);
  expect((await unknown.steady(base + 'rpc/publish_catalog_refresh', post)).status).toBe(502);
  expect(unknown.calls).toHaveLength(1);
});

test('a rejected request and an outside address are never repeated', async () => {
  const rejected = answers(() => new Response('', { status: 400 }), ok);
  expect((await rejected.steady(base + 'aa_models')).status).toBe(400);
  const outside = answers(() => new Response('', { status: 503 }), ok);
  expect((await outside.steady('https://openrouter.ai/api/v1/models')).status).toBe(503);
  expect([rejected.calls.length, outside.calls.length]).toEqual([1, 1]);
});

const memory = () => {
  const saved = new Map<string, string>();
  return { saved, read: async (name: string) => saved.get(name) ?? null, write: async (name: string, text: string) => { saved.set(name, text); } };
};

test('pages asking together or later share one read', async () => {
  let calls = 0;
  const read = createSharedReads({ fetchImpl: async () => { calls++; return ok(); } });
  const both = await Promise.all([read(base + 'aa_models'), read(base + 'aa_models')]);
  expect(await Promise.all([...both, await read(base + 'aa_models')].map(answer => answer.json()))).toEqual([[{ id: 1 }], [{ id: 1 }], [{ id: 1 }]]);
  expect(calls).toBe(1);
  await read(base + 'aa_models', { headers: { Accept: 'application/vnd.pgrst.object+json' } });
  await read(base + 'aa_models?offset=1000');
  await read(base + 'aa_models', post);
  expect(calls).toBe(4);
});

test('a failed read is passed on, not kept', async () => {
  let calls = 0;
  const files = memory();
  const read = createSharedReads({ files, fetchImpl: async () => { calls++; return calls === 1 ? cancelled() : ok(); } });
  expect((await read(base + 'aa_models')).status).toBe(500);
  expect(files.saved.size).toBe(0);
  expect((await read(base + 'aa_models')).status).toBe(200);
});

test('another process uses the saved copy until it is an hour old, and the key is never saved', async () => {
  let calls = 0, clock = 1_000_000;
  const files = memory(), fetchImpl = async () => { calls++; return ok(); }, now = () => clock;
  const headers = { apikey: 'public-key', Authorization: 'Bearer public-key' };
  await createSharedReads({ files, fetchImpl, now })(base + 'aa_models', { headers });
  clock += 3_599_000;
  const second = createSharedReads({ files, fetchImpl, now });
  expect(await (await second(base + 'aa_models', { headers })).json()).toEqual([{ id: 1 }]);
  expect(calls).toBe(1);
  clock += 1_000;
  await second(base + 'aa_models', { headers });
  expect(calls).toBe(2);
  expect([...files.saved].flat().join()).not.toContain('public-key');
});

test('published builds and tests never use copies saved on a computer', () => {
  for (const env of [{ CI: 'true' }, { CF_PAGES: '1' }, { NODE_ENV: 'test' }, { AI_STATS_LIVE_READS: '1' }]) expect(localFiles(env)).toBeNull();
  expect(localFiles({})).not.toBeNull();
});

test('a command reads the live database every time, while the site build shares its copy', async () => {
  let reads = 0;
  const database = Bun.serve({ port: 0, fetch: () => { reads++; return Response.json([{ id: reads }]); } });
  const folder = await mkdtemp(join(tmpdir(), 'live-reads-'));
  const command = async (site: boolean) => {
    // The environment of a person's own computer: no CI, no test mode.
    const env = { PATH: process.env.PATH!, TMPDIR: folder, PUBLIC_SUPABASE_URL: `http://127.0.0.1:${database.port}`, PUBLIC_SUPABASE_ANON_KEY: 'public', ...(site ? { SSR: '1' } : {}) };
    const run = Bun.spawn(['bun', '-e', `const { supabase } = await import(${JSON.stringify(resolve('src/lib/supabase.ts'))}); console.log((await supabase.from('aa_models').select('id')).data[0].id)`], { env, cwd: folder, stdout: 'pipe', stderr: 'pipe' });
    return Number((await new Response(run.stdout).text()).trim());
  };
  try {
    expect([await command(true), await command(true)]).toEqual([1, 1]);
    expect([await command(false), await command(false)]).toEqual([2, 3]);
  } finally {
    database.stop(true);
    await rm(folder, { recursive: true });
  }
});
