import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { getCompareBenchmarkLabel, getEpochBenchmarkLabel } from './benchmark-catalog';
import { EPOCH_BENCHMARK_LABELS, benchmarkName, benchmarkSearchText } from './benchmark-names';
import { EPOCH_SNAPSHOT_FILE } from './change-log-history';

/** How the stored name is made from a slug: "ebr_bench" becomes "Ebr Bench". */
const fromSlug = (slug: string) => slug.replace(/_external$/, '').split('_').map((word) => word[0].toUpperCase() + word.slice(1)).join(' ');
const SLUGS = Object.keys(EPOCH_BENCHMARK_LABELS);

test('every benchmark in the data has a reviewed name', () => {
  const { benchmarks } = JSON.parse(readFileSync(EPOCH_SNAPSHOT_FILE, 'utf8')) as { benchmarks: { slug: string }[] };
  const missing = benchmarks.map(({ slug }) => slug).filter((slug) => !EPOCH_BENCHMARK_LABELS[slug]);
  // The refresh runs this on data it has just read. A new benchmark must not stop it, so there it only warns.
  if (process.env.GITHUB_WORKFLOW !== 'Refresh benchmark evidence') return expect(missing).toEqual([]);
  for (const slug of missing) console.log(`::warning::${slug} has no reviewed name. Add it to src/lib/benchmark-names.ts.`);
});

test('no name in the list is one rebuilt from its slug', () => {
  // These really are written as plain words.
  const plain = ['adversarial_nli_external', 'aider_polyglot_external', 'chess_puzzles', 'cybench_external', 'furniture_assembly', 'lech_mazur_writing_external', 'mystery_game_puzzles', 'precision_chess', 'surface_evolver_bench_external', 'the_agent_company_external'];
  expect(SLUGS.filter((slug) => EPOCH_BENCHMARK_LABELS[slug] === fromSlug(slug) && !plain.includes(slug))).toEqual([]);
  expect(new Set(Object.values(EPOCH_BENCHMARK_LABELS)).size).toBe(Object.keys(EPOCH_BENCHMARK_LABELS).length);
});

test('Home, Compare, Changes and the benchmark pages say the same name', () => {
  const rows = SLUGS.map((slug) => ({ id: slug, slug, name: fromSlug(slug), description: null, source: null, metadata: null }));
  for (const row of rows) {
    const name = EPOCH_BENCHMARK_LABELS[row.slug];
    // Through either label, or from a dated change: one name.
    expect([getEpochBenchmarkLabel(row), benchmarkName(row.slug, null, row.name)]).toEqual([name, name]);
    expect(getCompareBenchmarkLabel(row).replace(' (Epoch archive)', '')).toBe(name);
  }
});

test('a benchmark not reviewed yet goes by the name in its own file', () => {
  expect(benchmarkName('new_bench', 'NewBench', 'New Bench')).toBe('NewBench');
  expect(benchmarkName('new_bench', null, 'New Bench')).toBe('New Bench');
});

test('a search finds a benchmark by its name and by the name it had before', () => {
  const found = (slug: string, typed: string) =>
    typed.toLowerCase().split(/\s+/).every((term) => benchmarkSearchText(EPOCH_BENCHMARK_LABELS[slug], slug).includes(term));
  for (const slug of SLUGS) expect([slug, found(slug, EPOCH_BENCHMARK_LABELS[slug]), found(slug, fromSlug(slug))]).toEqual([slug, true, true]);
  expect(found('rli_external', 'rli')).toBe(true);
  expect(found('critpt_external', 'critpt')).toBe(true);
  expect(benchmarkSearchText('HLE', 'hle_external')).not.toContain('external');
});
