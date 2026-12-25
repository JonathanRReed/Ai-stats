import { describe, expect, test } from 'bun:test';
import { boardAtLevels, boardTags, listLevels, recordSets, stepLine } from './benchmark-level-leads';
import { benchmarkLead, gapWords, formatResult, scoreField } from './benchmark-leaders';
import { buildCohorts, makeRun, type StepPoint } from './benchmark-pages';
import { buildDashboardLeaderboard, epochRunSettings, epochRunsAtLevels, leaderboardLevels, leveledRows } from './dashboard-leaderboard';
import { buildInitialEpochLeaderboardData } from './epoch-leaderboard-initial';
import { DEFAULT_OFF, LEVEL_ROWS, levelCounts, levelList, levelOpeners, levelOut, levelPicks, levelRow, levelsOffSentence, NONE_OFF, type LevelRow, type LevelsOff } from './levels';
import { gapText, leadAt, stripAt } from './level-lead';
import { levelTags, withLevels } from './max-reasoning';
import { rankModelFamilies } from './model-family-ranking';

const TOP: LevelRow[] = ['max', 'persistent'];
/** These rows off, and Max and Persistent with them unless `top` says otherwise. */
const off = (rows: LevelRow[], top = TOP): LevelsOff => new Set([...rows, ...top]);
const OTHERS = LEVEL_ROWS.filter((row) => !TOP.includes(row));
const EVERY_CHOICE: LevelsOff[] = Array.from({ length: 2 ** LEVEL_ROWS.length }, (_, bits) => new Set(LEVEL_ROWS.filter((__, index) => bits & (1 << index))));
const row = (family: string, level: string, score: number) => ({ id: `${family}-${level || 'unstated'}`, name: level ? `${family} (${level})` : family, company_name: 'Lab', score });
const rows = [row('Opus', 'Max', 65), row('Opus', 'Xhigh', 63), row('Opus', 'High', 62), row('Opus', 'Low', 50), row('Solo', 'Max', 48), row('Neon', '', 60), row('Astra', 'Persistent', 61), row('Astra', 'Max', 61), row('Astra', 'High', 58), row('Mini', 'Low', 30)];
const best = (levels = DEFAULT_OFF) => rankModelFamilies(rows, 'score', { off: levels }).map((family) => family.best.id);

/** Many models with a random set of levels each, the same on every run. */
let seed = 7;
const random = (below: number) => { seed = (seed * 16807) % 2147483647; return seed % below; };
const NAMES = ['Non-reasoning', 'Minimal', 'Low', 'Medium', 'High', 'Xhigh', 'Max', 'Persistent', ''];
const many = Array.from({ length: 40 }, (_, model) => NAMES.filter(() => random(3) === 0).map((level) => row(`Model ${model}`, level, 20 + random(30)))).flat();

describe('which results the levels leave', () => {
  test('the default hides Max and Persistent and nothing else', () => {
    expect(best()).toEqual(['Opus-Xhigh', 'Neon-unstated', 'Astra-High', 'Solo-Max', 'Mini-Low']);
    expect(best(NONE_OFF)[0]).toBe('Opus-Max');
  });
  test('Max and Persistent go on and off by themselves', () => {
    expect(best(off([], ['persistent'])).slice(0, 2)).toEqual(['Opus-Max', 'Astra-Max']);
    expect(best(off([], ['max'])).slice(0, 2)).toEqual(['Opus-Xhigh', 'Astra-Persistent']);
  });
  test('a model with only the two top levels shows the one that is on, and both when both are off', () => {
    const left = (levels: LevelsOff) => withLevels(['max', 'persistent'], (level) => ({ model: 'a', level }), levels);
    expect([left(off([])), left(off([], ['max'])), left(off([], ['persistent']))]).toEqual([['max', 'persistent'], ['persistent'], ['max']]);
  });
  test('a model steps down to its best level still on, and goes when it has none left', () => {
    expect(best(off(['xhigh']))[0]).toBe('Opus-High');
    expect(best(off(['xhigh', 'high']))).toEqual(['Neon-unstated', 'Opus-Low', 'Solo-Max', 'Mini-Low']);
    expect(best(off(['low']))).not.toContain('Mini-Low');
  });
  test('turning every lower level off never brings a Max result back', () => {
    expect(best(off(['xhigh', 'high', 'low']))).toEqual(['Neon-unstated', 'Solo-Max']);
  });
  test('results with no stated level go only when their own row is off', () => {
    expect(best(off(['none', 'minimal', 'low', 'medium', 'high', 'xhigh']))).toContain('Neon-unstated');
    expect(best(off(['unknown']))).not.toContain('Neon-unstated');
  });
  test('everything off shows nothing, and Max alone shows only Max', () => {
    expect(best(off(OTHERS))).toEqual([]);
    expect(best(off(OTHERS, ['persistent']))).toEqual(['Opus-Max', 'Astra-Max', 'Solo-Max']);
  });
  test('on a tied score the cheaper level that is still on stands for the model', () => {
    const priced = (level: string, cost: number) => ({ ...row('Tie', level, 60), source_metadata: { index_cost: { cost_per_task: { total_cost: cost } } } });
    const ranked = (rows: LevelRow[]) => rankModelFamilies([priced('Xhigh', 9), priced('High', 4), priced('Medium', 6)], 'score', { off: off(rows) })[0].best.id;
    expect([ranked([]), ranked(['high'])]).toEqual(['Tie-High', 'Tie-Medium']);
  });
  test('a row without a number here is left to its list', () => {
    expect(withLevels(['a'], () => null, off(['unknown']))).toEqual(['a']);
  });
});

describe('the rows a page carries answer every choice of levels', () => {
  test('the rule reads the same from its own source, as it runs in <head>', () => {
    const inline = new Function(`return ${String(levelOut)}`)() as typeof levelOut;
    const tags = [...LEVEL_ROWS, 'max s', 'max o', 'persistent s', 'persistent o', ''];
    for (const choice of EVERY_CHOICE) expect(tags.map((tag) => inline(tag, [...choice]))).toEqual(tags.map((tag) => levelOut(tag, [...choice])));
  });
  test("Home's opening list is the full ranking's first five, whatever is off", () => {
    const { ordered, picks, tagSets } = leveledRows(rankModelFamilies(many, 'score') as never, 'score', 5);
    expect(picks.length).toBeLessThan(ordered.length);
    for (const choice of EVERY_CHOICE) {
      const full = rankModelFamilies(many, 'score', { off: choice });
      expect(levelList(picks, ({ tag }) => tag, ({ family }) => family.key, 5, choice).map(({ model }) => model.id)).toEqual(full.slice(0, 5).map(({ best }) => best.id));
      expect(tagSets.filter(([tags]) => tags.some((tag) => !levelOut(tag, [...choice]))).reduce((sum, [, count]) => sum + count, 0)).toBe(full.length);
    }
  });
  test('a benchmark names the same leader, second place, gap and strip as its whole board', () => {
    for (const unit of ['percent', 'points', 'native'] as const) {
      const board = buildCohorts(many.map(({ name, score, id }, index) => makeRun({ id, modelKey: id, modelName: name, lab: 'Lab', modelPath: null, value: score + index / 700, stderr: null, unit, metric: 'Score', version: null, conditions: null, releaseDate: null, evaluationDate: null, sourceName: null, sourceUrl: null })), () => true)[0];
      const file = listLevels([{ path: '/b', cohorts: [board] }]), packed = file.rows['/b'];
      for (const choice of EVERY_CHOICE) {
        const shown = boardAtLevels(board, choice), lead = benchmarkLead(shown), hidden = (tag: string) => levelOut(tag, [...choice]);
        const drawn = leadAt(packed[1], file.names, unit === 'percent', hidden, gapText);
        expect([drawn?.name, drawn?.score, drawn?.gap || null]).toEqual([lead?.parts.model, lead ? formatResult(lead.leader.value, unit) : undefined, gapWords(lead)?.gap ?? null]);
        // The strip's file holds each place to a hundredth of the full scale, so on a scale that shrinks a dot can round one place off.
        const field = scoreField(shown), strip = drawn && stripAt(packed, drawn.value, hidden);
        expect(strip === null).toBe(field === null);
        if (strip && field) expect(Math.abs(strip.leader - field.leader)).toBeLessThanOrEqual(1);
        if (unit === 'percent') expect(strip).toEqual(field);
      }
    }
    expect(boardTags(buildCohorts([], () => true)[0]?.leaderboard ?? []).size).toBe(0);
  });
  test('the table of records holds every run that some choice makes a record', () => {
    const points: StepPoint[] = many.slice(0, 60).map(({ id, name, score }, index) => ({ date: String(index).padStart(3, '0'), value: score, runId: id, modelName: name, basis: 'release' }));
    const tags = new Map(points.map(({ runId }, index) => [runId, ['low', 'high', 'max s', 'unknown'][index % 4]]));
    for (const higher of [true, false]) for (const choice of EVERY_CHOICE) {
      const { records, any } = recordSets(points, tags, higher, choice);
      expect(records.filter((point) => !any.includes(point))).toEqual([]);
    }
  });
  test('the page itself holds what the default and Max on show, in the same order as the whole list', () => {
    const { ordered } = leveledRows(rankModelFamilies(many, 'score') as never, 'score', 5), tag = (row: typeof ordered[number]) => row.tag, family = (row: typeof ordered[number]) => row.family.key;
    const kept = levelOpeners(ordered, tag, family, 5);
    expect(kept.length).toBeLessThanOrEqual(10);
    for (const choice of [DEFAULT_OFF, NONE_OFF]) expect(levelList(kept, tag, family, 5, choice)).toEqual(levelList(ordered, tag, family, 5, choice));
  });
  test('the default leaves a row wherever there is one, unless what stands in for Max is missing from the list', () => {
    const rows = ['max', 'persistent', 'high'].flatMap((level) => [`a ${level}`, `b ${level}`]), read = (row: string) => ({ model: row.split(' ')[0], level: row.split(' ')[1] });
    for (let bits = 1; bits < 2 ** rows.length; bits += 1) expect(withLevels(rows.filter((_, index) => bits & (1 << index)), read, DEFAULT_OFF)).not.toEqual([]);
    // Then a list says why it is empty, and a chart draws no line.
    const tags = levelTags(rows, read), dated = rows.filter((row) => row.endsWith('max'));
    expect(levelList(dated, (row) => tags.get(row)!, (row) => row, 5)).toEqual([]);
    expect(levelOpeners(dated, (row) => tags.get(row)!, (row) => row, 5)).toEqual(dated);
  });
  test('a benchmark whose only dated runs are at Max has no record to draw by default, and one with Max on', () => {
    const run = (id: string, modelName: string, value: number, releaseDate: string | null) => makeRun({ id, modelKey: id, modelName, lab: null, modelPath: null, value, stderr: null, unit: 'percent', metric: 'Score', version: null, conditions: null, releaseDate, evaluationDate: null, sourceName: null, sourceUrl: null });
    const board = buildCohorts([run('1', 'Alpha (max)', 60, '2026-01-01'), run('2', 'Alpha (high)', 50, null), run('3', 'Beta (max)', 70, '2026-02-01'), run('4', 'Beta (low)', 40, null)], () => true)[0];
    const tags = new Map([...boardTags(board.runs)].map(([{ id }, tag]) => [id, tag])), line = (off?: LevelsOff) => stepLine(recordSets(board.steps.dated, tags, true, off).records, ({ date }) => Date.parse(date) / 1e11, ({ value }) => value, 900);
    expect(board.steps.dated).toHaveLength(2);
    expect(line()).toEqual({ path: '', end: null });
    expect(line(NONE_OFF)).toMatchObject({ path: 'M17.7,60.0H17.7V70.0H900.0', end: { point: { runId: '3' } } });
  });
  test('a short list keeps one row for each group and level it can need', () => {
    expect(levelPicks(['a1', 'a2', 'b1', 'c1', 'd2'], (id) => id[1], (id) => id[0], 2)).toEqual(['a1', 'a2', 'b1', 'd2']);
  });
});

test('Max and Persistent have a row each, and an unknown word counts as not stated', () => {
  expect(['persistent', 'max', 'xhigh', 'turbo', '', null].map(levelRow)).toEqual(['persistent', 'max', 'xhigh', 'unknown', 'unknown', 'unknown']);
  expect(levelCounts(['max', 'persistent', 'low', 'unknown', 'low'])).toEqual([
    { row: 'low', label: 'Low', count: 2 }, { row: 'max', label: 'Max', count: 1 }, { row: 'persistent', label: 'Persistent', count: 1 }, { row: 'unknown', label: 'Not stated', count: 1 }]);
  // A thinking budget states a level, only not one with a row of its own.
  expect(levelCounts(['16k thinking', null])).toEqual([{ row: 'unknown', label: 'Other or not stated', count: 2 }]);
});
test('an empty list names the levels that are off', () => {
  expect(levelsOffSentence(off(['high', 'low'], ['max']))).toBe('Nothing is left with Low, High and Max off.');
  expect(levelsOffSentence(new Set(['high']))).toBe('Nothing is left with High off.');
  expect(levelsOffSentence(off(OTHERS))).toBe('Every level is off, so there is nothing to show.');
});
test('the menu lists every level the metrics have and counts the opening one', () => {
  const models = rows.map(({ score, ...model }) => ({ ...model, aa_intelligence_index: model.id === 'Mini-Low' ? null : score, gpqa: score }));
  const board = buildDashboardLeaderboard([...models, { id: 'old', name: 'Old (Medium)', company_name: 'Lab', gpqa: 20 }] as never, [], [], {});
  expect(leaderboardLevels(board).map(({ row, count }) => [row, count])).toEqual([['low', 1], ['medium', 0], ['high', 2], ['xhigh', 1], ['max', 3], ['persistent', 1], ['unknown', 1]]);
});

describe('Epoch and publisher boards on Home', () => {
  const benchmark = { id: 'b', slug: 'bench', name: 'Bench', metadata: null } as never;
  const run = (id: string, score: number, reasoningEffort?: string) => ({ id, model_version: id, benchmark_slug: 'bench', score, score_metric: 'Accuracy', score_unit: 'percent', conditions: reasoningEffort ? { reasoningEffort, harness: 'CLI' } : null }) as never;
  const runs = [run('a_max', 90), run('a_high', 80), run('b', 70, 'max'), run('c_low', 60), run('d', 50), run('e', 40), run('f', 30)];
  const names = { a_max: 'A', a_high: 'A', b: 'B', c_low: 'C', d: 'D', e: 'E', f: 'F' };
  test('open on the first five at the default levels, and count the rest', () => {
    const first = buildInitialEpochLeaderboardData([benchmark], runs, {}, names);
    expect(first.runs.map(({ id }) => id)).toEqual(['a_high', 'b', 'c_low', 'd', 'e']);
    expect([first.totals.epoch_bench, first.opening.epoch_bench]).toEqual([7, 6]);
    expect(first.levels.epoch_bench).toEqual(LEVEL_ROWS.map((level) => ({ low: 1, high: 1, max: 2, unknown: 3 })[level as string] ?? 0));
    expect(buildInitialEpochLeaderboardData([benchmark], runs, {}, names, Infinity).runs).toHaveLength(7);
  });
  test('hide a run by the level its row shows, and say that level once', () => {
    const rows = [{ name: 'B', conditions: { reasoningEffort: 'max', harness: 'CLI' } }, { name: 'B', conditions: { reasoningEffort: 'low' } }, { name: 'C', conditions: { reasoningEffort: 'odd' } }];
    expect(epochRunsAtLevels(rows, DEFAULT_OFF)).toEqual(rows.slice(1));
    expect(rows.map(epochRunSettings)).toEqual(['CLI', '', 'odd']);
  });
});
