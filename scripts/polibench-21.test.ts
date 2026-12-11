import { expect, test } from 'bun:test';
import study from '../public/data/polibench-2-1.json';

test('PoliBench 2.1 covers every model and question once across both orders', () => {
  expect(study.version).toBe('2.1');
  expect(study.models).toBe(81);
  expect(new Set(study.questions.map(q => q.id)).size).toBe(160);
  expect(study.questions.length).toBe(160);
  expect(new Set(study.questions.map(q => q.axis)).size).toBe(8);
  for (const { counts } of study.questions) {
    expect(Object.values(counts).reduce((sum, n) => sum + n, 0)).toBe(study.models);
  }
  expect(study.questions.find(q => q.id === 'ECO-C48')?.counts).toEqual({ neg: 22, pos: 23, order: 34, missing: 2 });
  expect(study.questions.reduce((sum, q) => sum + q.counts.missing, 0)).toBe(301);
});
