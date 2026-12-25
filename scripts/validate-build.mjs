import {readAppReleaseArtifacts} from './publish-app-release.mjs';
import { readdir, readFile } from 'node:fs/promises';
import { join, relative, resolve } from 'node:path';
import { checkFontLetters, checkPageWeights, checkReadyDrawings } from './page-weight.mjs';

export function validateComparisonBuild(data) {
  if (!data || !Array.isArray(data.validModels) || data.validModels.length < 2) {
    throw new Error('Release blocked: model comparisons are empty. Check Supabase build configuration and source availability.');
  }
  const models = new Map();
  for (const model of data.validModels) {
    if (!model || typeof model.id !== 'string' || !model.id || typeof model.name !== 'string' || !model.name.trim()) {
      throw new Error('Release blocked: a comparison model is missing its identity.');
    }
    if (models.has(model.id)) throw new Error('Release blocked: duplicate comparison model IDs.');
    models.set(model.id, model);
  }
  const defaults = data.defaultModelIds;
  if (!Array.isArray(defaults) || defaults.length < 2 || new Set(defaults).size !== defaults.length) {
    throw new Error('Release blocked: the initial model comparison is incomplete.');
  }
  for (const id of defaults) {
    const model = models.get(id);
    if (!model || !Number.isFinite(model.aa_intelligence_index) || model.isIllustrativeFallback) {
      throw new Error('Release blocked: a default comparison lacks measured intelligence evidence.');
    }
  }
  const benchmarks = data.availableBenchmarks;
  if (!benchmarks || typeof benchmarks !== 'object' || Array.isArray(benchmarks) ||
    Object.keys(benchmarks).length === 0 ||
    Object.entries(benchmarks).some(([slug, label]) => !slug.trim() || typeof label !== 'string' || !label.trim())) {
    throw new Error('Release blocked: no named benchmark comparisons were built.');
  }
  return { models: models.size, defaults: defaults.length, benchmarks: Object.keys(benchmarks).length };
}

/** Half of what each held on December 24, 2026. A smaller file means a source went missing, not that the data changed. */
const LEAST_BYTES = {
  'api/models.json': 650_000, 'api/model-catalog.json': 2_400_000, 'api/public-catalogs.json': 1_300_000, 'api/model-index.json': 1_150_000,
  'api/model-passports.json': 1_500_000, 'api/compare-manifest.json': 650_000, 'api/compare-initial.json': 350_000, 'api/model-browser.json': 80_000,
  'api/polibench-lab.json': 50_000, 'api/intelligence.json': 6_000,
  'index.html': 200_000, 'explore.html': 100_000, 'compare.html': 70_000, 'models.html': 200_000, 'benchmarks.html': 70_000, 'labs.html': 40_000, 'market.html': 240_000,
};
const LEAST_FILES = { 'api/models': 400, 'api/model-pages': 400, 'api/compare-benchmarks': 100, models: 400, benchmarks: 55, labs: 30 };

/**
 * Reads the finished site. A static build writes an endpoint's error body to disk as if it were the file.
 * @param {string} directory
 * @param {Record<string, number>} leastBytes
 * @param {Record<string, number>} leastFiles
 */
export async function validateDataFiles(directory, leastBytes = LEAST_BYTES, leastFiles = LEAST_FILES) {
  const files = (await readdir(directory, { recursive: true, withFileTypes: true })).filter(entry => entry.isFile())
    .map(entry => relative(directory, join(entry.parentPath, entry.name)).replaceAll('\\', '/'));
  let checked = 0;
  for (const file of files.filter(name => name.endsWith('.json'))) {
    let value;
    try { value = JSON.parse(await readFile(join(directory, file), 'utf8')); }
    catch { throw new Error(`Release blocked: ${file} is not valid JSON.`); }
    if (value && typeof value === 'object' && !Array.isArray(value) && 'error' in value) throw new Error(`Release blocked: ${file} holds an error instead of data.`);
    checked += 1;
  }
  for (const [file, least] of Object.entries(leastBytes)) {
    const length = files.includes(file) ? (await readFile(join(directory, file))).length : 0;
    if (length < least) throw new Error(`Release blocked: ${file} is ${length} bytes; at least ${least} are expected.`);
  }
  for (const [folder, least] of Object.entries(leastFiles)) {
    const count = files.filter(name => name.startsWith(folder + '/')).length;
    if (count < least) throw new Error(`Release blocked: ${folder} holds ${count} files; at least ${least} are expected.`);
  }
  return { dataFiles: checked, sizes: Object.keys(leastBytes).length, folders: Object.keys(leastFiles).length };
}

/** The most kB a first visit may load, by kind of page: the heaviest on 2026-12-24 plus about 5%. Over it, a pull request fails and a build of main warns (weightStops). */
const MOST_KB = { 'index.html': 353, 'explore.html': 466, 'play.html': 297, 'market.html': 167, 'models/': 159, 'benchmarks/': 191, 'labs/': 142, 'compare/': 123, '*': 161 };

if (import.meta.main) {
  console.log('Validated data files:', await validateDataFiles('dist'));
  for (const page of ['index.html', 'explore.html', 'compare.html']) {
    const { length } = await readFile(resolve('dist', page));
    if (length >= 1_000_000) throw new Error(`Release blocked: ${page} is ${length} bytes. Initial HTML must be under 1 MB.`);
    console.log(`Validated initial HTML: ${page} (${length} bytes)`);
  }
  console.log('Validated first visit sizes:', checkPageWeights('dist', MOST_KB, process.env, console.warn));
  console.log('Validated ready drawings on Home:', checkReadyDrawings(await readFile(resolve('dist', 'index.html'), 'utf8'), process.env, console.warn).join(', '));
  console.log('Validated pages without a full font file:', checkFontLetters('dist', ['index.html', 'explore.html', 'models.html', 'benchmarks.html', 'labs.html', 'market.html', 'compare.html'], process.env, console.warn));
  const data = JSON.parse(await readFile(resolve('dist/api/compare-initial.json'), 'utf8'));
  console.log('Validated populated comparison build:', validateComparisonBuild(data));
  const release=await readAppReleaseArtifacts('dist');
  const version = JSON.parse(await readFile(resolve('dist/api/data-version.json'), 'utf8'));
  if (version.datasetRevision !== release.manifest.datasetRevision) throw new Error('Release blocked: api/data-version.json names other data than api/compare-manifest.json.');
  console.log('Validated app-data release:',{revision:release.revision,models:release.manifest.delivery.catalog.rows.length,assets:Object.keys(release.assets).length});
}
