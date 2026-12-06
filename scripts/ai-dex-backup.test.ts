import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { CRON_TOKEN_HEADER, isAuthorizedCaller, isServiceCaller, timingSafeEqual } from '../supabase/functions/_shared/service-caller';
import * as retention from '../supabase/functions/ai-dex-backup/retention';

const KEY = 'service-role-key-from-env';
const CRON_TOKEN = 'scheduler-token-from-vault';
const CRON_SHA = new Bun.CryptoHasher('sha256').update(CRON_TOKEN).digest('hex');
const b64url = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
const forged = `${b64url({ alg: 'none', typ: 'JWT' })}.${b64url({ role: 'service_role', iss: 'supabase' })}.`;
const wrongSignature = `${b64url({ alg: 'HS256', typ: 'JWT' })}.${b64url({ role: 'service_role' })}.c2lnbmF0dXJl`;

test('backup auth refuses a forged unsigned token that claims role=service_role', () => {
  expect(isServiceCaller(`Bearer ${forged}`, KEY)).toBe(false);
  expect(isServiceCaller(`Bearer ${wrongSignature}`, KEY)).toBe(false);
});

test('backup auth accepts only the exact service-role key from the environment', () => {
  expect(isServiceCaller(`Bearer ${KEY}`, KEY)).toBe(true);
  expect(isServiceCaller(KEY, KEY)).toBe(false);
  expect(isServiceCaller(`Bearer ${KEY}x`, KEY)).toBe(false);
  expect(isServiceCaller(`Bearer ${KEY.slice(0, -1)}`, KEY)).toBe(false);
  expect(isServiceCaller(`bearer ${KEY}`, KEY)).toBe(false);
});

test('backup auth refuses every caller when the environment key is missing', () => {
  for (const key of [undefined, '']) {
    expect(isServiceCaller('Bearer ', key)).toBe(false);
    expect(isServiceCaller('Bearer undefined', key)).toBe(false);
    expect(isServiceCaller(`Bearer ${forged}`, key)).toBe(false);
  }
});

test('the scheduler token is accepted only by its exact SHA-256 digest', async () => {
  const h = (init: Record<string, string>) => new Headers(init);
  expect(await isAuthorizedCaller(h({ Authorization: `Bearer ${KEY}` }), KEY, CRON_SHA)).toBe(true);
  expect(await isAuthorizedCaller(h({ Authorization: 'Bearer gateway-jwt', 'x-cron-token': CRON_TOKEN }), KEY, CRON_SHA)).toBe(true);
  expect(await isAuthorizedCaller(h({ 'x-cron-token': CRON_TOKEN }), undefined, CRON_SHA)).toBe(true);
  for (const token of [`${CRON_TOKEN}x`, CRON_TOKEN.slice(1), CRON_SHA, '', forged]) {
    expect(await isAuthorizedCaller(h({ Authorization: 'Bearer gateway-jwt', 'x-cron-token': token }), KEY, CRON_SHA)).toBe(false);
  }
  expect(await isAuthorizedCaller(h({ Authorization: `Bearer ${CRON_TOKEN}` }), KEY, CRON_SHA)).toBe(false);
  for (const digest of [undefined, '', CRON_SHA.toUpperCase(), CRON_SHA.slice(1), 'test-value']) {
    expect(await isAuthorizedCaller(h({ 'x-cron-token': CRON_TOKEN }), KEY, digest)).toBe(false);
  }
});

test('constant-time comparison matches plain equality', () => {
  expect(timingSafeEqual('abc', 'abc')).toBe(true);
  expect(timingSafeEqual('abd', 'abc')).toBe(false);
  expect(timingSafeEqual('ab', 'abc')).toBe(false);
  expect(timingSafeEqual('abcd', 'abc')).toBe(false);
  expect(timingSafeEqual('', '')).toBe(true);
});

const run = (id: string, tables = ['public.a', 'public.b'], chunks = 2) => [
  `${id}/schema.json.gz`,
  ...tables.flatMap((t) => [
    ...Array.from({ length: chunks }, (_, i) => `${id}/${t}/${String(i).padStart(5, '0')}.ndjson.gz`),
    `${id}/_done/${t}.json`,
  ]),
];

test('retention keeps the newest N runs and lists every object of the older ones', () => {
  const objects = [...run('2026-11-21'), ...run('2026-11-28'), ...run('2026-12-05'), ...run('2026-12-12'), ...run('2026-12-19')];
  const plan = retention.planRetention(objects.toReversed(), '2026-12-19', 3);
  expect(plan.keptRuns).toEqual(['2026-12-05', '2026-12-12', '2026-12-19']);
  expect(plan.prunedRuns).toEqual(['2026-11-21', '2026-11-28']);
  expect(plan.paths.toSorted()).toEqual([...run('2026-11-21'), ...run('2026-11-28')].toSorted());
});

test('retention never touches objects outside a dated run prefix', () => {
  const objects = [...run('2026-11-21'), ...run('2026-12-19'), 'README.txt', 'manual/test.ndjson.gz', '2026-1-01/x', '.emptyFolderPlaceholder'];
  expect(retention.planRetention(objects, '2026-12-19', 1).paths).toEqual(run('2026-11-21'));
});

test('retention prunes nothing when there are no more runs than N', () => {
  const objects = [...run('2026-11-21'), ...run('2026-11-28')];
  expect(retention.planRetention(objects, '2026-11-28', 2).paths).toEqual([]);
  expect(retention.planRetention(objects, '2026-11-28', 4).paths).toEqual([]);
});

test('retention prunes nothing when the verified run is not among the newest N', () => {
  const objects = [...run('2026-11-21'), ...run('2026-11-28'), ...run('2026-12-05')];
  expect(retention.planRetention(objects, '2026-11-21', 2)).toEqual({ keptRuns: ['2026-11-21', '2026-11-28', '2026-12-05'], prunedRuns: [], paths: [] });
  expect(retention.planRetention(objects, '2026-12-31', 2).paths).toEqual([]);
});

test('keep must be a whole number from 1 to 52, defaulting to 4', () => {
  expect(retention.parseKeepRuns(undefined)).toBe(4);
  expect(retention.parseKeepRuns(7)).toBe(7);
  for (const bad of [0, -1, 1.5, '4', 53, Number.NaN]) expect(() => retention.parseKeepRuns(bad)).toThrow();
  expect(() => retention.planRetention([], '2026-12-05', 0)).toThrow();
});

test('a run is complete only with its schema dump and a done marker for every table', () => {
  const objects = run('2026-12-05', ['public.a', 'private.b']);
  expect(retention.missingFromRun('2026-12-05', objects, ['public.a', 'private.b'])).toEqual([]);
  expect(retention.missingFromRun('2026-12-05', objects, ['public.a', 'private.b', 'public.c'])).toEqual(['public.c']);
  expect(retention.missingFromRun('2026-12-05', objects.filter((o) => !o.endsWith('schema.json.gz')), ['public.a'])).toEqual(['schema.json.gz']);
  expect(retention.missingFromRun('2026-12-05', run('2026-11-28'), ['public.a'])).toEqual(['schema.json.gz', 'public.a']);
});

// Runs the real handler with Postgres and Storage replaced by fakes.
const source = readFileSync(new URL('../supabase/functions/ai-dex-backup/index.ts', import.meta.url), 'utf8')
  .replace(/^import [\s\S]*?;$/gm, '');
const code = new Bun.Transpiler({ loader: 'ts' }).transformSync(source);

const marker = (extra: Record<string, unknown> = {}) => ({ snapshot_xmin: '73994', changes_at_start: '5', consistent: true, ...extra });

type Setup = {
  envKey?: string | null;
  manifest?: { chunks: number; verified: number };
  tables?: string[];
  objects?: string[];
  markers?: Record<string, unknown>;
  counters?: Record<string, string>;
  key?: { col: string; type: string }[];
  rows?: { k: string[]; j: string }[];
  table?: { total: string; newer: string; changes?: string; exported?: string };
};

function setup({
  envKey = KEY as string | null,
  manifest = { chunks: 4, verified: 4 },
  tables = ['public.a', 'public.b'],
  objects = [] as string[],
  markers = {},
  counters,
  key = [{ col: 'id', type: 'bigint' }],
  rows = [],
  table = { total: '0', newer: '0', changes: '5' },
}: Setup = {}) {
  const removed: string[][] = [];
  const uploads: Record<string, Uint8Array> = {};
  const queries: string[] = [];
  const chained: Record<string, string>[] = [];
  let handler: (request: Request) => Promise<Response> = async () => new Response();
  const sql = (strings: TemplateStringsArray | unknown) => {
    if (!Array.isArray(strings)) return { helper: strings };
    const text = (strings as string[]).join('?');
    queries.push(text);
    if (text.includes('order by schema_name, table_name, chunk offset')) return Promise.resolve([]);
    if (text.includes('coalesce(sum(row_count), 0)')) return Promise.resolve([{ rows: table.exported ?? table.total }]);
    if (text.includes('from private.backup_manifest where run_id')) return Promise.resolve([manifest]);
    if (text.includes('with ordinality')) return Promise.resolve(key);
    if (text.includes('to_jsonb(t)::text as j')) return Promise.resolve(rows);
    if (text.includes('as newer')) return Promise.resolve([table]);
    if (text.includes('where schemaname = ')) return Promise.resolve(table.changes === undefined ? [] : [{ changes: table.changes }]);
    if (text.includes('from pg_stat_user_tables')) {
      return Promise.resolve(Object.entries(counters ?? Object.fromEntries(tables.map((t) => [t, '5']))).map(([name, changes]) => ({ name, changes })));
    }
    if (text.includes('as name')) return Promise.resolve(tables.map((name) => ({ name })));
    if (text.includes('from storage.objects')) return Promise.resolve(objects.map((name) => ({ name })));
    return Promise.resolve([]);
  };
  const markerFor = (path: string) => {
    const name = path.match(/\/_done\/(.+)\.json$/)?.[1];
    if (!name || !objects.includes(path)) return null;
    return name in markers ? markers[name] : marker();
  };
  const storage = {
    from: () => ({
      remove: async (paths: string[]) => { removed.push(paths); return { error: null }; },
      upload: async (path: string, body: Uint8Array) => { uploads[path] = body; return { error: null }; },
      download: async (path: string) => {
        const found = markerFor(path);
        return found === null ? { data: null, error: { message: 'not found' } } : { data: { text: async () => (typeof found === 'string' ? found : JSON.stringify(found)) }, error: null };
      },
    }),
  };
  runInNewContext(code, {
    ...retention, CRON_TOKEN_HEADER, isAuthorizedCaller, TextEncoder, Response, JSON, console: { log() {} },
    crypto, CompressionStream, Blob,
    EdgeRuntime: { waitUntil() {} },
    fetch: async (_url: string, init: { headers: Record<string, string> }) => { chained.push(init.headers); return new Response(''); },
    postgres: () => sql,
    createClient: () => ({ storage }),
    Deno: { env: { get: (name: string) => (name === 'SUPABASE_SERVICE_ROLE_KEY' ? envKey ?? undefined : name === 'AI_STATS_CRON_TOKEN_SHA256' ? CRON_SHA : 'https://example.test') }, serve: (fn: typeof handler) => { handler = fn; } },
  });
  const call = (body: unknown, authorization = `Bearer ${KEY}`, cronToken?: string) =>
    handler(new Request('https://example.test', { method: 'POST', headers: { Authorization: authorization, ...(cronToken === undefined ? {} : { 'x-cron-token': cronToken }) }, body: JSON.stringify(body) }));
  return { call, removed, queries, uploads, chained };
}

test('backup handler refuses a forged service_role token and a missing env key before touching the database', async () => {
  const forgedCall = setup();
  expect((await forgedCall.call({ mode: 'probe' }, `Bearer ${forged}`)).status).toBe(401);
  expect(forgedCall.queries).toEqual([]);
  const noKey = setup({ envKey: null });
  expect((await setup({ envKey: '' }).call({ mode: 'probe' }, 'Bearer ')).status).toBe(401);
  expect((await noKey.call({ mode: 'probe' })).status).toBe(401);
  expect((await noKey.call({ mode: 'probe' }, 'Bearer undefined')).status).toBe(401);
  expect((await setup().call({ mode: 'probe' })).status).toBe(400);
  expect((await setup().call({ mode: 'probe' }, 'Bearer gateway-jwt', CRON_TOKEN)).status).toBe(400);
  expect((await setup().call({ mode: 'probe' }, 'Bearer gateway-jwt', `${CRON_TOKEN}x`)).status).toBe(401);
  expect((await setup().call({ mode: 'probe' }, `Bearer ${CRON_TOKEN}`)).status).toBe(401);
});

test('backup handler no longer decodes token claims', () => {
  expect(source).not.toMatch(/atob|service_role"/);
  expect(source).toContain('await isAuthorizedCaller(req.headers, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"), Deno.env.get("AI_STATS_CRON_TOKEN_SHA256"))');
});

const history = [...run('2026-11-21'), ...run('2026-11-28'), ...run('2026-12-05')];

test('a verify pass that ends on a complete, fully verified run prunes older runs', async () => {
  const backup = setup({ objects: history });
  const response = await (await backup.call({ mode: 'verify', run: '2026-12-05', offset: 9, prune: true, keep: 2 })).json();
  expect(response.retention).toEqual({ pruned: true, keep: 2, kept_runs: ['2026-11-28', '2026-12-05'], pruned_runs: ['2026-11-21'], objects_removed: 7 });
  expect(backup.removed.flat()).toEqual(run('2026-11-21'));
  expect(backup.queries.some((q) => q.includes('delete from private.backup_manifest'))).toBe(true);
});

test('pruning never runs after an unverified, incomplete or unrequested verify pass', async () => {
  const cases = [
    setup({ objects: history, manifest: { chunks: 4, verified: 3 } }),
    setup({ objects: history, manifest: { chunks: 0, verified: 0 } }),
    setup({ objects: history, tables: ['public.a', 'public.b', 'public.new_table'] }),
    setup({ objects: history.filter((o) => o !== '2026-12-05/schema.json.gz') }),
    setup({ objects: history, markers: { 'public.b': marker({ consistent: false, note: '1 rows written after the start' }) } }),
    setup({ objects: history, markers: { 'public.b': marker({ snapshot_xmin: '74001' }) } }),
    setup({ objects: history, markers: { 'public.b': { chunks: 2 } } }),
    setup({ objects: history, markers: { 'public.b': 'not json' } }),
    setup({ objects: history, counters: { 'public.a': '5', 'public.b': '6' } }),
  ];
  for (const backup of cases) {
    const response = await (await backup.call({ mode: 'verify', run: '2026-12-05', prune: true, keep: 1 })).json();
    expect(response.retention.pruned).toBe(false);
    expect(backup.removed).toEqual([]);
  }
  const unrequested = setup({ objects: history });
  expect((await (await unrequested.call({ mode: 'verify', run: '2026-12-05', keep: 1 })).json()).retention).toBeUndefined();
  expect(unrequested.removed).toEqual([]);
  expect((await setup().call({ mode: 'verify', run: '2026-12-05', prune: true, keep: 0 })).status).toBe(500);
});

test('the run counts as one snapshot only when every marker is unchanged, from the same start and still at its start counter', () => {
  const now = { 'public.a': '5', 'private.b': '5' };
  expect(retention.snapshotProblems({ 'public.a': marker(), 'private.b': marker() }, now)).toEqual([]);
  expect(retention.snapshotProblems({ 'public.a': marker(), 'private.b': null }, now)).toEqual(['private.b: no readable done marker']);
  expect(retention.snapshotProblems({ 'public.a': marker(), 'private.b': marker({ snapshot_xmin: undefined }) }, now)).toEqual(['private.b: no snapshot recorded']);
  expect(retention.snapshotProblems({ 'public.a': marker(), 'private.b': marker({ consistent: false, note: '3 rows now, 2 exported' }) }, now))
    .toEqual(['private.b: changed during the run (3 rows now, 2 exported)']);
  expect(retention.snapshotProblems({ 'public.a': marker(), 'private.b': marker({ snapshot_xmin: '80000' }) }, now))
    .toEqual(['tables started from different snapshots: 73994, 80000']);
  expect(retention.snapshotProblems({ 'public.a': marker(), 'private.b': marker() }, { 'public.a': '5', 'private.b': '7' }))
    .toEqual(['private.b: write counter 5 at the start, 7 now']);
  expect(retention.snapshotProblems({ 'public.a': marker() }, {})).toEqual(['public.a: write counter 5 at the start, missing now']);
});

test('pruning ignores the manifest table, which the export never writes', async () => {
  const backup = setup({ objects: history, tables: ['private.backup_manifest', 'public.a', 'public.b'] });
  const response = await (await backup.call({ mode: 'verify', run: '2026-12-05', prune: true, keep: 2 })).json();
  expect(response.retention.pruned).toBe(true);
});

const start = { mode: 'export', run: '2026-12-05', schema: 'public', table: 'benchmark_observation_runs', limit: 2, snapshot_xmin: '73994', changes_at_start: 5 };
const compositeKey = [{ col: 'series_id', type: 'integer' }, { col: 'first_observed_at', type: 'timestamp with time zone' }];
const page = [
  { k: ['1', '2026-11-21 04:41:00.123456+00'], j: '{"series_id":1}' },
  { k: ['1', '2026-11-21 04:41:00.123457+00'], j: '{"series_id":1}' },
];

test('export pages a composite key and carries the whole key to the next call', async () => {
  const backup = setup({ key: compositeKey, rows: page });
  const response = await (await backup.call(start)).json();
  expect(response).toMatchObject({ done: false, rows: 2 });
  expect(response.next).toMatchObject({ chunk: 1, after: ['1', '2026-11-21 04:41:00.123457+00'], snapshot_xmin: '73994', changes_at_start: 5 });
  expect(Object.keys(backup.uploads)).toEqual(['2026-12-05/public.benchmark_observation_runs/00000.ndjson.gz']);
  const second = await (await setup({ key: compositeKey, rows: page }).call(response.next)).json();
  expect(second.next.after).toEqual(['1', '2026-11-21 04:41:00.123457+00']);
});

test('a chained export forwards the scheduler token to the next call', async () => {
  const backup = setup({ key: compositeKey, rows: page });
  await backup.call({ ...start, chain: true }, 'Bearer gateway-jwt', CRON_TOKEN);
  expect(backup.chained).toEqual([{ Authorization: 'Bearer gateway-jwt', 'Content-Type': 'application/json', 'x-cron-token': CRON_TOKEN }]);
  const keyed = setup({ key: compositeKey, rows: page });
  await keyed.call({ ...start, chain: true });
  expect(keyed.chained).toEqual([{ Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' }]);
});

test('the last chunk writes a done marker that records the start and whether the table changed', async () => {
  const quiet = setup({ key: compositeKey, rows: page.slice(0, 1), table: { total: '5', newer: '0', changes: '5' } });
  expect(await (await quiet.call({ ...start, chunk: 2, after: page[0].k })).json()).toMatchObject({ done: true, consistent: true });
  const written = JSON.parse(new TextDecoder().decode(quiet.uploads['2026-12-05/_done/public.benchmark_observation_runs.json']));
  expect(written).toMatchObject({ chunks: 3, rows: 5, snapshot_xmin: '73994', changes_at_start: '5', consistent: true });

  const cases: [Setup['table'], string][] = [
    [{ total: '5', newer: '2', changes: '5' }, '2 rows written after the start'],
    [{ total: '4', newer: '0', changes: '5', exported: '5' }, '4 rows now, 5 exported'],
    [{ total: '5', newer: '0', changes: '6' }, 'write counter 5 to 6'],
    [{ total: '5', newer: '0' }, 'no write counters'],
  ];
  for (const [table, note] of cases) {
    const busy = setup({ key: compositeKey, rows: [], table });
    expect(await (await busy.call({ ...start, chunk: 3, after: page[1].k })).json()).toMatchObject({ done: true, consistent: false, note });
  }
});

test('export refuses calls that cannot be part of one consistent run', async () => {
  const refused = [
    { ...start, snapshot_xmin: undefined },
    { ...start, snapshot_xmin: 73994 },
    { ...start, changes_at_start: undefined },
    { ...start, changes_at_start: -1 },
    { ...start, after: '1' },
    { ...start, schema: 'private', table: 'backup_manifest' },
  ];
  for (const body of refused) expect((await setup({ key: compositeKey, rows: page }).call(body)).status).toBe(500);
  const unsupported = await setup({ key: [{ col: 'id', type: 'numeric' }] }).call({ ...start });
  expect(await unsupported.json()).toEqual({ error: 'unsupported key type numeric' });
});

test('verify_jwt is pinned on for the backup function and the schedule prunes only through verify', () => {
  const config = readFileSync(new URL('../supabase/config.toml', import.meta.url), 'utf8');
  expect(config).toMatch(/\[functions\.ai-dex-backup\]\s*\nverify_jwt = true/);
  const schedule = readFileSync(new URL('../supabase/migrations/20261204120000_schedule_ai_dex_backup.sql', import.meta.url), 'utf8');
  expect(schedule.match(/'prune', true/g)).toHaveLength(1);
  expect(schedule).toContain("'mode', 'verify'");
  expect(schedule).not.toMatch(/Bearer ey/);
  expect(schedule).toContain("'snapshot_xmin', run.snapshot_xmin");
  expect(schedule).toContain('pg_snapshot_xmin(pg_current_snapshot())::text as snapshot_xmin');
  expect(schedule).toContain("'changes_at_start', coalesce(s.n_tup_ins + s.n_tup_upd + s.n_tup_del, 0)");
  expect(schedule).toContain("not (n.nspname = 'private' and c.relname = 'backup_manifest')");
  expect(schedule).not.toContain('array_length(i.indkey');
});
