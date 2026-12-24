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
test('a crowded end sends the label to the start of its line', () => {
  const path = [{ cx: 100, cy: 100 }, { cx: 200, cy: 100 }], end = path[1];
  const crowd = [...Array(12)].flatMap((_, x) => [...Array(8)].map((_, y) => ({ cx: 120 + x * 12, cy: 60 + y * 12 })));
  expect(lineLabels([{ name: 'Alpha', end, path }], [...path, ...crowd], 400)[0]).toMatchObject({ x: 90, anchor: 'end' });
});
test('inside a crowd the label moves clear and keeps a leader to its line', () => {
  const end = { cx: 200, cy: 200 };
  const crowd = [...Array(9)].flatMap((_, x) => [...Array(7)].map((_, y) => ({ cx: 152 + x * 12, cy: 164 + y * 12 })));
  const [label] = lineLabels([{ name: 'Alpha', end }], [end, ...crowd], 600, 6.8, 400);
  expect(label.leader).toEqual({ x: 200, y: 200 });
  const left = label.anchor === 'start' ? label.x : label.x - 34;
  expect(crowd.some(({ cx, cy }) => cx + 5 > left && cx - 5 < left + 34 && cy + 5 > label.y - 11 && cy - 5 < label.y + 3)).toBe(false);
});
test('a label never sits on another line', () => {
  const across = [{ cx: 0, cy: 52 }, { cx: 400, cy: 52 }];
  const [label] = lineLabels([{ name: 'Alpha', end: { cx: 100, cy: 48 } }], [], 400, 6.8, undefined, [across]);
  expect(label.y).toBeLessThan(48);
});
