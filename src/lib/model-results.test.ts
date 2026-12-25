import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { formatResult } from './benchmark-leaders';
import { assembleBenchmarkPage, makeRun, type BenchmarkRun } from './benchmark-pages';
import { buildLevelPanels, buildModelResults, comparesLevels, epochNamedRuns, modelFile, reviewedRunPaths, rivalName, type ResultRecord } from './model-results';
import { RUN_IDENTITIES } from './run-identities';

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

const LISTED = { 'Claude Opus 5.6': { 'epoch-ai': ['claude-opus-5-6'], gobench: ['claude-opus-5-6'] } };
test('an Epoch name reaches the page of its level, and a date, a fallback or an unlisted setting reaches none', () => {
  const runs = epochNamedRuns(['claude-opus-5-6_low', 'claude-opus-5-6_max', 'claude-opus-5-6_unknown', 'claude-opus-5-6_promax', 'claude-opus-5-6-fallback_max', 'claude-opus-5-6-20261221_max', 'claude-opus-5-60_max']);
  expect([...reviewedRunPaths(opus, [runs], {}, [], LISTED)]).toEqual([
    ['claude-opus-5-6_low', opus[0].path], ['claude-opus-5-6_max', opus[1].path], ['claude-opus-5-6_unknown', opus[1].path],
  ]);
});
test('a name approved for one publisher says nothing about another, and a registry association stands', () => {
  const sources = [snapshot('gobench', [row('claude-opus-5-6', 'max', 'go')]), snapshot('livebench-v2', [row('claude-opus-5-6', 'max', 'live')])];
  expect([...reviewedRunPaths(opus, sources, { [opus[0].id]: { gobench: 'go' } }, [], LISTED)]).toEqual([['go', opus[0].path]]);
});
test('a level in brackets after the name may change from run to run, and any other bracket may not', () => {
  const rows = [row('Claude Opus 5.6 (Max)', 'max'), row('Claude Opus 5.6 (Low)', 'low'), row('Claude Opus 5.6 (Preview)', 'max'), row('Claude Opus 5.6 (Max)', null, 'unstated')];
  const paths = reviewedRunPaths(opus, [snapshot('lmarena-text', rows)], {}, [], { 'Claude Opus 5.6': { 'lmarena-text': ['Claude Opus 5.6'] } });
  expect([...paths]).toEqual([['Claude Opus 5.6 (Max)@max', opus[1].path], ['Claude Opus 5.6 (Low)@low', opus[0].path]]);
});
test('no publisher name is listed for two models, and none carries a preview, a release candidate or a fallback', () => {
  const names = Object.values(RUN_IDENTITIES).flatMap((sources) => Object.entries(sources).flatMap(([source, ids]) => ids.map((id) => `${source} ${id}`)));
  expect(new Set(names).size).toBe(names.length);
  expect(names.filter((name) => /preview|-rc\d|-eap|fallback|fusion|nvfp4|gguf/i.test(name))).toEqual([]);
});
test('a level is read from wherever the publisher writes it, and an unknown one is not stated', () => {
  const level = (conditions: Record<string, string> | null, modelName = 'Claude Opus 5.6') => buildModelResults(opus, [page([run('a', 70, { modelPath: opus[1].path, modelName, conditions }), run('b', 60)])]).get(opus[1].slug)![0].level?.effort ?? null;
  expect(level({ configuration: 'Adaptive/Max' })).toBe('Max');
  expect(level({ configuration: 'xHigh reasoning' })).toBe('Extra high');
  expect(level({ reasoningEffort: '0.99' })).toBe('Effort 0.99');
  expect(level({ reasoningEffort: 'none' })).toBe('Non-reasoning');
  expect(level({ reasoningEffort: 'default' })).toBeNull();
  expect(level(null, 'Claude Opus 5.6 (unknown)')).toBeNull();
  expect(level(null, 'Claude Opus 5.6 (xhigh)')).toBe('Extra high');
});
test('the archived copy of a benchmark its publisher lists is not a second result', () => {
  const runs = [run('a', 70, { modelPath: opus[1].path }), run('b', 60)];
  const pages = [page(runs), { ...page(runs, true, 'publisher', 'old', 'Terminal-Bench (Epoch archive)'), archived: true }];
  expect(buildModelResults(opus, pages).get(opus[1].slug)!.map(({ name }) => name)).toEqual(['Terminal-Bench 1']);
  expect(buildLevelPanels(opus, pages).get(opus[1].slug)).toHaveLength(1);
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
  expect(max.gap).toMatchObject({ kind: 'behind', text: '10 points' });
  expect(rivalName(max.gap!.rival)).toBe('Rival Extra high');
  expect([low.level?.effort, low.sameLevel]).toEqual(['Max', false]);
});
test('first place is measured against the next model, never against another level of the same one', () => {
  const runs = [run('max', 70, { modelPath: opus[1].path }), run('low', 69, { modelPath: opus[0].path }), run('rival', 64, { modelName: 'Rival' })];
  const [max] = buildModelResults(opus, [page(runs)]).get(opus[1].slug)!;
  expect([max.place, max.standing, max.gap?.kind, max.gap?.text, max.gap?.rival.model]).toEqual([1, 100, 'ahead', '6 points', 'Rival']);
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
  expect(results.get(old.slug)).toMatchObject([{ score: '30', place: null, standing: null, position: null, cost: null, gap: null }]);
});

test('every cost says what it paid for, and a cost of zero is not a cost', () => {
  const cost = (extra: Partial<BenchmarkRun>) => buildModelResults(opus, [page([run('a', 70, { modelPath: opus[1].path, ...extra }), run('b', 60)])]).get(opus[1].slug)![0].cost;
  expect(cost({ costUsdPerTask: 2.867773 })).toBe('$2.87 per task');
  expect(cost({ costUsdTotal: 3719.35 })).toBe('$3,719 for the whole run');
  expect(cost({ extras: { costUsdPerMove: 0.37 } })).toBe('$0.37 per move');
  expect(cost({ costUsdPerTask: 0 })).toBeNull();
  const index = page([run(opus[1].id, 65, { modelPath: opus[1].path, modelName: opus[1].name, unit: 'points' }), run('y', 60, { unit: 'points' })], true, 'artificial-analysis', 'aa_intelligence_index', 'Artificial Analysis Intelligence Index');
  expect(buildModelResults(opus, [index], new Map([[opus[1].id, 11.56]])).get(opus[1].slug)![0].cost).toBe('$11.56 per Index task');
});
test('each score sits on its own benchmark\'s line, worst to best, whichever way is better', () => {
  const at = (higher: boolean) => buildModelResults(opus, [page([run('a', 30, { modelPath: opus[1].path }), run('b', 10), run('c', 50)], higher)]).get(opus[1].slug)![0];
  expect([at(true).position, at(false).position]).toEqual([50, 50]);
  expect(at(true).ticks.match(/M/g)).toHaveLength(3);
  const low = buildModelResults(opus, [page([run('a', 10, { modelPath: opus[1].path }), run('b', 90)], false)]).get(opus[1].slug)![0];
  expect(low.position).toBe(100);
});
test('every result names where to check it and when it was measured', () => {
  const source = (extra: Partial<BenchmarkRun>) => buildModelResults(opus, [page([run('a', 70, { modelPath: opus[1].path, sourceUrl: 'https://www.vals.ai/x', ...extra })])]).get(opus[1].slug)![0].source;
  expect(source({ submittedAt: '2026-12-22T16:03:25Z' })).toEqual({ host: 'vals.ai', url: 'https://www.vals.ai/x', date: { verb: 'submitted', day: '2026-12-22' } });
  expect(source({})!.date).toBeNull();
});

test('a benchmark lists only the levels its publisher ran, and never spreads one result over the others', () => {
  const panel = (runs: BenchmarkRun[]) => buildLevelPanels(opus, [page([...runs, run('rival', 90)])]).get(opus[0].slug)![0];
  const one = panel([run('high', 60, { modelPath: opus[1].path, conditions: { reasoningEffort: 'high' }, costUsdPerTask: 2 })]);
  expect(one.rows).toMatchObject([{ level: { effort: 'High' }, path: null, place: 2, cells: ['$2.00'] }]);
  expect(one.columns.map(({ label }) => label)).toEqual(['Cost per task']);
  const two = panel([run('max', 70, { modelPath: opus[1].path, conditions: { reasoningEffort: 'max' } }), run('low', 50, { modelPath: opus[0].path, conditions: { reasoningEffort: 'low' } })]);
  expect(two.rows.map(({ level, path }) => [level?.effort, path])).toEqual([['Low', opus[0].path], ['Max', opus[1].path]]);
  expect(panel([run('plain', 60, { modelPath: opus[1].path })]).rows).toMatchObject([{ level: null, path: null }]);
});
test('other publishers come before Artificial Analysis, and two versions of one benchmark keep their numbers', () => {
  const own = [run('a', 70, { modelPath: opus[1].path })];
  const panels = buildLevelPanels(opus, [page(own, true, 'artificial-analysis', 'aa_legal_index', 'Artificial Analysis Legal Index'), page(own), page(own, true, 'publisher', 'bench-2', 'Terminal-Bench 2'), page(own, true, 'publisher', 'v', 'Vals Finance Agent v2.1')]);
  expect(panels.get(opus[1].slug)!.map(({ tab }) => tab)).toEqual(['Terminal-Bench 1', 'Terminal-Bench 2', 'Vals Finance Agent', 'AA Legal']);
});
test('benchmarks that ran several levels come before the ones that ran a single level', () => {
  const levels = [run('max', 70, { modelPath: opus[1].path, conditions: { reasoningEffort: 'max' } }), run('low', 50, { modelPath: opus[0].path, conditions: { reasoningEffort: 'low' } })];
  const panels = buildLevelPanels(opus, [page(levels.slice(0, 1), true, 'publisher', 'a', 'Alpha'), page(levels, true, 'publisher', 'z', 'Zeta')]).get(opus[1].slug)!;
  expect(panels.map((panel) => [panel.name, comparesLevels(panel)])).toEqual([['Zeta', true], ['Alpha', false]]);
});

test('a level with no page goes to the cheaper of two levels tied for best', () => {
  const tied = [record('GPT-6.3 Astra (Persistent)', 61), record('GPT-6.3 Astra (Max)', 61)];
  const costs = new Map([[tied[0].id, 30.53], [tied[1].id, 8.71]]);
  const paths = reviewedRunPaths(tied, [snapshot('gobench', [row('astra', 'high')])], {}, [], { 'GPT-6.3 Astra': { gobench: ['astra'] } } as never, costs);
  expect([...paths.values()]).toEqual(['/models/gpt-6-3-astra-max']);
});

test('the JSON file lists the same results as the page, with a missing value as null, and keeps every field of the record', () => {
  const conditions = { reasoningEffort: 'max', agent: 'Claude Code' };
  const pages = [
    page([run('a', 70, { modelPath: opus[1].path, conditions, costUsdPerTask: 2.87, sourceUrl: 'https://www.bench.example/run', evaluationDate: '2026-12-20' }), run('b', 80)]),
    page([run('c', 1500, { modelPath: opus[1].path, unit: 'native' })], true, 'publisher', 'bare', 'Bare Arena'),
  ];
  const results = buildModelResults(opus, pages).get(opus[1].slug)!;
  const kept = { ...opus[1], speed: [{ key: 'aa_task_seconds', value: 95 }], epochRuns: [], experimentalRuns: [] };
  const file = modelFile(kept as never, { results, taskCostUsd: 1.25, releaseDate: null });
  expect(file).toMatchObject(kept);
  expect(file.perIndexTask).toEqual({ costUsd: 1.25, seconds: 95, outputTokens: null, inputTokens: null, source: 'Artificial Analysis' });
  expect(file.benchmarkResults.map((row) => [row.benchmark, formatResult(row.score, row.unit), row.rank])).toEqual(results.map((row) => [row.name, row.score, row.place]));
  expect(file.benchmarkResults.find(({ benchmark }) => benchmark === 'Terminal-Bench 1')).toMatchObject({
    score: 70, unit: 'percent', level: 'Max', agent: 'Claude Code', rank: 2, rankOf: 2, costUsd: 2.87, costPaidFor: 'per task',
    source: 'bench.example', sourceUrl: 'https://www.bench.example/run', date: '2026-12-20', url: 'https://aistats.jonathanrreed.com/benchmarks/bench',
  });
  expect(file.benchmarkResults.find(({ benchmark }) => benchmark === 'Bare Arena')).toMatchObject({ level: null, agent: null, costUsd: null, costPaidFor: null, date: null, dateMeans: null });
});
test('the page, its JSON file and llms-full.txt read one function', () => {
  for (const path of ['../pages/models/[slug].astro', '../pages/api/model-pages/[slug].json.ts', '../pages/llms-full.txt.ts'])
    expect(readFileSync(new URL(path, import.meta.url), 'utf8')).toContain('factsOf(record)');
});
