import { expect, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import OverviewExplorer from '../components/compare/OverviewExplorer';
import { MAX_BOOT } from './max-reasoning-setting';
import { buildOverviewInitial } from './overview-series';

const ROWS = ['none', 'low', 'medium', 'high', 'xhigh', 'max', 'persistent', 'unknown'];
const TOP = ['max', 'persistent'];
/** The page's two controls in plain HTML, run by MAX_BOOT. This page has no Minimal level. */
const boot = (search: string, saved: { max?: string; off?: string } = {}, rows = ROWS) => {
  const store = new Map(Object.entries({ 'ai-stats:max-reasoning': saved.max, 'ai-stats:levels-off': saved.off }).filter(([, value]) => value !== undefined) as [string, string][]);
  const dataset: { max?: string; off?: string } = {}, heard: Record<string, (event: unknown) => void> = {}, location = { search, href: `https://example.com/${search}` };
  let told = 0;
  const toggle = { pressed: '', setAttribute(_: string, value: string) { this.pressed = value; }, offsetParent: {} };
  const boxes = rows.map((value) => ({ value, checked: !TOP.includes(value), closest: () => menu })), label = { textContent: '' }, back = { idle: '', setAttribute(_: string, value: string) { this.idle = value; } };
  const menu = { boxes, querySelector: (selector: string) => selector === '[data-levels-off]' ? label : back };
  const document = { documentElement: { dataset }, addEventListener: (name: string, run: (event: unknown) => void) => { heard[name] = run; },
    querySelectorAll: (selector: string) => selector === '[data-max-toggle]' ? [toggle] : selector === '[data-levels]' ? [menu] : selector === '[data-levels] input' ? boxes : [] };
  const listen = (name: string, run: (event: unknown) => void) => { heard[name] = run; };
  Object.assign(menu, { querySelectorAll: () => boxes });
  new Function('window', 'location', 'document', 'localStorage', 'history', 'dispatchEvent', 'addEventListener', MAX_BOOT)({}, location, document,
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
test('the Max button turns Max and Persistent on and off together, and is half on for one of them', () => {
  const page = boot('');
  expect([page.ticked(), page.label(), page.idle(), page.pressed()]).toEqual([ALL_BUT_MAX, '', 'true', 'false']);
  page.tick('max');
  expect([page.pressed(), page.label(), page.address(), page.idle(), page.saved()]).toEqual(['mixed', ', 1 off', '?max=1&off=persistent', 'false', ['1', 'persistent']]);
  page.max();
  expect([page.pressed(), page.ticked(), page.label(), page.address(), page.saved()]).toEqual(['true', ROWS.join(' '), ', all on', '?max=1', ['1', undefined]]);
  page.max();
  expect([page.pressed(), page.ticked(), page.label(), page.address()]).toEqual(['false', ALL_BUT_MAX, '', '?max=0']);
});
test('a link that differs only in Persistent survives a reload, a visit and an old reader', () => {
  for (const [row, search] of [['max', '?max=1&off=persistent'], ['persistent', '?max=1&off=max']]) {
    const page = boot('');
    page.tick(row);
    expect(page.address()).toBe(search);
    expect(boot(search, { max: '0', off: 'low' }).ticked()).toBe(page.ticked());
    expect(boot('', { max: page.saved()[0], off: page.saved()[1] }).ticked()).toBe(page.ticked());
  }
  // Both named is both off, however the link says it.
  expect(boot('?max=1&off=max+persistent').pressed()).toBe('false');
  expect(boot('?max=0&off=persistent').shown()).toEqual([undefined, undefined]);
});
test('where a page has only a Max row, it moves Persistent with it', () => {
  const page = boot('', {}, ['low', 'max', 'unknown']);
  page.tick('max');
  expect([page.pressed(), page.shown()]).toEqual(['true', ['1', undefined]]);
  page.tick('low');
  expect(page.shown()).toEqual(['1', 'low']);
  page.tick('max');
  expect([page.pressed(), page.shown()]).toEqual(['false', [undefined, 'low']]);
});
test('a press saves only the part it changes', () => {
  const page = boot('?max=0', { max: '1', off: 'persistent' });
  page.tick('low');
  expect(page.saved()).toEqual(['1', 'low persistent']);
  const other = boot('?max=0', { max: '0', off: 'low' });
  other.max();
  expect(other.saved()).toEqual(['1', 'low']);
});
test('a press on a page opened from a link saves that level alone, and leaves the other saved ones', () => {
  const page = boot('?max=0&off=none', { max: '1', off: 'low' });
  page.tick('medium');
  expect([page.shown()[1], page.saved()]).toEqual(['none medium', ['1', 'low medium']]);
  page.tick('none');
  expect(page.saved()).toEqual(['1', 'low medium']);
});
test('a level goes off, into the link and into the next visit, and one press brings the default back', () => {
  const page = boot('');
  page.tick('low'); page.tick('none');
  expect([page.shown(), page.saved(), page.address(), page.label()]).toEqual([[undefined, 'none low'], [undefined, 'none low'], '?max=0&off=none+low', ', 4 off']);
  expect(boot(page.address()).shown()).toEqual(page.shown());
  expect(boot('', { off: page.saved()[1] }).shown()).toEqual(page.shown());
  page.max();
  expect([page.shown(), page.address()]).toEqual([['1', 'none low'], '?max=1&off=none+low']);
  page.back();
  expect([page.shown(), page.saved(), page.address(), page.ticked(), page.label()]).toEqual([[undefined, undefined], ['0', undefined], '?max=0', ALL_BUT_MAX, '']);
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
test('Home draws its chart both ways, and each button keeps its name and says what its chart shows', () => {
  const row = (reasoning: string, intelligence: number) => ({ id: reasoning, name: `Alpha (${reasoning})`, family: 'Alpha', provider: 'Lab', source: 'aa' as const, sourceModelId: reasoning,
    current: true, reasoning, intelligence, aaTaskCost: intelligence / 10, priceBlended: 2, indexVersion: '4.3', performancePrompt: 'long' });
  const initial = buildOverviewInitial([row('high', 50), row('max', 60)], 'task-cost');
  const draw = (still: boolean) => renderToStaticMarkup(createElement(OverviewExplorer, { initial, catalogUrl: '/test.json', still }));
  const read = (html: string) => [html.match(/aria-pressed="(\w+)"[^>]*><span class="max-toggle-label">Max reasoning<small>Benchmaxxed<\/small><\/span>/)?.[1], html.match(/Exact data, (?:<!-- -->)?(\d+)/)?.[1]];
  expect([read(draw(false)), read(draw(true))]).toEqual([['false', '1'], ['true', '2']]);
});

test('an old Explore link that names the levels that stay opens on those alone', () => {
  const page = boot('?chart=task-cost&reason=high&reason=low', { max: '1' });
  expect([page.shown(), page.saved()]).toEqual([[undefined, 'none minimal medium xhigh unknown'], ['1', undefined]]);
  expect(boot('?reason=max').shown()).toEqual(['1', 'none minimal low medium high xhigh persistent unknown']);
  // A press moves it to the new words, and a level this site does not know turns nothing off.
  page.tick('low');
  expect(page.address()).toBe('?chart=task-cost&max=0&off=none+minimal+low+medium+xhigh+unknown');
  expect(boot('?reason=nope', { max: '1' }).shown()).toEqual(['1', undefined]);
});
test('the address says what a press did at once, and an entry left behind keeps the levels it showed', async () => {
  const { setMaxShown, markEntry, levelsKey, levelsOff } = await import('./max-reasoning-setting');
  const store = new Map<string, string>(), location = { href: 'https://example.com/explore?m=a&off=low&reason=high', search: '' };
  const dataset: { max?: string; off?: string } = { off: 'low' }, before = { window: globalThis.window, document: globalThis.document, location: globalThis.location, localStorage: globalThis.localStorage, history: globalThis.history };
  Object.assign(globalThis, { window: new EventTarget(), document: { documentElement: { dataset } }, location,
    localStorage: { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => { store.set(key, value); }, removeItem: (key: string) => { store.delete(key); } },
    history: { state: null, replaceState: (_: unknown, __: string, url: URL) => { location.href = url.href; } } });
  try {
    const shown = levelsOff();
    // The page is not asked whether it adds an entry: a selection with no Max record adds none.
    (setMaxShown as (...given: unknown[]) => void)(true, true);
    expect([location.href, dataset, store.get('ai-stats:max-reasoning')]).toEqual(['https://example.com/explore?m=a&off=low&max=1', { max: '1', off: 'low' }, '1']);
    markEntry(shown);
    expect([location.href, levelsKey()]).toEqual(['https://example.com/explore?m=a&off=low&max=0', 'low']);
    dataset.off = 'low persistent';
    setMaxShown(true);
    expect([location.href, dataset]).toEqual(['https://example.com/explore?m=a&off=low&max=1', { max: '1', off: 'low' }]);
  } finally { Object.assign(globalThis, before); }
});
test('a chart that still holds the default is not the choice of a visitor with one level off', async () => {
  const { isChoice, levelsOff } = await import('./max-reasoning-setting');
  const dataset: { max?: string; off?: string } = {}, before = globalThis.document;
  Object.assign(globalThis, { document: { documentElement: { dataset } } });
  try {
    const byDefault = levelsOff();
    expect(isChoice(byDefault)).toBe(true);
    for (const choice of [{ off: 'high' }, { max: '1' }, { max: '1', off: 'low' }]) {
      delete dataset.max; delete dataset.off; Object.assign(dataset, choice);
      expect([isChoice(byDefault), isChoice(levelsOff())]).toEqual([false, true]);
    }
  } finally { Object.assign(globalThis, { document: before }); }
});
test('Escape closes an open menu and is used up, so a chart keeps its pinned point', () => {
  const heard: Record<string, (event: unknown) => void> = {}, menu = { open: true, querySelector: () => ({ focus() {} }) }, listen = (name: string, run: (event: unknown) => void) => { heard[name] = run; };
  new Function('window', 'location', 'document', 'localStorage', 'dispatchEvent', 'addEventListener', MAX_BOOT)({}, { search: '' },
    { documentElement: { dataset: {} }, addEventListener: listen, querySelectorAll: (selector: string) => selector === 'details.levels-menu[open]' && menu.open ? [menu] : [] }, { getItem: () => null }, () => {}, () => {});
  let used = 0;
  const escape = () => heard.keydown({ key: 'Escape', preventDefault: () => { used += 1; } });
  escape(); escape();
  expect([menu.open, used]).toEqual([false, 1]);
});
test('a page turns a level on for a selection that holds it, and saves nothing', async () => {
  const { showLevels, levelsKey, writeLevels, keepMax, onLevelPress, onMaxChange } = await import('./max-reasoning-setting');
  const dataset: { max?: string; off?: string } = { off: 'none low' }, target = new EventTarget(), before = { window: globalThis.window, document: globalThis.document, location: globalThis.location };
  Object.assign(globalThis, { window: target, document: { documentElement: { dataset } }, location: { search: '' } });
  try {
    let changes = 0, presses = 0;
    onMaxChange(() => { changes += 1; }); onLevelPress(() => { presses += 1; });
    showLevels(['low']);
    expect([dataset, levelsKey(), changes, presses]).toEqual([{ off: 'none' }, 'none max persistent', 1, 0]);
    showLevels(['persistent']);
    expect([dataset, levelsKey()]).toEqual([{ max: '1', off: 'none max' }, 'none max']);
    expect(String(writeLevels(new URLSearchParams('m=a&reason=high')))).toBe('m=a&max=1&off=none+max');
    expect(String(keepMax(new URLSearchParams('m=a'), new URLSearchParams('reason=high')))).toBe('m=a&max=1&off=none+max');
    expect(String(keepMax(new URLSearchParams('m=a'), new URLSearchParams()))).toBe('m=a');
  } finally { Object.assign(globalThis, before); }
});
