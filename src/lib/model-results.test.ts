import { expect, test } from 'bun:test';
import { assembleBenchmarkPage, makeRun, type BenchmarkRun } from './benchmark-pages';
import { buildModelResults, reviewedRunPaths, rivalName, type ResultRecord } from './model-results';

const record = (name: string, index: number | null = null, provider = 'Anthropic'): ResultRecord => {
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/-$/, '');
  return { id: slug, slug, name, path: `/models/${slug}`, provider, benchmarks: [], indexes: [{ key: 'aa_intelligence_index', label: 'Index', value: index }] };
};
const run = (id: string, value: number, extra: Partial<BenchmarkRun> = {}): BenchmarkRun => makeRun({
  id, modelKey: id, modelName: id, lab: null, modelPath: null, value, stderr: null, unit: 'percent', metric: 'Accuracy', version: '1', conditions: null,
  releaseDate: null, evaluationDate: null, sourceName: null, sourceUrl: null, ...extra,
});
const page = (runs: BenchmarkRun[], higher = true, source: 'publisher' | 'artificial-analysis' = 'publisher', slug = 'bench', name = 'Terminal-Bench 1') => assembleBenchmarkPage({
  slug, name, source, attribution: { sourceName: name, sourceUrl: 'https://example.com' } as never, description: null, facts: [], runs, higherIsBetter: () => higher, fetchedAt: null,
});
const row = (label: string, reasoningEffort: string | null, systemId = `${label}@${reasoningEffort}`) => ({ systemId, modelId: label, label, conditions: { reasoningEffort } });
const snapshot = (sourceKey: string, records: ReturnType<typeof row>[]) => ({ sourceKey, records }) as never;
const opus = [record('Claude Opus 5.6 (Low, Default Fallback)', 59), record('Claude Opus 5.6 (Max, Default Fallback)', 65)];

test('only a reviewed name reaches a model page, however alike two names look', () => {
  const paths = reviewedRunPaths([...opus, record('Claude Opus 5.7 (Max)')], [snapshot('terminal-bench', [row('Opus 5.6', 'max'), row('Opus 5.7', 'max'), row('Claude Opus 5.6', 'max')])], {},
    [{ name: 'Claude Opus 5.6', aa: 'Claude Opus 5.6', terminalBench: 'Opus 5.6' }]);
  expect([...paths]).toEqual([['Opus 5.6@max', '/models/claude-opus-5-6-max-default-fallback']]);
});
test('a level with no page of its own goes to the model\'s best one, and an unreviewed source goes nowhere', () => {
  const identities = [{ name: 'Claude Opus 5.6', aa: 'Claude Opus 5.6', terminalBench: 'Opus 5.6', vals: 'anthropic/claude-opus-5-6' }];
  const paths = reviewedRunPaths(opus, [snapshot('vals-vibe-code', [row('anthropic/claude-opus-5-6', 'high')]), snapshot('osworld', [row('Opus 5.6', 'max')])], {}, identities);
  expect([...paths.values()]).toEqual(['/models/claude-opus-5-6-max-default-fallback']);
});
test('a registry association joins its own record', () => {
  const paths = reviewedRunPaths(opus, [snapshot('gobench', [])], { [opus[0].id]: { gobench: 'gobench:opus-low', openrouter: 'anthropic/claude-opus-5.6' } }, []);
  expect([...paths]).toEqual([['gobench:opus-low', opus[0].path]]);
});

test('each page shows the run at its own level, and otherwise the model\'s best run with its level named', () => {
  const runs = [
    run('rival', 80, { modelName: 'Rival', conditions: { reasoningEffort: 'xhigh' } }),
    run('max', 70, { modelPath: opus[1].path, conditions: { reasoningEffort: 'max', agent: 'Claude Code' } }),
    run('high', 60, { modelPath: opus[1].path, conditions: { reasoningEffort: 'high' } }), run('other', 50),
  ];
  const results = buildModelResults(opus, [page(runs)]);
  const [max] = results.get(opus[1].slug)!, [low] = results.get(opus[0].slug)!;
  expect([max.level?.effort, max.sameLevel, max.agent, max.place, max.of, max.score]).toEqual(['Max', true, 'Claude Code', 2, 4, '70.0%']);
  expect(max.gap).toMatchObject({ kind: 'behind', text: '10 pp' });
  expect(rivalName(max.gap!.rival)).toBe('Rival Extra high');
  expect([low.level?.effort, low.sameLevel]).toEqual(['Max', false]);
});
test('first place is measured against the next model, never against another level of the same one', () => {
  const runs = [run('max', 70, { modelPath: opus[1].path }), run('low', 69, { modelPath: opus[0].path }), run('rival', 64, { modelName: 'Rival' })];
  const [max] = buildModelResults(opus, [page(runs)]).get(opus[1].slug)!;
  expect([max.place, max.standing, max.gap?.kind, max.gap?.text, max.gap?.rival.model]).toEqual([1, 100, 'ahead', '6 pp', 'Rival']);
});
test('equal scores share a place, and a tie for first says so', () => {
  const runs = [run('a', 70, { modelPath: opus[1].path }), run('b', 70, { modelName: 'Rival' }), run('c', 10)];
  const [result] = buildModelResults(opus, [page(runs)]).get(opus[1].slug)!;
  expect([result.place, result.gap?.kind, result.gap?.text]).toEqual([1, 'tied', null]);
});
test('where lower is better, the lowest score comes first', () => {
  const runs = [run('a', 2, { modelPath: opus[1].path }), run('b', 9), run('c', 1)];
  const [result] = buildModelResults(opus, [page(runs, false)]).get(opus[1].slug)!;
  expect([result.place, result.lowerIsBetter, result.standing]).toEqual([2, true, 50]);
});
test('best place first, no entry for a model without results, and a retired score keeps no place', () => {
  const old = record('Claude Opus 4 (Max)', 30), none = record('Claude Opus 3');
  const aa = page([run('x', 65, { modelPath: opus[1].path, modelName: opus[1].name, unit: 'points' }), run('y', 60, { unit: 'points' })], true, 'artificial-analysis', 'aa_intelligence_index', 'Artificial Analysis Intelligence Index');
  const weak = page([run('m', 5, { modelPath: opus[1].path }), run('n', 9), run('o', 8)]);
  const results = buildModelResults([...opus, old, none], [weak, aa]);
  expect(results.get(opus[1].slug)!.map(({ name }) => name)).toEqual(['AA Intelligence Index', 'Terminal-Bench 1']);
  expect(results.has(none.slug)).toBe(false);
  expect(results.get(old.slug)).toMatchObject([{ score: '30', place: null, standing: null, gap: null }]);
});
