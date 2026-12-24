import { expect, test } from 'bun:test';
import { bestScores, bestSettings, fastestAtEachWait, labKey, placeLabels } from './market-chart';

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
  expect(first).toEqual({ id: 'a', lines: ['Same name'], dx: 12, dy: 4, anchor: 'start' });
  expect(second.id).toBe('b');
  expect([second.dx, second.dy]).not.toEqual([12, 4]);
  expect(placeLabels([{ id: 'c', label: 'Anamefartoolongforthisplot', fx: 0.5, fy: 0.5 }], 120, 90)).toEqual([]);
});

test('a name never starts beside another dot, where it would look like that dot’s own', () => {
  // The room right of `a` ends at `b`, so its name goes left instead of running up to `b`.
  const [first] = placeLabels([{ id: 'a', label: 'Ten chars!', fx: 0.5, fy: 0.5 }, { id: 'b', label: 'B', fx: 0.71, fy: 0.5 }], 400, 300);
  expect(first).toMatchObject({ id: 'a', dx: -12, anchor: 'end' });
});

test('a long name at the edge slides along above its dot instead of being dropped', () => {
  const marks = [{ id: 'a', label: 'A fairly long model name', fx: 0.95, fy: 0.5 }, { id: 'b', label: 'B', fx: 0.5, fy: 0.5 }];
  const [first] = placeLabels(marks, 324, 300);
  const start = 0.95 * 324 + first.dx;
  expect(first).toMatchObject({ id: 'a', dy: -12, anchor: 'start' });
  expect(start).toBeLessThan(0.95 * 324);
  expect(start + first.lines[0].length * 6.5).toBeLessThanOrEqual(324 + 20);
});

test('a name with no room on one line breaks into two, and takes the spot over the fewest points', () => {
  // Three points to its left, one level with it and one either side, leave no single line free.
  const marks = [{ id: 'a', label: 'DeepSeek V4.1 Flash 1214', fx: 0.93, fy: 0.5 }, ...[0.43, 0.5, 0.57].map((fy) => ({ id: `${fy}`, label: 'B', fx: 0.65, fy }))];
  expect(placeLabels(marks, 324, 300)[0].lines).toEqual(['DeepSeek V4.1', 'Flash 1214']);
  expect(placeLabels(marks, 324, 300, [], 1)).toHaveLength(1);
  const alone = [{ id: 'a', label: 'Model', fx: 0.5, fy: 0.5 }];
  expect(placeLabels(alone, 400, 400, [{ fx: 0.55, fy: 0.5 }])[0]).toMatchObject({ dx: -12, dy: 4 });
});

test('each current model is shown once, at its best-scoring setting', () => {
  const at = (family: string, index: number | null, speed: number, provider = 'Lab') => ({ family, provider, index, speed });
  const low = at('A', 40, 90), high = at('A', 60, 50), tieSlow = at('B', 30, 10), tieFast = at('B', 30, 80), old = at('C', null, 500), same = at('A', 20, 5, 'Other lab');
  expect(bestSettings([low, high, tieSlow, tieFast, old, same])).toEqual(new Set([high, tieFast, same]));
});
