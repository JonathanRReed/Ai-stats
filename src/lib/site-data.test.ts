import { expect, test } from 'bun:test';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { oldAssets, publishSiteData } from '../../scripts/publish-site-data.mjs';
import { checkSiteData, hashOf, mustUseCopy, openSiteData, packSiteData, publicKey, readPointer, siteDataSource, unpackSiteData, type SiteData } from './site-data';
import { createSharedReads, type SavedRead } from './steady-reads';

const publicJwt = (name: string, role = 'anon') => `${name}.${Buffer.from(JSON.stringify({ role })).toString('base64url')}.x`, key = publicJwt('a');
const base = 'https://db.example/rest/v1/';
const read = (rows: unknown): SavedRead => ({ at: 0, status: 200, headers: [['content-type', 'application/json']], body: JSON.stringify(rows) });
const rows = (count: number) => Array.from({ length: count }, (_, id) => ({ id }));
const copy = (change: (reads: Record<string, SavedRead>) => void = () => {}): SiteData => {
  const reads: Record<string, SavedRead> = {};
  for (const [table, count] of Object.entries({ aa_models: 100, canonical_models: 1000, model_aliases: 1000, intelligence_sources: 12, source_freshness_v1: 12 })) reads[`${base}${table}?select=id%2Cname\n\n\n`] = read(rows(count));
  for (const key of ['epoch-ai', 'openrouter', 'huggingface', 'litellm', 'openrouter-usage', 'artificial-analysis']) reads[`${base}source_snapshot_cache?select=source_key%2Cpayload&source_key=eq.${key}\n\n\n`] = read([{ source_key: key, payload: { rows: 1 } }]);
  change(reads);
  return { schemaVersion: 1, savedAt: '2026-12-24T07:40:00.000Z', reads };
};

test('a page reads the saved copy, and only a read the copy lacks reaches the database', async () => {
  const asked: string[] = [], seen: string[] = [], saved = copy();
  const fetchImpl = async (input: string | URL | Request) => { asked.push(String(input)); return String(input).endsWith('broken') ? new Response('', { status: 500 }) : Response.json([]); };
  const get = createSharedReads({ fetchImpl, copy: async () => saved.reads, onRead: (from, key) => seen.push(`${from} ${key.split('\n')[0].slice(base.length)}`) });
  // Saved months before "now": a copy has no age limit.
  expect(await (await get(base + 'aa_models?select=id%2Cname')).json()).toHaveLength(100);
  await get(base + 'aa_models?select=id%2Cname');
  await get(base + 'new_table?select=id');
  await get(base + 'broken');
  expect(asked).toEqual([base + 'new_table?select=id', base + 'broken']);
  expect(seen).toEqual(['copy aa_models?select=id%2Cname', 'database new_table?select=id', 'failed broken']);
});

test('a copy that lost a table, a catalog or its rows is refused, and so is a changed file', async () => {
  expect(checkSiteData(copy()).savedAt).toBe('2026-12-24T07:40:00.000Z');
  const without = (part: string) => () => checkSiteData(copy(reads => { for (const key of Object.keys(reads)) if (key.includes(part)) delete reads[key]; }));
  expect(without('/aa_models')).toThrow('0 rows of aa_models');
  expect(without('eq.openrouter-usage')).toThrow('does not hold openrouter-usage');
  expect(() => checkSiteData(copy(reads => { reads[`${base}aa_models?select=id%2Cname\n\n\n`] = read([]); }))).toThrow('0 rows of aa_models');
  expect(() => checkSiteData(copy(reads => { Object.values(reads)[0].status = 500; }))).toThrow('failed read');
  expect(() => checkSiteData({})).toThrow('wrong shape');
});

test('a new file opens in any build, an old one with its own key, and any other lock fails with the reason', async () => {
  const bytes = await packSiteData(copy()), sha256 = await hashOf(bytes);
  // Cloudflare's production and preview builds hold different public keys.
  for (const held of [key, publicJwt('b'), 'sb_publishable_b', undefined]) expect(Object.keys((await unpackSiteData(bytes, { key: held, sha256 })).reads)).toHaveLength(11);
  expect(Buffer.from(bytes).includes('aa_models')).toBe(false);
  // A new IV each time, so two saves of the same data differ.
  expect(await hashOf(await packSiteData(copy()))).not.toBe(sha256);
  const old = await packSiteData(copy(), key), oldHash = await hashOf(old);
  expect(Object.keys((await unpackSiteData(old, { key, sha256: oldHash })).reads)).toHaveLength(11);
  for (const held of [publicJwt('b'), undefined]) await expect(unpackSiteData(old, { key: held, sha256: oldHash })).rejects.toThrow('locked with a key this build does not have');
  const damaged = Uint8Array.from(bytes); damaged[200] ^= 1;
  await expect(unpackSiteData(damaged, { key, sha256 })).rejects.toThrow('damaged');
  await expect(unpackSiteData(damaged, { key })).rejects.toThrow('or it is damaged');
});

test('the save step accepts only a public key', () => {
  for (const held of [key, 'sb_publishable_b']) expect(publicKey(held)).toBe(held);
  for (const held of [publicJwt('a', 'service_role'), 'sb_secret_b']) expect(() => publicKey(held)).toThrow('does not hold a public key');
  expect(() => publicKey(undefined)).toThrow('is not set');
});

test('a missing, damaged or locked copy stops a preview, and sends production to the database with a warning', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'site-data-open-')), good = join(folder, 'good'), damaged = join(folder, 'damaged');
  const bytes = await packSiteData(copy(), key), broken = Uint8Array.from(bytes); broken[200] ^= 1;
  await writeFile(good, bytes); await writeFile(damaged, broken);
  const shared = globalThis as { aiStatsSiteData?: unknown }, warn = console.warn, said: string[] = [];
  const attempt = async (file: string, branch: string, withKey = key) => {
    delete shared.aiStatsSiteData;
    return openSiteData({ CF_PAGES: '1', CF_PAGES_BRANCH: branch, AI_STATS_SITE_DATA: file, PUBLIC_SUPABASE_ANON_KEY: withKey }, true);
  };
  console.warn = (line: string) => { said.push(line); };
  try {
    expect((await attempt(good, 'games/x'))?.savedAt).toBe('2026-12-24T07:40:00.000Z');
    for (const [file, withKey, reason] of [[join(folder, 'none'), key, 'ENOENT'], [damaged, key, 'damaged'], [good, publicJwt('b'), 'locked with a key']] as const) {
      await expect(attempt(file, 'games/x', withKey)).rejects.toThrow(reason);
      expect(await attempt(file, 'main', withKey)).toBeNull();
      expect(said.at(-1)).toContain(reason);
    }
  } finally { console.warn = warn; delete shared.aiStatsSiteData; }
});

test('Astro builds from the copy; tests and scripts do not unless told; a preview may not fall back', () => {
  expect(siteDataSource({}, true)).toBe('pointer');
  expect(siteDataSource({}, false)).toBe('live');
  expect(siteDataSource({ AI_STATS_SITE_DATA: '.tmp/a.gz' }, false)).toBe('.tmp/a.gz');
  expect(siteDataSource({ AI_STATS_LIVE_READS: '1', AI_STATS_SITE_DATA: 'pointer' }, true)).toBe('live');
  expect(siteDataSource({ NODE_ENV: 'test' }, true)).toBe('live');
  expect(mustUseCopy({ CF_PAGES: '1', CF_PAGES_BRANCH: 'games/x' })).toBe(true);
  expect(mustUseCopy({ CF_PAGES: '1', CF_PAGES_BRANCH: 'main' })).toBe(false);
  expect(mustUseCopy({})).toBe(false);
});

test('the pointer names only a file from this repository\'s release', async () => {
  expect(readPointer(JSON.parse(await readFile('src/data/site-data.json', 'utf8'))).schemaVersion).toBe(1);
  expect(() => readPointer({ schemaVersion: 1, url: 'https://elsewhere.example/a.gz', sha256: 'a'.repeat(64), savedAt: null })).toThrow('unexpected file');
});

test('publishing uploads the file, checks the upload, then moves the pointer', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'site-data-test-')), input = join(folder, 'data.gz'), pointerPath = join(folder, 'pointer.json');
  const bytes = await packSiteData(copy()), calls: string[] = [];
  await writeFile(input, bytes);
  const github = async (...args: string[]) => { calls.push(args.slice(0, 2).join(' ')); return '{"assets":[]}'; };
  const pointer = await publishSiteData({ input, github, pointerPath, fetchImpl: (async () => new Response(bytes as BodyInit)) as unknown as typeof fetch });
  expect(calls).toEqual(['release view', 'release upload']);
  expect(JSON.parse(await readFile(pointerPath, 'utf8'))).toEqual(pointer);
  await writeFile(pointerPath, 'unchanged');
  await expect(publishSiteData({ input, github, pointerPath, fetchImpl: (async () => new Response('cut short')) as unknown as typeof fetch })).rejects.toThrow('damaged');
  expect(await readFile(pointerPath, 'utf8')).toBe('unchanged');
  const asset = (day: number) => ({ name: `site-data-${String(day).padStart(16, '0')}.bin`, createdAt: `2026-12-0${day}` });
  expect(oldAssets([asset(1), asset(3), asset(2), { name: 'notes.txt', createdAt: '2020' }], 2)).toEqual([asset(1).name]);
});
