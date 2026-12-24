import { expect, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import OverviewExplorer from '../components/compare/OverviewExplorer';
import { MAX_BOOT } from './max-reasoning-setting';
import { buildOverviewInitial } from './overview-series';

const ROWS = ['none', 'low', 'medium', 'high', 'xhigh', 'max', 'unknown'];
/** The page's two controls in plain HTML, run by MAX_BOOT. This page has no Minimal level. */
const boot = (search: string, saved: { max?: string; off?: string } = {}) => {
  const store = new Map(Object.entries({ 'ai-stats:max-reasoning': saved.max, 'ai-stats:levels-off': saved.off }).filter(([, value]) => value !== undefined) as [string, string][]);
  const dataset: { max?: string; off?: string } = {}, heard: Record<string, (event: unknown) => void> = {}, location = { search, href: `https://example.com/${search}` };
  let told = 0;
  const toggle = { pressed: '', setAttribute(_: string, value: string) { this.pressed = value; }, offsetParent: {} };
  const boxes = ROWS.map((value) => ({ value, checked: value !== 'max', closest: () => menu })), label = { textContent: '' }, back = { idle: '', setAttribute(_: string, value: string) { this.idle = value; } };
  const menu = { boxes, querySelector: (selector: string) => selector === '[data-levels-off]' ? label : back };
  const document = { documentElement: { dataset }, addEventListener: (name: string, run: (event: unknown) => void) => { heard[name] = run; },
    querySelectorAll: (selector: string) => selector === '[data-max-toggle]' ? [toggle] : selector === '[data-levels]' ? [menu] : [] };
  const listen = (name: string, run: (event: unknown) => void) => { heard[name] = run; };
  Object.assign(menu, { querySelectorAll: () => boxes });
  new Function('location', 'document', 'localStorage', 'history', 'dispatchEvent', 'addEventListener', MAX_BOOT)(location, document,
    { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => { store.set(key, value); }, removeItem: (key: string) => { store.delete(key); } },
    { state: null, replaceState: (_: unknown, __: string, url: URL) => { location.search = url.search; location.href = url.href; } },
    (event: Event) => { if (event.type === 'ai-stats:max-reasoning') told += 1; heard[event.type]?.(event); }, listen);
  heard['ai-stats:levels-drawn']({});
  const press = (part: string, live = false) => heard.click({ target: { closest: (selector: string) => selector.includes(part) && !live ? toggle : null } });
  return {
    max: (live = false) => press('.max-toggle', live), back: () => press('[data-levels-default]'),
    tick: (row: string) => { const box = boxes.find(({ value }) => value === row)!; box.checked = !box.checked; heard.change({ target: box }); },
    go: (to: string) => { location.search = to; location.href = `https://example.com/${to}`; heard.popstate({}); },
    shown: () => [dataset.max, dataset.off], saved: () => [store.get('ai-stats:max-reasoning'), store.get('ai-stats:levels-off')], address: () => location.search,
    ticked: () => boxes.filter(({ checked }) => checked).map(({ value }) => value).join(' '), label: () => label.textContent, pressed: () => toggle.pressed, told: () => told, idle: () => back.idle,
  };
};
const ALL_BUT_MAX = 'none low medium high xhigh unknown';

test('the choice is on the page before the first paint, and the address wins over the saved one', () => {
  expect(['', '?max=1', '?max=0'].map((search) => [undefined, '1'].map((max) => boot(search, { max }).shown()[0]))).toEqual([[undefined, '1'], ['1', '1'], [undefined, undefined]]);
  expect(boot('', { off: 'low none' }).shown()).toEqual([undefined, 'none low']);
  // An old link knew only Max, so it opens with every other level on, whatever this visitor saved. Neither is saved.
  const old = boot('?max=1', { max: '0', off: 'low' });
  expect([old.shown(), old.saved()]).toEqual([['1', undefined], ['0', 'low']]);
  expect(boot('?off=high+low', { max: '1' }).shown()).toEqual([undefined, 'low high']);
});
test('a link or a saved value holds only levels this site knows', () => {
  const odd = boot('?off=low+"><script>+max+low+zzz', { max: '1' });
  expect(odd.shown()).toEqual([undefined, 'low']);
  expect(boot('?off=zzz&max=2', { max: '1', off: 'nonsense high' }).shown()).toEqual(['1', 'high']);
});
test('a press works before any other script, and leaves a running button to its own', () => {
  const page = boot('?chart=price');
  page.max();
  expect([page.shown(), page.saved(), page.address(), page.pressed(), page.told()]).toEqual([['1', undefined], ['1', undefined], '?chart=price&max=1', 'true', 1]);
  page.max(true);
  expect(page.told()).toBe(1);
  page.max();
  expect([page.shown(), page.saved(), page.address(), page.pressed(), page.told()]).toEqual([[undefined, undefined], ['0', undefined], '?chart=price&max=0', 'false', 2]);
});
test('the Max button and the Max row are one switch', () => {
  const page = boot('');
  expect([page.ticked(), page.label(), page.idle()]).toEqual([ALL_BUT_MAX, ', 1 off', 'true']);
  page.tick('max');
  expect([page.pressed(), page.ticked(), page.label(), page.address(), page.idle()]).toEqual(['true', ROWS.join(' '), '', '?max=1', 'false']);
  page.max();
  expect([page.pressed(), page.ticked()]).toEqual(['false', ALL_BUT_MAX]);
});
test('a level goes off, into the link and into the next visit, and one press brings the default back', () => {
  const page = boot('');
  page.tick('low'); page.tick('none');
  expect([page.shown(), page.saved(), page.address(), page.label()]).toEqual([[undefined, 'none low'], [undefined, 'none low'], '?max=0&off=none+low', ', 3 off']);
  expect(boot(page.address()).shown()).toEqual(page.shown());
  expect(boot('', { off: page.saved()[1] }).shown()).toEqual(page.shown());
  page.max();
  expect([page.shown(), page.address()]).toEqual([['1', 'none low'], '?max=1&off=none+low']);
  page.back();
  expect([page.shown(), page.saved(), page.address(), page.ticked()]).toEqual([[undefined, undefined], ['0', undefined], '?max=0', ALL_BUT_MAX]);
});
test('a level this page has no row for keeps its state, except when everything was off', () => {
  const page = boot('', { off: 'minimal' });
  page.tick('low');
  expect(page.shown()[1]).toBe('minimal low');
  const empty = boot('');
  for (const row of ALL_BUT_MAX.split(' ')) empty.tick(row);
  expect(empty.shown()).toEqual([undefined, 'none minimal low medium high xhigh unknown']);
  empty.tick('high');
  expect(empty.shown()[1]).toBe('none low medium xhigh unknown');
});
test('Back and Forward follow the address, and only one that says something', () => {
  const page = boot('?max=1&off=low');
  page.go('?max=0');
  expect([page.shown(), page.told()]).toEqual([[undefined, undefined], 1]);
  page.go('?chart=price');
  expect(page.told()).toBe(1);
});
test('Home draws its chart both ways, and each button says what its chart shows', () => {
  const row = (reasoning: string, intelligence: number) => ({ id: reasoning, name: `Alpha (${reasoning})`, family: 'Alpha', provider: 'Lab', source: 'aa' as const, sourceModelId: reasoning,
    current: true, reasoning, intelligence, aaTaskCost: intelligence / 10, priceBlended: 2, indexVersion: '4.3', performancePrompt: 'long' });
  const initial = buildOverviewInitial([row('high', 50), row('max', 60)], 'task-cost');
  const draw = (still: boolean) => renderToStaticMarkup(createElement(OverviewExplorer, { initial, catalogUrl: '/test.json', still }));
  const read = (html: string) => [html.match(/aria-pressed="(\w+)"[^>]*><span class="max-toggle-label"/)?.[1], html.match(/Exact data, (?:<!-- -->)?(\d+)/)?.[1]];
  expect([read(draw(false)), read(draw(true))]).toEqual([['false', '1'], ['true', '2']]);
});
