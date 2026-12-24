import { expect, test } from 'bun:test';
import { bestScores, fastestAtEachWait, labKey, placeLabels } from './market-chart';

const many = (provider: string, count: number) => Array.from({ length: count }, () => ({ provider }));

test('the key names the biggest labs with a hue of their own and leaves the rest together', () => {
  // DeepSeek and Alibaba share a hue on this site, so the bigger one keeps it here.
  const { labs, others } = labKey([...many('Alibaba', 30), ...many('DeepSeek', 20), ...many('OpenAI', 40), ...many('Cohere', 4)]);
  expect(labs.map(({ lab, count }) => [lab, count])).toEqual([['OpenAI', 40], ['Alibaba', 30]]);
  expect(others).toEqual([{ lab: 'DeepSeek', count: 20 }, { lab: 'Cohere', count: 4 }]);
  expect(new Set(labs.map(({ color }) => color)).size).toBe(2);
});

test('the fastest at each wait drops every model that is both slower and later', () => {
  const at = (x: number, y: number) => ({ x, y });
  expect(fastestAtEachWait([at(5, 100), at(1, 50), at(2, 40), at(1, 30), at(3, 100), at(9, 300)])).toEqual([at(1, 50), at(3, 100), at(9, 300)]);
  expect(fastestAtEachWait([])).toEqual([]);
});

test('each lab gives its best recorded score, and a lab with none gives nothing', () => {
  const row = (provider: string, index: number | null, y: number) => ({ provider, index, y });
  const points = [row('A', 50, 10), row('A', 60, 10), row('A', 60, 20), row('B', null, 90), row('C', 70, 5)];
  expect(bestScores(points, ['A', 'B', 'C'])).toEqual([row('C', 70, 5), row('A', 60, 20)]);
});

test('labels are offsets from their own points, and earlier names win the room', () => {
  const marks = [{ id: 'a', label: 'Same name', fx: 0.5, fy: 0.5 }, { id: 'b', label: 'Same name', fx: 0.5, fy: 0.51 }];
  const [first, second] = placeLabels(marks, 400, 300);
  expect(first).toEqual({ id: 'a', name: 'Same name', dx: 12, dy: 4, anchor: 'start' });
  expect(second.id).toBe('b');
  expect([second.dx, second.dy]).not.toEqual([12, 4]);
  expect(placeLabels([{ id: 'c', label: 'A name far too long for this plot', fx: 0.5, fy: 0.5 }], 120, 90)).toEqual([]);
});
