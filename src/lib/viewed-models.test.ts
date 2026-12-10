import { expect, test } from 'bun:test';
import { addViewedModel, parseViewedModels, VIEWED_MODELS_MAX } from './viewed-models';

test('newest first, no repeats, capped', () => {
  let list: string[] = [];
  for (const n of [1, 2, 3, 2, 4, 5, 6]) list = addViewedModel(list, `/models/${n}`);
  expect(list).toEqual(['/models/6', '/models/5', '/models/4', '/models/2', '/models/3']);
  expect(list).toHaveLength(VIEWED_MODELS_MAX);
});
test('broken or foreign storage reads as empty', () => {
  expect(parseViewedModels(null)).toEqual([]);
  expect(parseViewedModels('{')).toEqual([]);
  expect(parseViewedModels('{"a":1}')).toEqual([]);
  expect(parseViewedModels('["https://evil.example","/models/a",3]')).toEqual(['/models/a']);
});
