import { expect, test } from 'bun:test';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { oldAssets, publishSiteData } from '../../scripts/publish-site-data.mjs';
import { checkSiteData, hashOf, mustUseCopy, packSiteData, readPointer, siteDataSource, unpackSiteData, type SiteData } from './site-data';
import { createSharedReads, type SavedRead } from './steady-reads';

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
  const bytes = await packSiteData(copy()), sha256 = await hashOf(bytes);
  expect(Object.keys((await unpackSiteData(bytes, sha256)).reads)).toHaveLength(11);
  await expect(unpackSiteData(bytes, 'f'.repeat(64))).rejects.toThrow('does not match its hash');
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
  await expect(publishSiteData({ input, github, pointerPath, fetchImpl: (async () => new Response('cut short')) as unknown as typeof fetch })).rejects.toThrow('hash');
  expect(await readFile(pointerPath, 'utf8')).toBe('unchanged');
  const asset = (day: number) => ({ name: `site-data-${String(day).padStart(16, '0')}.json.gz`, createdAt: `2026-12-0${day}` });
  expect(oldAssets([asset(1), asset(3), asset(2), { name: 'notes.txt', createdAt: '2020' }], 2)).toEqual([asset(1).name]);
});
