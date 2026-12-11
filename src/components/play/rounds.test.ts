import { expect, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { GameData } from '../../lib/daily-game';
import { monthOf } from '../../lib/daily-month';
import { realCandidates, realPoints } from '../../lib/play-pool.fixture';
import { gapLine } from './PairBoard';
import { monthInYear } from './MonthRound';
import PlaceRound from './PlaceRound';

test('pair feedback measures the cost change against the first card', () => {
  const model = (cost: number) => ({ ...realCandidates[0], cost });
  expect(gapLine(model(3), model(2), 'cost')).toBe('$2.00 is 33% lower than $3.00.');
  expect(gapLine(model(2), model(3), 'cost')).toBe('$3.00 is 50% higher than $2.00.');
  expect(gapLine(model(1), model(4), 'cost')).toContain('4.0 times as much');
  expect(gapLine(model(4), model(1), 'cost')).toContain('75% lower');
});

test('year buttons preserve the month and respect partial years', () => {
  const span = { first: monthOf('2023-09-01'), last: monthOf('2025-03-01') };
  expect(monthInYear(span, 2024, span.first)).toBe(monthOf('2024-09-01'));
  expect(monthInYear(span, 2025, span.first)).toBe(span.last);
  expect(monthInYear(span, 2023, span.last)).toBe(span.first);
  expect(monthInYear(span, 2025, null)).toBe(monthOf('2025-02-01'));
});

test('Index shortcuts appear only after the hint and only for earlier releases at the same lab', () => {
  const target = realCandidates[0];
  const earlier = { ...target, family: 'Earlier', key: 'earlier', release: '2025-01-01', index: 42.3 };
  const other = { ...earlier, key: 'other', family: 'Other', provider: 'Other lab' };
  const data: GameData = { axis: 'task-cost', dataDate: null, indexVersion: null, points: realPoints, candidates: [target, earlier, other], placeable: [target.key] };
  const render = (hinted: boolean) => renderToStaticMarkup(createElement(PlaceRound, {
    data, target, title: 'Place the release', locked: null, hinted, fresh: false, takeFocus: false,
    onLock() {}, onHint() {}, onward: { label: 'Next', go() {} },
  }));
  expect(render(false)).not.toContain('play-benchmarks');
  const html = render(true);
  expect(html).toContain('step="0.1"');
  expect(html).toContain('Earlier<strong class="play-num">42.3</strong>');
  expect(html).not.toContain('Other<strong');
});
