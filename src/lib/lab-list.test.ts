import { expect, test } from 'bun:test';
import { barPath, bestModel, costScale, costPlace, labRow, releaseMonths, tickPath } from './lab-list';
import type { LabModel } from './lab-pages';

const model = (name: string, over: Partial<LabModel> = {}): LabModel => ({
  id: name, name, path: `/models/${name}`, family: name.replace(/ \(.*/, ''), reasoning: '', index: null, inputPrice: null, outputPrice: null,
  blendedPrice: null, taskCost: null, speed: null, context: null, releaseDate: null, indexVersion: null, ...over,
});

test('the best model has the highest Index, and a tie goes to the newer one', () => {
  expect(bestModel([model('A', { index: 60, releaseDate: '2026-01-01' }), model('B', { index: 60, releaseDate: '2026-02-01' }), model('C')])?.name).toBe('B');
  expect(bestModel([model('A')])).toBeNull();
  // Two levels of one model are not two models: the cheaper stands, whichever came out first.
  const dear = model('A (Persistent)', { index: 60, reasoning: 'persistent', taskCost: 30, releaseDate: '2026-02-01' }), cheap = model('A (Max)', { index: 60, reasoning: 'max', taskCost: 9, releaseDate: '2026-01-01' });
  expect(bestModel([dear, cheap])?.name).toBe('A (Max)');
});

test('one model released at several levels counts once, in its own month', () => {
  const models = [model('A (Max)', { releaseDate: '2026-12-21' }), model('A (Low)', { releaseDate: '2026-12-21' }), model('B', { releaseDate: '2026-01-31' }), model('C', { releaseDate: '2025-12-31' }), model('D')];
  const months = releaseMonths(models, '2026-12-24');
  expect(months).toHaveLength(12);
  expect([months[0], months[11]]).toEqual([1, 1]);
  expect(labRow({ models }, '2026-12-24').releases).toBe(2);
});

test('a recorded cost of zero is missing, and the row prints the cost of the best model', () => {
  const row = labRow({ models: [model('A (Max)', { index: 65, taskCost: 11.56 }), model('B', { index: 40, taskCost: 0.2 }), model('C', { index: 20, taskCost: 0 })] }, '2026-12-24');
  expect([row.cost, row.costs, row.indexes]).toEqual([11.56, [0.2, 11.56], [20, 40, 65]]);
  expect(labRow({ models: [model('C', { index: 20, taskCost: 0 })] }, '2026-12-24').cost).toBeNull();
});

test('the cost scale holds every cost and ticks each power of ten', () => {
  const scale = costScale([0.03, 11.56])!;
  expect(scale.ticks).toEqual([0.1, 1, 10]);
  expect([costPlace(0.03, scale) > 0, costPlace(11.56, scale) < 100]).toEqual([true, true]);
  expect(costPlace(1, scale) - costPlace(0.1, scale)).toBeCloseTo(costPlace(10, scale) - costPlace(1, scale), 0);
  expect(costScale([0])).toBeNull();
});

test('marks share one place once, and a quiet month draws nothing', () => {
  expect(tickPath([10.2, 9.8, 50])).toBe('M10 0v8M50 0v8');
  expect(barPath([0, 4, 1], 4)).toBe('M5.5 12v-12M9.5 12v-3');
});
