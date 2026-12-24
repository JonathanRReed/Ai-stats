/**
 * Saves every database read a site build makes, so the build itself makes none (src/lib/site-data.ts).
 * Usage: bun scripts/save-site-data.ts --output .tmp/site-data.bin
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { hashOf, packSiteData, publicKey, readReport, unpackSiteData, type SiteData } from '../src/lib/site-data';
import type { SavedRead } from '../src/lib/steady-reads';

type Shared = typeof globalThis & { aiStatsReads?: Map<string, Promise<SavedRead>> };

/** Every loader the pages use. The build log names any read this list misses. */
async function readEverything() {
  const [supabase, usage, epoch, freshness, cohort] = await Promise.all([
    import('../src/lib/supabase'), import('../src/lib/openrouter-usage-server'), import('../src/lib/epoch-evidence'),
    import('../src/lib/data-freshness'), import('../src/lib/cohort-freshness'),
  ]);
  await Promise.all([
    supabase.getModels(true), supabase.getCanonicalModels(), supabase.getModelAliases(), supabase.getIntelligenceSources(),
    supabase.getCompareCatalogSources(), usage.getOpenRouterUsageSnapshot(), epoch.getEpochEvidence(),
    freshness.getDataFreshness(), cohort.getCohortFreshness(),
  ]);
}

export async function collectSiteData(read = readEverything, now = new Date()): Promise<SiteData> {
  await read();
  // The loaders turn a failed read into an empty result, so ask what failed instead of trusting them.
  const { failed } = readReport();
  if (failed.size) throw new Error(`${failed.size} reads failed, so nothing was saved: ${[...failed][0].split('\n')[0].slice(0, 200)}`);
  const held = (globalThis as Shared).aiStatsReads ?? new Map<string, Promise<SavedRead>>();
  const reads = await Promise.all([...held].map(async ([key, pending]) => [key, await pending] as const));
  return { schemaVersion: 1, savedAt: now.toISOString(), reads: Object.fromEntries(reads.sort(([a], [b]) => a < b ? -1 : 1)) };
}

if (import.meta.main) {
  const output = process.argv[process.argv.indexOf('--output') + 1];
  if (!process.argv.includes('--output') || !output) throw new Error('Usage: save-site-data --output file.bin');
  // Only what the public key can read may be saved.
  const key = publicKey(process.env.PUBLIC_SUPABASE_ANON_KEY);
  const bytes = await packSiteData(await collectSiteData(), key), sha256 = await hashOf(bytes), saved = await unpackSiteData(bytes, key, sha256);
  await mkdir(dirname(output), { recursive: true });
  await writeFile(output, bytes);
  console.log(JSON.stringify({ sha256, savedAt: saved.savedAt, reads: Object.keys(saved.reads).length, bytes: bytes.length }));
}
