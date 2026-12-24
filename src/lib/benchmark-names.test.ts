import { expect, test } from 'bun:test';
import { getCompareBenchmarkLabel, getEpochBenchmarkLabel } from './benchmark-catalog';
import { EPOCH_BENCHMARK_LABELS, benchmarkName, benchmarkSearchText } from './benchmark-names';

/** How the stored name is made from a slug: "ebr_bench" becomes "Ebr Bench". */
const fromSlug = (slug: string) => slug.replace(/_external$/, '').split('_').map((word) => word[0].toUpperCase() + word.slice(1)).join(' ');
/** Every benchmark Epoch's data held on 24 December 2026. Add a new one here and to the list of names together. */
const SLUGS = `adversarial_nli_external aider_polyglot_external ale_bench_external algotune_external apex_agents_external arc_agi_2_external arc_agi_external
  arc_ai2_external balrog_external bbh_external blueprint_bench_2_external bool_q_external btf3_external cad_eval_external chess_puzzles
  cl_bench_external cl_bench_life_external common_sense_qa_2_external critpt_external critpt_v2_external cursorbench_external cybench_external
  deepresearchbench_external deepswe_external dtbench_external ebr_bench enigma_eval_external exploitbench_external fictionlivebench_external
  forecastbench_external frontiercode_external frontiermath frontiermath_erdos frontiermath_tier_4 frontiermath_tier_4_v2 frontiermath_tiers_1_3_v2
  frontierswe_external furniture_assembly gbaeval_external gdp_pdf_external gdpval_external geobench_external gpqa_diamond gsm8k_external gso_external
  hella_swag_external hle_external lambada_external lech_mazur_writing_external live_bench_external lmca_external math_level_5 mazebench_external
  metr_time_horizons_external mindcube_external mirrorcode mmlu_external mystery_game_puzzles open_book_qa_external os_world_external osworld_2_external
  otis_mock_aime_2024_2025 piqa_external posttrainbench_external precision_chess proofbench_external rli_external scicode_external science_qa_external
  simplebench_external simpleqa_verified spatialviz_bench_external spireclimb spireclimb_sts1_a20_heart spireclimb_sts2_a10 superglue_external
  surface_evolver_bench_external swe_bench_verified terminalbench_external the_agent_company_external trivia_qa_external vending_bench_2_external
  video_mme_external vpct_external webdev_arena_external weirdml_external weirdml_v3_external wino_grande_external`.split(/\s+/);

test('every benchmark has a reviewed name, and none is one rebuilt from its slug', () => {
  expect(SLUGS.filter((slug) => !EPOCH_BENCHMARK_LABELS[slug])).toEqual([]);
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
