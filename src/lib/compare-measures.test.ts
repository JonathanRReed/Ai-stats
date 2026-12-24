import { expect, test } from 'bun:test';
import {
  advantage, answerWait, benchmarkMeasure, changeText, columnBar, columnScale, duelRow, DUEL_MEASURES, leadOf, leadText, measureValues, ratioScale, RIVAL_MEASURES, tradeOff,
} from './compare-measures';

const [index, cost, seconds, speed] = RIVAL_MEASURES;

test('a recorded cost, time or speed of zero is missing, and a price of zero is a price', () => {
  const values = measureValues({ intelligence: 6, aaTaskCost: 0, aaTaskSeconds: 0, outputSpeed: 0, priceInput: 0, priceOutput: null, priceBlended: Number.NaN });
  expect(values).toEqual({ index: 6, cost: null, seconds: null, speed: null, input: 0, output: null, price: null });
});

test('a missing value never makes a difference, and neither does a ratio against zero', () => {
  for (const [a, b] of [[null, 5], [5, null], [null, null], [undefined, 5]] as const) {
    expect(advantage(cost, a, b)).toBeNull();
    expect(changeText(cost, a, b)).toBeNull();
    expect(leadOf(index, a, b)).toBeNull();
  }
  expect(changeText(DUEL_MEASURES[4], 0, 3)).toBeNull();
  expect(changeText(DUEL_MEASURES[4], 0, 0)).toBe('same');
  expect(duelRow(cost, null, 8.06, 10)).toEqual({ a: null, b: '$8.06', side: null, text: null, share: 0 });
});

test('changes read from the reference: signed below double, times from there', () => {
  expect(changeText(index, 62, 65)).toBe('−3');
  expect(changeText(index, 65, 62)).toBe('+3');
  expect(changeText(index, 61.04, 61)).toBe('same');
  expect(changeText(cost, 32.63, 11.56)).toBe('2.8×');
  expect(changeText(cost, 8.06, 11.56)).toBe('−30%');
  expect(changeText(cost, 0.0882, 11.56)).toBe('−99.2%');
  expect(changeText(cost, 0.0001, 11.56)).toBe('−99.9%');
  expect(changeText(speed, 128.5, 128)).toBe('+0.4%');
  expect(changeText(cost, 11.56, 0.0882)).toBe('131×');
});

test('better is higher for scores and speed, lower for cost and time', () => {
  expect(advantage(index, 62, 65)!).toBeLessThan(0);
  expect(advantage(speed, 200, 100)!).toBeGreaterThan(0);
  expect(advantage(cost, 200, 100)!).toBeLessThan(0);
  expect(advantage(seconds, 50, 100)!).toBeGreaterThan(0);
  expect(advantage(seconds, 50, 50)).toBe(0);
});

test('a lead names the better side in words', () => {
  const words = (measure: Parameters<typeof leadOf>[0], a: number, b: number) => { const lead = leadOf(measure, a, b)!; return [lead.side, leadText(measure, lead)]; };
  expect(words(index, 62, 61)).toEqual(['a', '+1 point']);
  expect(words(index, 65, 36)).toEqual(['a', '+29 points']);
  expect(words(cost, 32.63, 8.06)).toEqual(['b', '4× cheaper']);
  expect(words(cost, 10, 7)).toEqual(['b', '30% cheaper']);
  expect(words(speed, 115, 100)).toEqual(['a', '15% faster']);
  expect(words(speed, 100, 100)).toEqual([null, 'same']);
  expect(words(benchmarkMeasure('gpqa', 'GPQA', 'percent'), 81, 78.5)).toEqual(['a', '+2.5 points']);
});

test('the trade says what each side does better, and names what is missing', () => {
  const fable = { index: 62, cost: 32.63, seconds: 3068 }, astra = { index: 61, cost: 8.06, seconds: 1036 };
  expect(tradeOff(fable, astra)).toEqual([
    { side: 'a', text: 'scores 1 point higher.' }, { side: 'b', text: 'costs 4× less per task and finishes a task 3× sooner.' },
  ]);
  // The higher score leads, whichever side of the page it is on.
  expect(tradeOff(astra, fable)[0]).toEqual({ side: 'b', text: 'scores 1 point higher.' });
  expect(tradeOff({ ...astra, index: 62 }, fable)).toEqual([
    { side: null, text: 'Same AA Index.' }, { side: 'a', text: 'costs 4× less per task and finishes a task 3× sooner.' },
  ]);
  expect(tradeOff(fable, { index: 46, cost: null, seconds: null })).toEqual([
    { side: 'a', text: 'scores 16 points higher.' }, { side: 'b', text: 'has no recorded cost per task or time per task.' },
  ]);
});

test('bars share one line, and the longest on each side reaches the edge', () => {
  const scale = columnScale([-3, 1, null, 0]);
  expect(scale).toEqual({ axis: 0.75, span: 4 });
  expect(columnBar(-3, scale)).toEqual({ left: 0, width: 0.75 });
  expect(columnBar(1, scale)).toEqual({ left: 0.75, width: 0.25 });
  expect(columnBar(null, scale)).toBeNull();
  expect(columnBar(0, scale)).toBeNull();
  expect(columnScale([null]).span).toBe(0);
  expect(ratioScale([2, 3])).toBe(10);
  expect(duelRow(cost, 131, 1, ratioScale([131])).share).toBe(1);
});

test('waits are compared on the first word of the answer, never on the first token', () => {
  const speed = (first: number | null, answer: number | null) => [
    { key: 'median_time_to_first_token_seconds', value: first }, { key: 'median_time_to_first_answer_token', value: answer },
  ];
  const measure = DUEL_MEASURES.find(({ key }) => key === 'answer')!;
  const opus = answerWait(speed(150.58, 150.58)), deepSeek = answerWait(speed(0.95, 32.41));
  expect([opus, deepSeek]).toEqual([150.58, 32.41]);
  expect(duelRow(measure, opus, deepSeek, 10)).toMatchObject({ a: '2.5 min', b: '32 s', side: 'b', text: '4.6× quicker' });
  // With only a first token known there is no wait and no ratio.
  expect(answerWait(speed(0.95, null))).toBeNull();
  expect(answerWait(speed(0.95, 0))).toBeNull();
  expect(duelRow(measure, opus, answerWait(speed(0.95, null)), 10)).toMatchObject({ b: null, side: null, text: null });
});
