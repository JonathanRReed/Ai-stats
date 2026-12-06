import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { isAuthorizedCaller } from '../supabase/functions/_shared/service-caller';

const source = readFileSync(new URL('../supabase/functions/ingest-artificialanalysis/index.ts', import.meta.url), 'utf8')
  .replace(/^import .*;$/gm, '');
const code = new Bun.Transpiler({ loader: 'ts' }).transformSync(source);
const setup = (fetcher = async () => Response.json({})) => {
  let handler: (request: Request) => Promise<Response> = async () => new Response();
  const context = { URL, Request, Response, atob, fetch: fetcher, console, isAuthorizedCaller,
    Deno: { env: { get: () => 'test-service' }, serve: (fn: typeof handler) => { handler = fn; } } };
  runInNewContext(code, context);
  return { context, handler };
};

test('AA ingestion rejects an anonymous caller before contacting AA', async () => {
  let calls = 0;
  const { handler } = setup(async () => { calls++; return Response.json({}); });
  expect((await handler(new Request('https://example.test', { headers: { Authorization: 'Bearer anon' } }))).status).toBe(401);
  expect(calls).toBe(0);
});

test('AA pagination rejects empty or mixed-version snapshots', async () => {
  const { context } = setup(async () => Response.json({ intelligence_index_version: 4.1, data: [{ id: 'two' }] }));
  await expect(runInNewContext("fetchAllPages('language/models/free', 'key', {body:{data:[]}})", context)).rejects.toThrow('empty snapshot');
  await expect(runInNewContext("fetchAllPages('language/models/free', 'key', {body:{intelligence_index_version:4.2,data:[{id:'one'}],pagination:{page:1,has_more:true}}}, fetch)", context)).rejects.toThrow('version changed');
});

test('AA model mapping retains unknown evaluation fields and response provenance', () => {
  const { context } = setup();
  const row = runInNewContext("mapModel({id:'one',evaluations:{artificial_analysis_intelligence_index:0.7,new_future_metric:12}}, {path:'language/models/free',intelligenceIndexVersion:4.2,tier:'free'}, '2026-09-05T12:00:00Z')", context);
  expect(row.aa_intelligence_index).toBe(0.7);
  expect(row.evaluations.new_future_metric).toBe(12);
  expect(row.source_metadata.intelligence_index_version).toBe(4.2);
  expect(row.source_metadata.performance_prompt).toBe('v3');
  expect(row.last_seen).toBe('2026-09-05T12:00:00Z');
});

test('AA speed and latency come from performance_v3, not the retired performance object', () => {
  const { context } = setup();
  const result = "{path:'language/models/free',intelligenceIndexVersion:4.2,tier:'free'}";
  const measured = runInNewContext(`mapModel({id:'one',
    performance:{median_output_tokens_per_second:150,median_time_to_first_token_seconds:12,median_time_to_first_answer_token_seconds:12},
    performance_v3:{mean_output_tokens_per_second:140,mean_time_to_first_token_seconds:13.97,mean_time_to_first_answer_token_seconds:13.97}},
    ${result}, '2026-12-04T13:00:00Z')`, context);
  expect(measured.median_output_tokens_per_second).toBe(140);
  expect(measured.median_time_to_first_token_seconds).toBe(13.97);
  expect(measured.median_time_to_first_answer_token).toBe(13.97);
  const unmeasured = runInNewContext(`mapModel({id:'two',performance:{median_output_tokens_per_second:null},performance_v3:null}, ${result}, '2026-12-10T13:00:00Z')`, context);
  expect(unmeasured.median_output_tokens_per_second).toBeNull();
  expect(unmeasured.median_time_to_first_token_seconds).toBeNull();
  expect(unmeasured.median_time_to_first_answer_token).toBeNull();
});

test('AA pagination rejects a failed continuation instead of importing page one', async () => {
  const { context } = setup(async () => new Response('unavailable', { status: 503 }));
  await expect(runInNewContext("fetchAllPages('language/models/free', 'key', {body:{intelligence_index_version:4.2,data:[{id:'one'}],pagination:{page:1,has_more:true}}}, fetch)", context)).rejects.toThrow('page 2: 503');
});

const KEY = 'service-role-key-from-env';
const CRON_TOKEN = 'scheduler-token-from-vault';
const CRON_SHA = new Bun.CryptoHasher('sha256').update(CRON_TOKEN).digest('hex');
const b64url = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
const forged = `${b64url({ alg: 'none', typ: 'JWT' })}.${b64url({ role: 'service_role', iss: 'supabase' })}.`;

// Runs the real handler with the env key, Supabase client and AA fetch replaced by fakes.
function authSetup(envKey: string | undefined) {
  const work: string[] = [];
  let handler: (request: Request) => Promise<Response> = async () => new Response();
  const createClient = () => ({ rpc: async (name: string) => { work.push(name); return { data: { claimed: false, reason: 'test' }, error: null }; } });
  runInNewContext(code, {
    URL, Request, Response, atob, console, isAuthorizedCaller, createClient,
    fetch: async () => { work.push('fetch'); return Response.json({}); },
    Deno: { env: { get: (name: string) => (name === 'SUPABASE_SERVICE_ROLE_KEY' ? envKey : name === 'AI_STATS_CRON_TOKEN_SHA256' ? CRON_SHA : 'test-value') }, serve: (fn: typeof handler) => { handler = fn; } },
  });
  const call = (authorization: string, cronToken?: string) => handler(new Request('https://example.test', { method: 'POST', headers: { Authorization: authorization, ...(cronToken === undefined ? {} : { 'x-cron-token': cronToken }) } }));
  return { call, work };
}

test('AA ingestion refuses a forged unsigned service_role token before claiming quota', async () => {
  const ingest = authSetup(KEY);
  expect((await ingest.call(`Bearer ${forged}`)).status).toBe(401);
  expect(ingest.work).toEqual([]);
});

test('AA ingestion accepts the exact service-role key', async () => {
  const ingest = authSetup(KEY);
  const response = await ingest.call(`Bearer ${KEY}`);
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ ok: true, skipped: true, reason: 'test' });
  expect(ingest.work).toEqual(['claim_aa_refresh']);
});

test('AA ingestion accepts the scheduler token and refuses a near miss', async () => {
  const ingest = authSetup(KEY);
  expect((await ingest.call('Bearer gateway-jwt', CRON_TOKEN)).status).toBe(200);
  expect(ingest.work).toEqual(['claim_aa_refresh']);
  for (const wrong of [`${CRON_TOKEN}x`, CRON_SHA, '']) expect((await authSetup(KEY).call('Bearer gateway-jwt', wrong)).status).toBe(401);
  expect((await authSetup(KEY).call(`Bearer ${CRON_TOKEN}`)).status).toBe(401);
});

test('AA ingestion refuses every caller when the service-role key is missing', async () => {
  for (const key of [undefined, '']) {
    const ingest = authSetup(key);
    for (const authorization of ['Bearer ', 'Bearer undefined', `Bearer ${forged}`]) expect((await ingest.call(authorization)).status).toBe(401);
    expect(ingest.work).toEqual([]);
  }
});

test('AA ingestion uses the shared exact-key check and no longer decodes token claims', () => {
  expect(source).not.toMatch(/atob|service_role'/);
  expect(source).toContain('await isAuthorizedCaller(_req.headers, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"), Deno.env.get("AI_STATS_CRON_TOKEN_SHA256"))');
  expect(readFileSync(new URL('../supabase/config.toml', import.meta.url), 'utf8')).toMatch(/\[functions\.ingest-artificialanalysis\]\s*\nverify_jwt = true/);
});
