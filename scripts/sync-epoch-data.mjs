#!/usr/bin/env node
import { selectEpochArtifact, assertEpochArchiveCoverage } from './source-snapshots.mjs';

import { createHash } from 'node:crypto';
import { getEpochScoreMetric as getPrimaryScoreColumn, normalizeEpochRecord, buildPublicEpochRun, normalizeEpochCountry, normalizeEpochModelMetadata } from './epoch-records.mjs';

import { createClient } from '@supabase/supabase-js';
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const DATA_URL = 'https://epoch.ai/data/benchmark_data.zip';
const PAGE_SIZE = 500;

const loadEnv = async () => {
  const envPath = path.join(process.cwd(), '.env');
  try {
    const body = await readFile(envPath, 'utf8');
    for (const line of body.split(/\r?\n/)) {
      const match = line.match(/^([^#=]+)=(.*)$/);
      if (!match) continue;
      const key = match[1].trim();
      const value = match[2].trim().replace(/^['"]|['"]$/g, '');
      if (key && process.env[key] === undefined) process.env[key] = value;
    }
  } catch {
    return;
  }
};

const parseCsv = (text) => {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    const next = text[index + 1];

    if (char === '"') {
      if (inQuotes && next === '"') {
        field += '"';
        index += 1;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }

    if (char === ',' && !inQuotes) {
      row.push(field);
      field = '';
      continue;
    }

    if ((char === '\n' || char === '\r') && !inQuotes) {
      if (char === '\r' && next === '\n') index += 1;
      row.push(field);
      if (row.some((value) => value.length > 0)) rows.push(row);
      row = [];
      field = '';
      continue;
    }

    field += char;
  }

  if (field.length || row.length) {
    row.push(field);
    if (row.some((value) => value.length > 0)) rows.push(row);
  }

  const [header = [], ...body] = rows;
  return body.map((values) =>
    Object.fromEntries(header.map((key, index) => [key, values[index] ?? ''])),
  );
};

const toNumberOrNull = (value) => {
  if (value === null || value === undefined) return null;
  const cleaned = String(value).trim().replace(/,/g, '').replace(/%$/, '');
  if (!cleaned || cleaned === 'N/A') return null;
  const number = Number(cleaned);
  return Number.isFinite(number) ? number : null;
};

const toTextOrNull = (value) => {
  if (value === null || value === undefined) return null;
  const text = String(value).trim();
  return text.length ? text : null;
};

const slugToName = (slug) =>
  slug
    .replace(/_external$/u, '')
    .replace(/_/gu, ' ')
    .replace(/\b\w/gu, (letter) => letter.toUpperCase())
    .replace(/\bGpqa\b/u, 'GPQA')
    .replace(/\bMmlu\b/u, 'MMLU')
    .replace(/\bGsm8k\b/u, 'GSM8K')
    .replace(/\bHle\b/u, 'HLE')
    .replace(/\bSwe\b/u, 'SWE')
    .replace(/\bAgi\b/u, 'AGI')
    .replace(/\bAi2\b/u, 'AI2')
    .replace(/\bQa\b/u, 'QA');

const getSourceLink = (row) =>
  toTextOrNull(row['Source link']) ??
  toTextOrNull(row['Source Link']) ??
  toTextOrNull(row['Source link (site from table)']);

const getRunId = (slug, row) => {
  const sourceId = toTextOrNull(row.id);
  if (sourceId) return sourceId;
  const observation = normalizeEpochRecord(row, slug);
  if (!observation) throw new Error('Epoch row has no model identity');
  return `${slug}:${createHash('sha256').update(observation.id).digest('hex')}`;
};

const readCsv = async (filePath) => parseCsv(await readFile(filePath, 'utf8'));

const findCsvFiles = async (dir, baseDir = dir) => {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await findCsvFiles(fullPath, baseDir)));
    } else if (entry.isFile() && entry.name.endsWith('.csv')) {
      files.push({
        fullPath,
        filePath: path.relative(baseDir, fullPath),
      });
    }
  }
  return files.sort((a, b) => a.filePath.localeCompare(b.filePath));
};

const downloadEpochZip = async (targetPath) => {
  const response = await fetch(DATA_URL, {
    headers: { Accept: 'application/zip,application/octet-stream,*/*' },
  });
  if (!response.ok) {
    throw new Error(`Epoch data download failed with HTTP ${response.status}`);
  }
  await writeFile(targetPath, Buffer.from(await response.arrayBuffer()));
};

const upsertChunks = async (supabase, table, rows, options) => {
  let count = 0;
  for (let index = 0; index < rows.length; index += PAGE_SIZE) {
    const chunk = rows.slice(index, index + PAGE_SIZE);
    const { error } = await supabase.from(table).upsert(chunk, options);
    if (error) throw new Error(`${table} upsert failed: ${error.message}`);
    count += chunk.length;
  }
  return count;
};

const selectAll = async (supabase, table, columns) => {
  const rows = [];
  for (let from = 0; ; from += 1000) {
    const to = from + 999;
    const { data, error } = await supabase
      .from(table)
      .select(columns)
      .range(from, to);
    if (error) throw new Error(`${table} select failed: ${error.message}`);
    rows.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }
  return rows;
};

const dedupeRowsByKey = (rows, getKey) => {
  const byKey = new Map();
  for (const row of rows) {
    const key = getKey(row);
    if (!key) continue;
    const existing = byKey.get(key);
    byKey.set(key, {
      ...(existing ?? {}),
      ...row,
      source_name: row.source_name ?? existing?.source_name ?? null,
      source_link: row.source_link ?? existing?.source_link ?? null,
    });
  }
  return [...byKey.values()];
};

const main = async () => {
  await loadEnv();
  const dryRun = process.argv.includes('--dry-run');
  const writeLegacyTables = process.argv.includes('--write-legacy-tables');
  if (dryRun && writeLegacyTables) throw new Error('Choose either --dry-run or --write-legacy-tables.');
  const snapshotIndex = process.argv.indexOf('--write-public-snapshot');
  const snapshotPath = snapshotIndex >= 0 ? process.argv[snapshotIndex + 1] : null;
  const cacheIndex = process.argv.indexOf('--write-cache-snapshot');
  const cachePath = cacheIndex >= 0 ? process.argv[cacheIndex + 1] : null;
  const supabaseUrl = process.env.PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!writeLegacyTables && !dryRun && !snapshotPath && !cachePath) {
    throw new Error('Choose a snapshot output, --dry-run, or --write-legacy-tables.');
  }
  if (writeLegacyTables && (!supabaseUrl || !serviceKey)) {
    throw new Error('Set PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY before running the Epoch sync.');
  }

  const supabase = writeLegacyTables
    ? createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } })
    : null;

  const workDir = await mkdtemp(path.join(tmpdir(), 'aistats-epoch-'));
  const zipPath = path.join(workDir, 'benchmark_data.zip');

  try {
    await downloadEpochZip(zipPath);
    await execFileAsync('unzip', ['-q', zipPath, '-d', workDir]);

    // Epoch's current archive omits the retired ECI file. Benchmark runs still
    // carry model identity; absent ECI scores must remain null.
    const eciRows = await readCsv(path.join(workDir, 'epoch_capabilities_index.csv')).catch(error => {
      if (error.code === 'ENOENT') return [];
      throw error;
    });
    const modelByVersion = new Map();

    for (const row of eciRows) {
      const modelVersion = toTextOrNull(row['Model version']);
      if (!modelVersion) continue;
      modelByVersion.set(modelVersion, {
        model_version: modelVersion,
        model_name: toTextOrNull(row['Model name']),
        display_name: toTextOrNull(row['Display name']),
        organization: toTextOrNull(row.Organization),
        country: normalizeEpochCountry(row.Country),
        model_accessibility: toTextOrNull(row['Model accessibility']),
        release_date: toTextOrNull(row['Release date']),
        eci_score: toNumberOrNull(row['ECI Score']),
        training_compute_flop: toNumberOrNull(row['Training compute (FLOP)']),
        training_compute_confidence: toTextOrNull(row.Confidence),
        description: toTextOrNull(row.Description),
        updated_at: new Date().toISOString(),
      });
    }

    const modelMetadata = await readCsv(path.join(workDir,'model_metadata.csv')).catch(error=>{
      if(error.code==='ENOENT')return [];throw error;
    });
    for(const row of modelMetadata){
      const model=normalizeEpochModelMetadata(row);if(!model)continue;
      const existing=modelByVersion.get(model.model_version)??{};
      modelByVersion.set(model.model_version,{...model,...existing,
        ...Object.fromEntries(Object.entries(model).filter(([,value])=>value!==null)),updated_at:new Date().toISOString()});
    }
    const benchmarkRows = [];
    const runRows = [];
    const dataFileRows = [];
    const csvFiles = await findCsvFiles(workDir);
    const metadataFile = csvFiles.find(file => file.filePath === 'benchmark_metadata.csv');
    const metadataRows = metadataFile ? await readCsv(metadataFile.fullPath) : [];
    const metadataBySlug = new Map(metadataRows.filter(row => row.source_file && row.score_column)
      .map(row => [path.basename(row.source_file).replace(/\.csv$/u, ''), Object.fromEntries(
        ['source_file','benchmark','score_column','scale','score_ceiling','random_baseline','release_date','superseded_by']
          .map(key => [key, toTextOrNull(row[key])]))]));

    for (const { fullPath, filePath } of csvFiles) {
      const rows = await readCsv(fullPath);
      dataFileRows.push({
        file_path: filePath,
        row_count: rows.length,
        rows,
        source_url: DATA_URL,
        fetched_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      });

      const filename = path.basename(filePath);
      if (
        filePath.includes(path.sep) ||
        !filename.endsWith('.csv') ||
        ['epoch_capabilities_index.csv', 'benchmark_metadata.csv', 'model_metadata.csv'].includes(filename)
      ) {
        continue;
      }

      const slug = filename.replace(/\.csv$/u, '');
      benchmarkRows.push({
        slug,
        name: slugToName(slug),
        description: null,
        source: 'epoch.ai',
        updated_at: new Date().toISOString(),
      });

      for (const row of rows) {
        const modelVersion = toTextOrNull(row['Model version']);
        if (!modelVersion) continue;

        const scoreMetric = getPrimaryScoreColumn(row, metadataBySlug.get(slug));
        const score = scoreMetric ? toNumberOrNull(row[scoreMetric]) : null;
        const releaseDate = toTextOrNull(row['Release date']);
        const organization = toTextOrNull(row.Organization);
        const country = normalizeEpochCountry(row.Country);

        const existing = modelByVersion.get(modelVersion) ?? {};
        modelByVersion.set(modelVersion, {
          model_version: modelVersion,
          model_name: existing.model_name ?? toTextOrNull(row.Name) ?? modelVersion,
          display_name: existing.display_name ?? toTextOrNull(row.Name) ?? modelVersion,
          organization: existing.organization ?? organization,
          country: existing.country ?? country,
          model_accessibility: existing.model_accessibility ?? null,
          release_date: existing.release_date ?? releaseDate,
          eci_score: existing.eci_score ?? null,
          training_compute_flop:
            existing.training_compute_flop ?? toNumberOrNull(row['Training compute (FLOP)']),
          training_compute_confidence:
            existing.training_compute_confidence ?? toTextOrNull(row.Confidence),
          description: existing.description ?? null,
          updated_at: new Date().toISOString(),
        });

        runRows.push({
          epoch_run_id: getRunId(slug, row),
          model_version: modelVersion,
          score,
          score_metric: scoreMetric,
          stderr: toNumberOrNull(row.stderr) ?? toNumberOrNull(row['Accuracy SE']),
          release_date: releaseDate,
          organization,
          country,
          training_compute_flop: toNumberOrNull(row['Training compute (FLOP)']),
          training_compute_notes: toTextOrNull(row['Training compute notes']),
          log_viewer_url: toTextOrNull(row['Log viewer']),
          logs_url: toTextOrNull(row.Logs),
          started_at: toTextOrNull(row['Started at']),
          source_name: toTextOrNull(row.Source),
          source_link: getSourceLink(row),
          raw: row,
          updated_at: new Date().toISOString(),
          benchmark_slug: slug,
        });
      }
    }

    const dedupedRunRows = dedupeRowsByKey(runRows, (row) => row.epoch_run_id);
    if (!benchmarkRows.length || !modelByVersion.size || !dedupedRunRows.some(row => row.score !== null)) {
      throw new Error('Epoch archive has no usable benchmark evidence; refusing an empty replacement.');
    }

    if (snapshotPath || cachePath) {
      const snapshot = {
        source: DATA_URL,
        archive_manifest: { source: DATA_URL, sha256: createHash('sha256').update(await readFile(zipPath)).digest('hex'),
          parsed: true, files: dataFileRows.map(file => ({ path: file.file_path, row_count: file.row_count })) },
        fetched_at: new Date().toISOString(),
        benchmarks: benchmarkRows.map(row => ({...row, metadata: metadataBySlug.get(row.slug) ?? null})),
        models: [...modelByVersion.values()],
        runs: dedupedRunRows.map(({ benchmark_slug: benchmarkSlug, ...run }) =>
          buildPublicEpochRun(run, benchmarkSlug, {metadata: metadataBySlug.get(benchmarkSlug)})),
      };
      if (cachePath) {
        await mkdir(path.dirname(cachePath), { recursive: true });
        await writeFile(cachePath, `${JSON.stringify(snapshot)}\n`);
      }
      if (snapshotPath) {
        let previous = null;
        try { previous = JSON.parse(await readFile(snapshotPath, 'utf8')); }
        catch (error) { if (error.code !== 'ENOENT' && !(error instanceof SyntaxError)) throw error; }
        assertEpochArchiveCoverage(previous, snapshot);
        const selected = selectEpochArtifact(previous, snapshot);
        if (selected.changed) {
          await mkdir(path.dirname(snapshotPath), { recursive: true });
          await writeFile(snapshotPath, `${JSON.stringify(selected.artifact)}\n`);
        }
      }
    }

    if (!supabase) {
      console.log(
        JSON.stringify(
          {
            source: DATA_URL,
            benchmarks: benchmarkRows.length,
            models: modelByVersion.size,
            runs: dedupedRunRows.length,
            files: dataFileRows.length,
            snapshot: snapshotPath,
          },
          null,
          2,
        ),
      );
      return;
    }

    await upsertChunks(supabase, 'epoch_benchmarks', benchmarkRows, {
      onConflict: 'slug',
    });
    const benchmarks = await selectAll(supabase, 'epoch_benchmarks', 'id,slug');
    const benchmarkIdBySlug = new Map(benchmarks.map((row) => [row.slug, row.id]));

    const modelRows = [...modelByVersion.values()];
    await upsertChunks(supabase, 'epoch_models', modelRows, {
      onConflict: 'model_version',
    });
    const models = await selectAll(supabase, 'epoch_models', 'id,model_version');
    const modelIdByVersion = new Map(models.map((row) => [row.model_version, row.id]));

    const runsForUpsert = dedupedRunRows
      .map(({ benchmark_slug: benchmarkSlug, ...run }) => ({
        ...run,
        benchmark_id: benchmarkIdBySlug.get(benchmarkSlug),
        epoch_model_id: modelIdByVersion.get(run.model_version) ?? null,
      }))
      .filter((run) => run.benchmark_id);

    await upsertChunks(supabase, 'epoch_benchmark_runs', runsForUpsert, {
      onConflict: 'epoch_run_id',
    });
    await upsertChunks(supabase, 'epoch_data_files', dataFileRows, {
      onConflict: 'file_path',
    });

    console.log(
      JSON.stringify(
        {
          source: DATA_URL,
          benchmarks: benchmarkRows.length,
          models: modelRows.length,
          runs: runsForUpsert.length,
          files: dataFileRows.length,
        },
        null,
        2,
      ),
    );
  } finally {
    await rm(workDir, { recursive: true, force: true });
  }
};

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
