import { expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { packUsageSnapshot } from '../../lib/openrouter-usage';
import OpenRouterUsage from '../OpenRouterUsage';
import MarketScatter from './MarketScatter';
import { gapText } from './route-gap';

test('route gaps distinguish discounts, premiums, ties and missing prices', () => {
  expect(gapText(0.125)).toBe('12.5% below list');
  expect(gapText(-0.25)).toBe('25% above list');
  expect(gapText(0.00001)).toBe('<0.1% below list');
  expect(gapText(0)).toBe('At list price');
  expect(gapText(null)).toBe('Gap unavailable');
});

test('the model picker includes overlapping points and excludes invalid log coordinates', () => {
  const points = ['Zulu', 'Alpha', 'Zero'].map(label => ({
    label, id: label, family: 'Family', provider: 'Lab', x: label === 'Zero' ? 0 : 1, y: 2,
    source: 'Source', sourceUrl: '/source', path: '/model', facts: [],
  }));
  const html = renderToStaticMarkup(<MarketScatter points={points} xLabel="Cost" yLabel="Speed" logX logY label="Market" />);
  expect(html.match(/tabindex="0"/gi)).toHaveLength(1);
  expect(html).toContain('<option value="Alpha">Alpha</option><option value="Zulu">Zulu</option>');
  expect(html).not.toContain('value="Zero"');
});

test('daily usage starts on the last date with one tab stop and preserves gaps', () => {
  const packed = packUsageSnapshot({
    schemaVersion: 1, asOf: '2026-10-04', startDate: '2026-10-01', endDate: '2026-10-03',
    period: 'day', filters: {}, estimated: false, missingDays: ['2026-10-02'],
    sourceUrl: 'https://openrouter.ai/rankings', licenseUrl: '/license',
    rows: ['2026-10-01', '2026-10-03'].map(date => ({ date, modelPermaslug: 'lab/a', totalTokens: '123' })),
  });
  const html = renderToStaticMarkup(<OpenRouterUsage packed={packed} />);
  expect(html.match(/<g role="button" tabindex="0"/gi)).toHaveLength(1);
  expect(html).toContain('2026-10-02: No data');
  expect(html).toContain('aria-label="Next day" disabled=""');
  expect(html).toContain('aria-label="Plot lab/a"');
  expect(html).toContain('https://openrouter.ai/rankings');
});
