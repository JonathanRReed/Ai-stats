/**
 * Attaches the saved site data to the "site-data" release and points src/data/site-data.json at it.
 * The pointer changes only after the file has been downloaded again and matches, so a commit never names a bad file.
 * Usage: bun scripts/publish-site-data.mjs --input .tmp/site-data.bin
 */
import { execFile } from 'node:child_process';
import { copyFile, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { hashOf, readPointer, unpackSiteData } from '../src/lib/site-data.ts';

const RELEASE = 'site-data', POINTER = 'src/data/site-data.json';
/** Two weeks of refreshes. An older branch must merge main to build. */
export const KEEP = 60;
export const oldAssets = (assets, keep = KEEP) => assets.filter(asset => /^site-data-[a-f0-9]{16}\.bin$/.test(asset.name))
  .sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(keep).map(asset => asset.name);

const run = promisify(execFile);
const gh = async (...args) => (await run('gh', args, { maxBuffer: 20_000_000 })).stdout;

export async function publishSiteData({ input, key = process.env.PUBLIC_SUPABASE_ANON_KEY, github = gh, fetchImpl = fetch, pointerPath = POINTER, warn = console.warn }) {
  const bytes = await readFile(input), sha256 = await hashOf(bytes), { savedAt } = await unpackSiteData(bytes, key, sha256);
  const name = `site-data-${sha256.slice(0, 16)}.bin`;
  const listed = async () => JSON.parse(await github('release', 'view', RELEASE, '--json', 'assets,url'));
  let release = await listed().catch(() => null);
  if (!release) {
    await github('release', 'create', RELEASE, '--prerelease', '--latest=false', '--title', 'Site data',
      '--notes', 'Encrypted copies of the data each build of aistats.jonathanrreed.com reads. The refresh job replaces them. See docs/operations/benchmark-refresh.md.');
    release = await listed();
  }
  if (!release.assets.some(asset => asset.name === name)) {
    const file = join(await mkdtemp(join(tmpdir(), 'site-data-')), name);
    await copyFile(input, file);
    await github('release', 'upload', RELEASE, file);
  }
  const url = `https://github.com/JonathanRReed/Ai-stats/releases/download/${RELEASE}/${name}`;
  const response = await fetchImpl(url);
  if (!response.ok) throw new Error(`The uploaded site data answered ${response.status}`);
  await unpackSiteData(new Uint8Array(await response.arrayBuffer()), key, sha256);
  const pointer = readPointer({ schemaVersion: 1, url, sha256, savedAt });
  await writeFile(pointerPath, JSON.stringify(pointer) + '\n');
  for (const old of oldAssets(release.assets)) await github('release', 'delete-asset', RELEASE, old, '--yes').catch(() => warn(`Could not remove ${old}`));
  return pointer;
}

if (import.meta.main) {
  const input = process.argv[process.argv.indexOf('--input') + 1];
  if (!process.argv.includes('--input') || !input) throw new Error('Usage: publish-site-data --input file.bin');
  console.log(JSON.stringify(await publishSiteData({ input })));
}
