import { describe, expect, test } from 'bun:test';
import { buildDashboardLeaderboard, leaderboardLevels, levelSets } from './dashboard-leaderboard';
import { DEFAULT_LEVELS, EVERY_LEVEL, levelCounts, levelRow, levelsOffSentence, nothingOn, OTHER_ROWS, type LevelRow } from './levels';
import { withLevels } from './max-reasoning';
import { rankModelFamilies } from './model-family-ranking';

const choice = (off: LevelRow[], max = false) => ({ max, off: new Set(off) });
const row = (family: string, level: string, score: number) => ({ id: `${family}-${level || 'unstated'}`, name: level ? `${family} (${level})` : family, company_name: 'Lab', score });
const rows = [row('Opus', 'Max', 65), row('Opus', 'Xhigh', 63), row('Opus', 'High', 62), row('Opus', 'Low', 50), row('Solo', 'Max', 48), row('Neon', '', 60), row('Astra', 'Persistent', 61), row('Astra', 'High', 58), row('Mini', 'Low', 30)];
const best = (levels = DEFAULT_LEVELS) => rankModelFamilies(rows, 'score', { levels }).map((family) => family.best.id);

describe('which results the levels leave', () => {
  test('the default hides Max and nothing else', () => {
    expect(best()).toEqual(['Opus-Xhigh', 'Neon-unstated', 'Astra-High', 'Solo-Max', 'Mini-Low']);
    expect(best(EVERY_LEVEL)[0]).toBe('Opus-Max');
  });
  test('a model steps down to its best level still on, and goes when it has none left', () => {
    expect(best(choice(['xhigh']))[0]).toBe('Opus-High');
    expect(best(choice(['xhigh', 'high']))).toEqual(['Neon-unstated', 'Opus-Low', 'Solo-Max', 'Mini-Low']);
    expect(best(choice(['low']))).not.toContain('Mini-Low');
  });
  test('turning every lower level off never brings a Max result back', () => {
    expect(best(choice(['xhigh', 'high', 'low']))).toEqual(['Neon-unstated', 'Solo-Max']);
  });
  test('results with no stated level go only when their own row is off', () => {
    expect(best(choice(['none', 'minimal', 'low', 'medium', 'high', 'xhigh']))).toContain('Neon-unstated');
    expect(best(choice(['unknown']))).not.toContain('Neon-unstated');
  });
  test('everything off shows nothing, and Max alone shows only Max', () => {
    expect(nothingOn(choice([...OTHER_ROWS]))).toBe(true);
    expect(best(choice([...OTHER_ROWS]))).toEqual([]);
    expect(best(choice([...OTHER_ROWS], true))).toEqual(['Opus-Max', 'Astra-Persistent', 'Solo-Max']);
  });
  test('on a tied score the cheaper level that is still on stands for the model', () => {
    const priced = (level: string, cost: number) => ({ ...row('Tie', level, 60), source_metadata: { index_cost: { cost_per_task: { total_cost: cost } } } });
    const ranked = (off: LevelRow[]) => rankModelFamilies([priced('Xhigh', 9), priced('High', 4), priced('Medium', 6)], 'score', { levels: choice(off) })[0].best.id;
    expect([ranked([]), ranked(['high'])]).toEqual(['Tie-High', 'Tie-Medium']);
  });
  test('a row without a number here is left to its list', () => {
    expect(withLevels(['a'], () => null, choice(['unknown']))).toEqual(['a']);
  });
});

test('Max covers Persistent, and an unknown word counts as not stated', () => {
  expect(['persistent', 'max', 'xhigh', 'turbo', '', null].map(levelRow)).toEqual(['max', 'max', 'xhigh', 'unknown', 'unknown', 'unknown']);
  expect(levelCounts(['max', 'persistent', 'low', 'unknown', 'low'])).toEqual([
    { row: 'low', label: 'Low', count: 2 }, { row: 'max', label: 'Max and Persistent', count: 2 }, { row: 'unknown', label: 'Not stated', count: 1 }]);
  expect(levelCounts(['max'])[0].label).toBe('Max');
});
test('an empty list names the levels that are off', () => {
  expect(levelsOffSentence(choice(['high', 'low']))).toBe('Nothing is left with Low, High and Max off.');
  expect(levelsOffSentence(choice(['high'], true))).toBe('Nothing is left with High off.');
  expect(levelsOffSentence(choice([...OTHER_ROWS]))).toBe('Every level is off, so there is nothing to show.');
});
test('the menu lists every level the metrics have and counts the opening one', () => {
  const models = rows.map(({ score, ...model }) => ({ ...model, aa_intelligence_index: model.id === 'Mini-Low' ? null : score, gpqa: score }));
  const board = buildDashboardLeaderboard([...models, { id: 'old', name: 'Old (Medium)', company_name: 'Lab', gpqa: 20 }] as never, [], [], {});
  expect(leaderboardLevels(board).map(({ row, count }) => [row, count])).toEqual([['low', 1], ['medium', 0], ['high', 2], ['xhigh', 1], ['max', 3], ['unknown', 1]]);
  expect(levelSets(board.modelFamiliesByBenchmark[board.defaultBenchmarkKey])).toEqual([['high low xhigh', 1], ['unknown', 1], ['high', 1], ['max', 1]]);
});
