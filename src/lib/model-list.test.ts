import { expect, test } from 'bun:test';
import { packValues, unpackValues } from './model-columns';
import { buildModelRows, groupByLab, indexCeiling } from './model-list';
import { DEFAULT_STATE, passes, pressColumn, readState, writeState, HOLD_HEIGHT } from './model-list-state';
import { formatPrice } from './format-utils';
import { taskTime, taskTokens, tokenPrice } from './task-format';

const record = (id: string, name: string, provider: string, index: number | null, speed: number | null = null) => ({
  id, name, provider, path: `/models/${id}`, indexes: [{ key: 'aa_intelligence_index', value: index }],
  pricing: [{ key: 'price_1m_input_tokens', value: 4 }], speed: [{ key: 'median_output_tokens_per_second', value: speed }],
});
const extras = new Map([['a', { taskCost: 11.56, releaseDate: '2026-12-21' }], ['free', { taskCost: 0, releaseDate: null }]]);
const rows = buildModelRows([
  record('low', 'Opus (Low, Default Fallback)', 'Lab A', 59), record('a', 'Opus (Max, Default Fallback)', 'Lab A', 65, 128),
  record('free', 'Free', 'Lab B', 6), record('new', 'Unscored', 'Lab C', null), record('c2', 'Unscored 2', 'Lab C', null),
], extras);

test('rows open best first and only the best level stands for its model', () => {
  expect(rows.map((row) => row.id).slice(0, 3)).toEqual(['a', 'low', 'free']);
  expect(rows.filter((row) => row.otherLevel).map((row) => row.id)).toEqual(['low']);
});

test('of two tied levels the cheaper one stands for the model, even when the other is newer', () => {
  const tied = buildModelRows([record('dear', 'Astra (Persistent)', 'Lab A', 61), record('other', 'Neon', 'Lab A', 61), record('cheap', 'Astra (Max)', 'Lab A', 61), record('low', 'Astra (Low)', 'Lab A', 39)], new Map([
    ['dear', { taskCost: 30.53, releaseDate: '2026-12-20' }], ['other', { taskCost: 5, releaseDate: '2026-12-10' }], ['cheap', { taskCost: 8.71, releaseDate: '2026-12-01' }], ['low', { taskCost: 1, releaseDate: '2026-12-01' }],
  ]));
  // Astra keeps the first and third places it held by date. Only its own two levels change places.
  expect(tied.map(({ id, otherLevel }) => [id, otherLevel])).toEqual([['cheap', false], ['other', false], ['dear', true], ['low', true]]);
});

test('with no recorded cost the lower of two tied levels stands for the model', () => {
  for (const names of [['Astra (Persistent)', 'Astra (Max)'], ['Astra (Max)', 'Astra (Persistent)']]) {
    const tied = buildModelRows(names.map((name) => record(name, name, 'Lab A', 61)), new Map());
    expect(tied.map(({ name, otherLevel }) => [name, otherLevel])).toEqual([['Astra (Max)', false], ['Astra (Persistent)', true]]);
  }
});

test('a cost recorded as zero is missing, not free', () => {
  expect(rows.find((row) => row.id === 'free')!.cost).toBeNull();
});

test('labs follow their best model, and labs with no Index come last', () => {
  expect(groupByLab(rows).map((group) => [group.provider, group.indexed])).toEqual([['Lab A', 2], ['Lab B', 1], ['Lab C', 0]]);
  expect(indexCeiling(rows)).toBe(70);
});

test('packed values survive the attribute and missing stays missing', () => {
  expect(packValues(rows[0])).toBe('65,11.56,,4,,128,20261221');
  expect(unpackValues(packValues(rows[0]))).toEqual({ index: 65, cost: 11.56, seconds: null, input: 4, output: null, speed: 128, released: 20261221 });
});

test('the address keeps the state, drops defaults and survives nonsense', () => {
  const sorted = pressColumn(DEFAULT_STATE, 'cost');
  expect(sorted.dir).toBe('asc');
  expect(writeState('https://x.test/models?q=opus#openai', sorted)).toBe('/models?q=opus&sort=cost#openai');
  const turned = pressColumn({ ...sorted, view: 'table', effort: 'best', days: '90' }, 'cost');
  const href = writeState('https://x.test/models', turned);
  expect(readState(new URL(href, 'https://x.test').searchParams)).toEqual(turned);
  expect(writeState(`https://x.test${href}`, DEFAULT_STATE)).toBe('/models');
  expect(readState(new URLSearchParams('sort=toString&dir=up&effort=1&days=7&view=grid'))).toEqual(DEFAULT_STATE);
});

test('filters keep the best level, one level, or recent releases', () => {
  const row = { step: 6, otherLevel: false, released: 20261221 };
  expect(passes(row, { ...DEFAULT_STATE, effort: '6', days: '30' }, '2026-12-24')).toBe(true);
  expect(passes({ ...row, otherLevel: true }, { ...DEFAULT_STATE, effort: 'best' }, '2026-12-24')).toBe(false);
  expect(passes({ ...row, step: null }, { ...DEFAULT_STATE, effort: '0' }, '2026-12-24')).toBe(false);
  expect(passes({ ...row, released: 20261123 }, { ...DEFAULT_STATE, days: '30' }, '2026-12-24')).toBe(false);
});

test('task numbers read in people units', () => {
  expect([18, 257, 1036, 3585, 4980].map(taskTime)).toEqual(['18 s', '4.3 min', '17 min', '1 h', '1.4 h']);
  expect([820, 5230, 52585, 999_800, 21_414_046].map(taskTokens)).toEqual(['820', '5.2k', '53k', '1M', '21M']);
  expect([taskTime(null), taskTokens(null), tokenPrice(null)]).toEqual([null, null, null]);
});

test('a price per 1M tokens is rounded, keeps enough digits below ten cents, and is never made up', () => {
  expect([4, 0.525, 1.375, 0.105, 0.09999999999999999, 0.084, 0.015, 0.0049, 0, null].map(tokenPrice))
    .toEqual(['$4.00', '$0.53', '$1.38', '$0.11', '$0.10', '$0.084', '$0.015', '$0.0049', '$0.00', null]);
  expect([0.525, 1.375, 0.0049, 0, null, undefined, -1, NaN].map(formatPrice)).toEqual(['$0.53', '$1.38', '$0.0049', '$0.00', '-', '-', '-', '-']);
});

test('Back gives the list its old height before it is filtered, and a plain visit or a bad value does not', () => {
  const held = (type: string, saved: string | null) => {
    let height = '';
    const run = new Function('location', 'sessionStorage', 'performance', 'document', HOLD_HEIGHT);
    run({ search: '?q=claude' }, { getItem: (key: string) => (key.endsWith('?q=claude') ? saved : null) },
      { getEntriesByType: () => [{ type }] }, { documentElement: { style: { setProperty: (_: string, value: string) => { height = value; } } } });
    return height;
  };
  expect(held('back_forward', '5353')).toBe('5353px');
  expect(held('navigate', '5353')).toBe('');
  for (const bad of [null, '', '-5', '1e9', 'red;}', 'NaN']) expect(held('back_forward', bad), String(bad)).toBe('');
});
