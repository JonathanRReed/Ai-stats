import { expect, test } from 'bun:test';
import { bestScores, fastestAtEachWait, labKey, marketSearch, placeLabels, plotSizes, standing, standingLevels, type PlacedLabel } from './market-chart';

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
  const marks = [{ id: 'a', label: 'Same name', fx: 0.5, fy: 0.5 }, { id: 'b', label: 'Same name', fx: 0.5, fy: 0.56 }];
  const [first, second] = placeLabels(marks, [[400, 300]]);
  expect(first).toEqual({ id: 'a', lines: ['Same name'], dx: 12, dy: 4, anchor: 'start' });
  expect(second).toMatchObject({ id: 'b', dx: 12, dy: 4 });
  expect(placeLabels(marks, [[400, 300]], { most: 1 })).toHaveLength(1);
  expect(placeLabels([{ id: 'c', label: 'Anamefartoolongforthisplot', fx: 0.5, fy: 0.5 }], [[120, 90]])).toEqual([]);
});

test('a name moves off another dot or the line, and is left out when no place is clean', () => {
  const marks = [{ id: 'a', label: 'Model', fx: 0.5, fy: 0.5 }];
  expect(placeLabels(marks, [[400, 400]], { all: [{ fx: 0.55, fy: 0.5 }] })[0]).toMatchObject({ dx: -12, dy: 4 });
  expect(placeLabels(marks, [[400, 400]], { line: [{ fx: 0.5, fy: 0.5 }, { fx: 1, fy: 0.5 }] })[0]).toMatchObject({ dx: -12, dy: 4 });
  const ring = Array.from({ length: 12 }, (_, i) => ({ fx: 0.5 + 0.04 * Math.cos(i * Math.PI / 6), fy: 0.5 + 0.04 * Math.sin(i * Math.PI / 6) }));
  expect(placeLabels(marks, [[400, 400]], { all: ring })).toEqual([]);
});

test('a long name at the edge slides along above its dot instead of being dropped', () => {
  const [first] = placeLabels([{ id: 'a', label: 'A fairly long model name', fx: 0.95, fy: 0.5 }], [[324, 300]], { all: [{ fx: 0.5, fy: 0.5 }] });
  const start = 0.95 * 324 + first.dx;
  expect(first).toMatchObject({ id: 'a', dy: -12, anchor: 'start' });
  expect(start).toBeLessThan(0.95 * 324);
  expect(start + first.lines[0].length * 6.5).toBeLessThanOrEqual(324 + 20);
});

test('a name with no room on one line breaks into two', () => {
  const all = [0.43, 0.5, 0.57].map((fy) => ({ fx: 0.6, fy }));
  expect(placeLabels([{ id: 'a', label: 'DeepSeek V4.1 Flash 1214', fx: 0.93, fy: 0.5 }], [[324, 300]], { all })[0].lines).toEqual(['DeepSeek V4.1', 'Flash 1214']);
});

test('on a crowded chart every name is nearest its own dot, off every other dot and off the line, at any width', () => {
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (const count of [30, 45, 436]) {
    const marks = Array.from({ length: count }, (_, i) => ({ id: `${i}`, label: ['GLM-5.4', 'Claude Opus 5.6', 'DeepSeek V4.1 Flash 1214'][i % 3], fx: random(), fy: random() }));
    const line = [{ fx: 0.1, fy: 0.4 }, { fx: 0.5, fy: 0.4 }, { fx: 0.5, fy: 0.1 }, { fx: 1, fy: 0.1 }];
    const labels: PlacedLabel[] = placeLabels(marks, plotSizes(254, 534, 300), { line });
    if (count < 100) expect(labels.length).toBeGreaterThan(5);
    for (const width of [254, 271, 312, 390, 450, 534]) {
      const drawn = labels.map((label) => {
        const own = marks.find(({ id }) => id === label.id)!, size = Math.max(...label.lines.map((text) => text.length)) * 6.5;
        const x1 = own.fx * width + label.dx - (label.anchor === 'end' ? size : 0), top = own.fy * 300 + label.dy - 11;
        return { id: label.id, x1, x2: x1 + size, y1: top, y2: top + label.lines.length * 14 };
      });
      for (const name of drawn) {
        const away = (x: number, y: number) => Math.hypot(Math.max(name.x1 - x, 0, x - name.x2), Math.max(name.y1 - y, 0, y - name.y2));
        const nearest = marks.reduce((best, mark) => away(mark.fx * width, mark.fy * 300) < away(best.fx * width, best.fy * 300) ? mark : best);
        expect(nearest.id).toBe(name.id);
        const [own, next] = marks.map((mark) => away(mark.fx * width, mark.fy * 300)).sort((a, b) => a - b);
        expect(next - own).toBeGreaterThan(2);
        expect(drawn.filter((other) => name.x1 < other.x2 && name.x2 > other.x1 && name.y1 < other.y2 && name.y2 > other.y1)).toHaveLength(1);
        for (const [i, to] of line.slice(1).entries()) {
          const crosses = name.x1 < Math.max(to.fx, line[i].fx) * width && name.x2 > Math.min(to.fx, line[i].fx) * width && name.y1 < Math.max(to.fy, line[i].fy) * 300 + 1 && name.y2 > Math.min(to.fy, line[i].fy) * 300 - 1;
          expect(crosses).toBe(false);
        }
      }
    }
  }
});

type Row = { family: string; provider: string; index: number | null; speed: number; reasoning?: string; cost?: number };
const levels = (rows: Row[]) => standingLevels(rows, ({ provider, family, index, cost, reasoning, speed }) => ({ model: `${provider}|${family}`, score: index, cost, level: reasoning, speed }));
const shownAt = (rows: Row[], off: string[]) => standing([...levels(rows)].map(([row, level]) => ({ ...row, model: row.family, level })), off).map(({ family, provider, index, speed }) => [family, provider, index, speed]);
const TOP = ['max', 'persistent'];

test('each current model is shown once, at its best level', () => {
  const at = (family: string, index: number | null, speed: number, provider = 'Lab'): Row => ({ family, provider, index, speed });
  const rows = [at('A', 40, 90), at('A', 60, 50), at('B', 30, 10), at('B', 30, 80), at('C', null, 500), at('A', 20, 5, 'Other lab')];
  expect(shownAt(rows, TOP)).toEqual([['A', 'Lab', 60, 50], ['B', 'Lab', 30, 80], ['A', 'Other lab', 20, 5]]);
});

test('Market shows the level Home shows: below Max by default, and the best one with "Max reasoning" on', () => {
  const at = (family: string, reasoning: string, index: number, speed: number): Row => ({ family, provider: 'Lab', index, speed, reasoning });
  const rows = [at('A', 'low', 59, 1), at('A', 'xhigh', 62, 2), at('A', 'max', 65, 3), at('A', 'persistent', 66, 4),
    at('Only Max', 'max', 50, 5), at('Lower is best', 'high', 40, 6), at('Lower is best', 'max', 39, 7)];
  const pick = (off: string[]) => shownAt(rows, off).map(([, , index]) => index);
  expect(pick(TOP)).toEqual([62, 50, 40]);
  expect(pick([])).toEqual([66, 50, 40]);
  expect(pick(['persistent'])).toEqual([65, 50, 40]);
  // A level that can never stand for its model is not sent along.
  expect([...levels(rows).keys()].map(({ index }) => index)).toEqual([66, 65, 62, 50, 40]);
});

test('two levels with the same Index are shown at the cheaper one, or the lower one when no cost is recorded', () => {
  const at = (reasoning: string, speed: number): Row => ({ family: 'GPT-6.3 Astra', provider: 'OpenAI', index: 61, speed, reasoning });
  const max = at('max', 50), persistent = at('persistent', 51);
  expect([...levels([persistent, max]).keys()]).toEqual([max]);
  const cheaper = { ...persistent, cost: 5 }, dearer = { ...max, cost: 9 };
  expect([...levels([dearer, cheaper]).keys()]).toEqual([cheaper]);
});

test('a press changes only what it is about in the address both charts share', () => {
  const view = (lab: string | null, every = false) => ({ lab, every });
  // A lab from the first chart stays when the second shows all records, or current models again.
  expect(marketSearch('?lab=Anthropic', view(null), view(null, true))).toBe('lab=Anthropic&records=all');
  expect(marketSearch('?lab=Anthropic&records=all', view(null, true), view(null))).toBe('lab=Anthropic');
  // The first chart has no such buttons, so its labs leave the records alone.
  expect(marketSearch('?records=all', view(null), view('Google'))).toBe('records=all&lab=Google');
  expect(marketSearch('?lab=Google&records=all', view('Google'), view(null))).toBe('records=all');
  // A chart lets go of its own lab only.
  expect(marketSearch('?lab=Anthropic&records=all', view('Cohere', true), view(null))).toBe('lab=Anthropic');
  // "Cohere" alone opened every record. The next lab may have current models, and the chart still shows every record.
  expect(marketSearch('?lab=Cohere', view('Cohere', true), view('Google', true))).toBe('lab=Google&records=all');
  expect(marketSearch('?utm=x', view(null), view(null))).toBe('utm=x');
});
