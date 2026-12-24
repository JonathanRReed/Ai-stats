import { expect, test } from 'bun:test';
import { lineLabels } from './line-labels';

test('a label sits beside the end of its line and moves off a point in its way', () => {
  expect(lineLabels([{ name: 'Alpha', end: { cx: 100, cy: 50 } }], [{ cx: 100, cy: 50 }], 400)).toEqual([{ name: 'Alpha', x: 110, y: 54, anchor: 'start' }]);
  expect(lineLabels([{ name: 'Alpha', end: { cx: 100, cy: 50 } }], [{ cx: 100, cy: 50 }, { cx: 120, cy: 50 }], 400)[0].y).toBe(40);
});
test('labels never overlap, and one with no room is left to the key', () => {
  const lines = ['Alpha', 'Bravo', 'Charlie', 'Delta', 'Echo', 'Foxtrot'].map((name) => ({ name, end: { cx: 100, cy: 50 } }));
  const labels = lineLabels(lines, [{ cx: 100, cy: 50 }], 400);
  expect(labels.length).toBe(5);
  expect(new Set(labels.map(({ x, y }) => `${x},${y}`)).size).toBe(5);
  expect(lineLabels([{ name: 'A very long family name', end: { cx: 60, cy: 50 } }], [], 100)).toEqual([]);
});

test('a label takes the spot over the fewest points, and the first spot when none is better', () => {
  const line = { name: 'Model', end: { cx: 100, cy: 100 } };
  expect(lineLabels([line], [line.end], 400)[0]).toMatchObject({ x: 110, y: 104 });
  const crowd = [{ cx: 120, cy: 100 }, { cx: 130, cy: 102 }];
  expect(lineLabels([line], [line.end], 400, undefined, undefined, crowd)[0]).toMatchObject({ x: 106, y: 90 });
});
