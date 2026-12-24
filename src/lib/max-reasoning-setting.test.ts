import { expect, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import OverviewExplorer from '../components/compare/OverviewExplorer';
import { MAX_BOOT } from './max-reasoning-setting';
import { buildOverviewInitial } from './overview-series';

const boot = (search: string, saved: string | null) => {
  const store = new Map(saved === null ? [] : [['ai-stats:max-reasoning', saved]]), dataset: { max?: string } = {};
  let press: (event: unknown) => void = () => {}, address = '', told = 0;
  const toggles = [{ pressed: '', setAttribute(_: string, value: string) { this.pressed = value; } }];
  const document = { documentElement: { dataset }, addEventListener: (_: string, run: typeof press) => { press = run; },
    querySelectorAll: (selector: string) => selector === '[data-max-toggle]' ? toggles : [] };
  new Function('location', 'document', 'localStorage', 'history', 'dispatchEvent', MAX_BOOT)(
    { search, href: `https://example.com/${search}` }, document,
    { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => { store.set(key, value); } },
    { state: null, replaceState: (_: unknown, __: string, url: URL) => { address = url.search; } }, () => { told += 1; });
  const click = (live = false) => press({ target: { closest: () => live ? null : { offsetParent: {} } } });
  return { click, read: () => ({ max: dataset.max, saved: store.get('ai-stats:max-reasoning'), address, pressed: toggles[0].pressed, told }) };
};

test('the choice is on the page before the first paint, and the address wins over the saved one', () => {
  expect(['', '?max=1', '?max=0'].map((search) => [null, '1'].map((saved) => boot(search, saved).read().max))).toEqual([[undefined, '1'], ['1', '1'], [undefined, undefined]]);
});
test('a press works before any other script, and leaves a running button to its own', () => {
  const page = boot('?chart=price', null);
  page.click();
  expect(page.read()).toEqual({ max: '1', saved: '1', address: '?chart=price&max=1', pressed: 'true', told: 1 });
  page.click(true);
  expect(page.read().told).toBe(1);
  page.click();
  expect(page.read()).toEqual({ max: undefined, saved: '0', address: '?chart=price&max=0', pressed: 'false', told: 2 });
});
test('Home draws its chart both ways, and each button says what its chart shows', () => {
  const row = (reasoning: string, intelligence: number) => ({ id: reasoning, name: `Alpha (${reasoning})`, family: 'Alpha', provider: 'Lab', source: 'aa' as const, sourceModelId: reasoning,
    current: true, reasoning, intelligence, aaTaskCost: intelligence / 10, priceBlended: 2, indexVersion: '4.3', performancePrompt: 'long' });
  const initial = buildOverviewInitial([row('high', 50), row('max', 60)], 'task-cost');
  const draw = (still: boolean) => renderToStaticMarkup(createElement(OverviewExplorer, { initial, catalogUrl: '/test.json', still }));
  const read = (html: string) => [html.match(/aria-pressed="(\w+)"[^>]*><span class="max-toggle-label"/)?.[1], html.match(/Exact data, (?:<!-- -->)?(\d+)/)?.[1]];
  expect([read(draw(false)), read(draw(true))]).toEqual([['false', '1'], ['true', '2']]);
});
