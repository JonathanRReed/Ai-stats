import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { isAuthorizedCaller } from '../supabase/functions/_shared/service-caller';

const KEY = 'service-role-key-from-env';
const CRON_TOKEN = 'scheduler-token-from-vault';
const CRON_SHA = new Bun.CryptoHasher('sha256').update(CRON_TOKEN).digest('hex');
const b64url = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
const forged = `${b64url({ alg: 'none', typ: 'JWT' })}.${b64url({ role: 'service_role', iss: 'supabase' })}.`;

// Runs the real handler with Postgres and Storage replaced by fakes.
const source = readFileSync(new URL('../supabase/functions/archive-aa-fetches/index.ts', import.meta.url), 'utf8')
  .replace(/^import .*;$/gm, '');
const code = new Bun.Transpiler({ loader: 'ts' }).transformSync(source);

function setup(envKey: string | undefined) {
  const work: string[] = [];
  let handler: (request: Request) => Promise<Response> = async () => new Response();
  const sql = (strings: TemplateStringsArray) => {
    work.push(strings.join('?'));
    return Promise.resolve([{ remaining: 0 }]);
  };
  sql.begin = async (fn: (tx: unknown) => Promise<unknown>) => { work.push('begin'); return fn(() => Promise.resolve([])); };
  const storage = { getBucket: async () => { work.push('getBucket'); return { data: {} }; }, from: () => { throw new Error('no rows to archive'); } };
  runInNewContext(code, {
    isAuthorizedCaller, atob, TextEncoder, Response, Blob, crypto, Math, Number,
    postgres: () => sql,
    createClient: () => ({ storage }),
    Deno: { env: { get: (name: string) => (name === 'SUPABASE_SERVICE_ROLE_KEY' ? envKey : name === 'AI_STATS_CRON_TOKEN_SHA256' ? CRON_SHA : 'https://example.test') }, serve: (fn: typeof handler) => { handler = fn; } },
  });
  const call = (authorization: string, cronToken?: string) =>
    handler(new Request('https://example.test', { method: 'POST', headers: { Authorization: authorization, ...(cronToken === undefined ? {} : { 'x-cron-token': cronToken }) }, body: '{"limit":6}' }));
  return { call, work };
}

test('archive refuses a forged unsigned service_role token before touching the database or storage', async () => {
  const archive = setup(KEY);
  expect((await archive.call(`Bearer ${forged}`)).status).toBe(401);
  expect(archive.work).toEqual([]);
});

test('archive accepts the exact service-role key', async () => {
  const archive = setup(KEY);
  const response = await archive.call(`Bearer ${KEY}`);
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ ok: true, archived: 0, bytes: 0, remaining: 0 });
  expect(archive.work.slice(0, 2)).toEqual(['getBucket', 'begin']);
  for (const wrong of [KEY, `Bearer ${KEY}x`, `bearer ${KEY}`]) expect((await setup(KEY).call(wrong)).status).toBe(401);
});

test('archive accepts the scheduler token and refuses a near miss', async () => {
  expect((await setup(KEY).call('Bearer gateway-jwt', CRON_TOKEN)).status).toBe(200);
  for (const wrong of [`${CRON_TOKEN}x`, CRON_SHA, '']) expect((await setup(KEY).call('Bearer gateway-jwt', wrong)).status).toBe(401);
  expect((await setup(KEY).call(`Bearer ${CRON_TOKEN}`)).status).toBe(401);
});

test('archive refuses every caller when the service-role key is missing', async () => {
  for (const key of [undefined, '']) {
    const archive = setup(key);
    for (const authorization of ['Bearer ', 'Bearer undefined', `Bearer ${forged}`]) expect((await archive.call(authorization)).status).toBe(401);
    expect(archive.work).toEqual([]);
  }
});

test('archive uses the shared exact-key check, no longer decodes token claims and keeps verify_jwt pinned', () => {
  expect(source).not.toMatch(/atob|service_role"/);
  expect(source).toContain('await isAuthorizedCaller(req.headers, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"), Deno.env.get("AI_STATS_CRON_TOKEN_SHA256"))');
  expect(readFileSync(new URL('../supabase/config.toml', import.meta.url), 'utf8')).toMatch(/\[functions\.archive-aa-fetches\]\s*\nverify_jwt = true/);
});
