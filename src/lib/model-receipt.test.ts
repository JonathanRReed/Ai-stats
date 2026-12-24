import { expect, test } from 'bun:test';
import { receiptLabel, sharedSource } from './model-receipt';

test('a source is shared only when every row has it', () => {
  expect(sharedSource([{ source: 'Artificial Analysis' }, { source: 'Artificial Analysis' }])).toBe('Artificial Analysis');
  expect(sharedSource([{ source: 'Artificial Analysis' }, { source: 'OpenRouter' }])).toBeNull();
  expect(sharedSource([])).toBeNull();
});
test('labels drop what the section header already says', () => {
  expect(receiptLabel('Artificial Analysis Intelligence Index')).toBe('Intelligence');
  expect(receiptLabel('Artificial Analysis Strategy & Ops Index')).toBe('Strategy & Ops');
  expect(receiptLabel('Input price per 1M tokens')).toBe('Input');
  expect(receiptLabel('Blended price per 1M tokens, 3:1 input to output')).toBe('Blended, 3:1');
  expect(receiptLabel('OpenRouter input price per 1M tokens')).toBe('OpenRouter input');
  expect(receiptLabel('Cheapest OpenRouter route, input')).toBe('Cheapest OpenRouter route, input');
  expect(receiptLabel('Output tokens per Index task')).toBe('Output per Index task');
  expect(receiptLabel('Time to first token')).toBe('Time to first token');
});
