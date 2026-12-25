import { expect, mock, test } from 'bun:test';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { ExplorerModel } from './compare-series';
import type { ChartView } from './first-press';

// Layout effects run while the chart renders, so its markup is what a visitor sees once it has taken over.
const changed = (before: React.DependencyList | null, after?: React.DependencyList) => !before || !after || after.some((value, index) => value !== before[index]);
const useLayoutEffect = (run: () => void, deps?: React.DependencyList) => {
  const ran = React.useRef<React.DependencyList | null>(null);
  if (changed(ran.current, deps)) { ran.current = deps ?? []; run(); }
};
mock.module('react', () => ({ ...React, default: { ...React, useLayoutEffect }, useLayoutEffect }));
const { default: OverviewExplorer } = await import('../components/compare/OverviewExplorer');
const { answerFirstPress, applyChanges, basisOf, KEPT_VIEW, lightLevel, pressedView, staysPut, viewName } = await import('./first-press');
const { Drawn, readyDrawings, withCards } = await import('./ready-drawings');
const { buildOverviewInitial, OVERVIEW_METRICS, overviewModel } = await import('./overview-series');

const LEVELS = ['low', 'medium', 'high', 'max'];
// Cost, time and token price each favour other models, so each axis has a Pareto line the others do not open on.
const catalog: ExplorerModel[] = Array.from({ length: 40 }, (_, family) => LEVELS.map((reasoning, level): ExplorerModel => ({
  id: `${family}-${reasoning}`, name: `Model ${family} (${reasoning})`, family: `Model ${family}`, provider: `Lab ${family % 7}`, source: 'aa', sourceModelId: `${family}-${reasoning}`,
  current: true, reasoning, intelligence: 20 + (family * 17) % 50 + level * 3, indexVersion: '4.3', performancePrompt: 'long', observedAt: '2026-12-01', sourceUrl: `https://example.com/${family}`,
  aaTaskCost: .05 + (family * 13 % 40) / 10 * (level + 1), priceBlended: .1 + (family * 29 % 40) / 3, aaTaskSeconds: family % 9 ? 20 + (family * 7 % 40) * 9 * (level + 1) : null,
}))).flat();
const initial = buildOverviewInitial(catalog);
const VIEWS = OVERVIEW_METRICS.flatMap((metric) => (['log', 'linear'] as const).map((scale): ChartView => ({ metric, scale })));

const chart = { dataset: {} as { view?: string; ready?: string; taken?: string; chosen?: string }, querySelector: () => null,
  querySelectorAll: () => [...OVERVIEW_METRICS.map((axis) => ({ dataset: { axis }, disabled: axis === gone })), ...['log', 'linear'].map((scale) => ({ dataset: { scale }, disabled: false }))] };
let gone = '';
const page = { documentElement: { dataset: {} as Record<string, string> }, querySelector: (selector: string) => selector === '.overview-chart-lead' ? chart : null };
const entry = { state: null as unknown, replaceState(state: unknown) { this.state = state; } };
Object.assign(globalThis, { document: page, history: entry, window: new EventTarget(), addEventListener: () => {} });
const draw = (props: Partial<React.ComponentProps<typeof OverviewExplorer>>) => {
  page.documentElement.dataset = props.still ? { max: '1' } : {};
  return renderToStaticMarkup(React.createElement(OverviewExplorer, { initial, catalogUrl: '/test.json', ...props }));
};

const shared = globalThis as { keptChoices?: Record<string, unknown> };
test('a reload or Back opens on the kept view, and what else the entry keeps stays', () => {
  const script = { parentElement: chart }, open = (kept: unknown) => {
    chart.dataset = {};
    entry.state = { kept };
    delete shared.keptChoices;
    new Function('document', KEPT_VIEW)({ currentScript: script, addEventListener: (_: string, run: () => void) => { read = run; } });
    const view = pressedView(), { taken, ...rest } = chart.dataset;
    expect(taken).toBe('');
    return [view, rest];
  };
  let read = () => {};
  const waiting = { view: 'task-time linear', ready: '' };
  expect(open({ overview: 'task-time linear', 'usage-days': '7' })).toEqual([{ metric: 'task-time', scale: 'linear' }, waiting]);
  // The chart draws it, lets go, and keeps it with the page's other choices.
  expect(Drawn.from(draw({})).outerHTML).toBe(press('task-time linear', draw({ view: { metric: 'task-cost', scale: 'log' } })));
  expect([chart.dataset, entry.state]).toEqual([{ taken: '' }, { kept: { overview: 'task-time linear', 'usage-days': '7' } }]);
  // An axis this page has nothing for, or a word it does not know, opens the default and hides nothing.
  gone = 'task-time';
  expect(open({ overview: 'task-time linear' })).toEqual([null, {}]);
  gone = '';
  for (const overview of [undefined, 'task-time', 'task-time cubic', '"] *', 5, null]) expect(open({ overview })).toEqual([null, {}]);
  for (const kept of [undefined, null, 'word']) expect(open(kept)).toEqual([null, {}]);
  // The script that draws it never ran: once the page is read the default shows, and the chart still opens on the view.
  expect(open({ overview: 'task-time linear' })[1]).toEqual(waiting);
  read();
  expect(chart.dataset).toEqual({ taken: '', view: 'task-time linear' });
  chart.dataset = {};
});

test('the page holds every model its chart needs on any axis, with Max on as well', () => {
  expect(initial.models.length).toBeLessThan(catalog.length);
  for (const view of VIEWS) for (const still of [false, true]) expect(draw({ view, still })).toBe(draw({ view, still, initial: { ...initial, models: catalog } }));
});

const drawView = (name: string, point?: string, props: Partial<React.ComponentProps<typeof OverviewExplorer>> = {}) => draw({ ...props, view: { ...VIEWS.find((view) => viewName(view) === name)!, point } });
test('the page sends every field its chart reads', () => {
  const read = new Set<string>(), full = { ...catalog[0], slug: 'a', coding: 1, aaTaskTokens: 1, aaEvaluationCost: 1, latency: 1, priceInput: 0, priceOutput: 1, fetchedAt: '2026-12-01', outputSpeed: 90, releaseDate: '2026-11-01', metrics: { gpqa: .5 }, inputModalities: ['text'], detailAvailable: true };
  const sent = new Set(Object.keys(overviewModel(full))), watched = initial.models.map((model) => new Proxy({ ...full, ...model }, { get: (target, field) => { if (typeof field === 'string') read.add(field); return Reflect.get(target, field); } }));
  for (const view of VIEWS) for (const still of [false, true]) draw({ view: { ...view, point: watched[0].id }, still, initial: { ...initial, models: watched } });
  buildOverviewInitial(watched);
  expect([...read].filter((field) => !sent.has(field))).toEqual([]);
  expect(read.size).toBeGreaterThan(15);
});

const [opened] = VIEWS.map(viewName), ready = withCards(readyDrawings(VIEWS.map(viewName), drawView), drawView);
/** What a press puts on screen: the drawing the page opens on, with the changes for that view. */
const press = (name: string, from = draw({}), { changes } = ready): string => {
  const drawing = Drawn.from(from), steps: string[] = [];
  for (let step = name; step !== opened; step = basisOf(step, opened)) steps.unshift(step);
  for (const step of steps) applyChanges(drawing as unknown as Element, changes[step]);
  return drawing.outerHTML;
};
test('a ready drawing is what the chart draws when it takes over', () => {
  const drawn = new Set(VIEWS.map((view) => {
    const pressed = press(viewName(view));
    chart.dataset.view = viewName(view);
    expect(pressed).toBe(Drawn.from(draw({})).outerHTML);
    // It has let go of the ready drawing.
    expect(chart.dataset.view).toBeUndefined();
    return pressed;
  }));
  expect(drawn.size).toBe(VIEWS.length);
});

const dockOf = (html: string) => Drawn.from(html).querySelectorAll('div').find((element) => element.getAttribute('class') === 'point-dock');
test('the card of a tapped point is the one the chart draws, for every point in every view', () => {
  expect(ready.left).toBeUndefined();
  for (const { name, metric } of VIEWS.map((view) => ({ ...view, name: viewName(view) }))) {
    const points = Drawn.from(drawView(name)).querySelectorAll('g').filter((element) => element.getAttribute('data-point'));
    expect(points.length).toBeGreaterThan(20);
    for (const mark of points) {
      const point = mark.getAttribute('data-point')!, [rows, html] = ready.cards[metric].find(([ids]) => ids.includes(point))!, card = Drawn.from(html);
      lightLevel(card as unknown as Element, rows.indexOf(point), mark.getAttribute('aria-label')!);
      expect(card.outerHTML).toBe(dockOf(drawView(name, point))!.outerHTML);
    }
  }
  // The record's own details come with the chart, and what they say has to be in the small font files too.
  expect(ready.letters).toContain('×');
  expect(ready.letters).toContain('↗');
// One drawing for each of 138 points: a second on a quiet machine, many more on a busy one.
}, 60_000);

test('a chart that starts with a chosen point draws it, then lets go', () => {
  const point = ready.cards['task-time'][0][0].find(Boolean)!;
  chart.dataset = { view: 'task-time linear', chosen: point };
  expect(draw({})).toBe(drawView('task-time linear', point));
  expect(chart.dataset).toEqual({ taken: '' });
  chart.dataset = {};
});

test('the changes for five drawings are smaller than one drawing, and do not fit a page that something rewrote', () => {
  expect(JSON.stringify(ready.changes).length).toBeLessThan(draw({}).length * 1.5);
  const html = draw({});
  expect(() => press('task-cost linear', html.replaceAll('style="', 'style="--added:1;'))).toThrow('Not the drawing');
});

// The data brings new names every six hours. These take every sign that markup or JSON treats in its own way, and pairs that share half a character.
test('a model can have any name', () => {
  const NAMES = ['A & B &amp; "C" \'D\'', '<b>Erdős</b> </script><!--', '🚀 🚁', '🚁 🚀', '\\u003c $& $1 {}', '\u202eabc\u0000'];
  const named = catalog.map((model, index) => { const name = NAMES[Math.floor(index / LEVELS.length) % 8]; return name ? { ...model, name: `${name} ${model.name}`, family: `${name} ${model.family}`, provider: `${name} lab` } : model; });
  const odd = { initial: buildOverviewInitial(named) }, own = (name: string, point?: string) => drawView(name, point, odd);
  const { left, ...drawings } = readyDrawings(VIEWS.map(viewName), own);
  expect(left).toBeUndefined();
  for (const name of VIEWS.map(viewName)) expect(press(name, own(opened), JSON.parse(JSON.stringify(drawings)))).toBe(Drawn.from(own(name)).outerHTML);
  // Their cards as well: one is left out when it is not what the chart draws.
  const { left: cards, ...points } = withCards({ ...drawings, changes: {} }, own);
  expect([cards, points.cards['task-cost'].length > 5]).toEqual([undefined, true]);
  expect(NAMES.slice(0, 4).every((name) => Drawn.from(own(opened)).text.includes(name))).toBe(true);
});

test('a view that does not work out is left out with those that start from it, and the build goes on', () => {
  const others = VIEWS.map(viewName).slice(1), own = drawView;
  const failing = (fails: string, how: () => string) => readyDrawings(VIEWS.map(viewName), (name) => name === fails ? how() : own(name));
  const broken = failing('task-time log', () => { throw new Error('no such axis'); });
  expect(broken.left).toEqual({ 'task-time log': 'no such axis', 'task-time linear': 'it starts from "task-time log", which is left out' });
  expect(Object.keys(broken.changes)).toEqual(others.filter((name) => !name.startsWith('task-time')));
  expect(failing('task-cost linear', () => `<section>${'<p>new</p>'.repeat(9_000)}</section>`).left).toEqual({ 'task-cost linear': expect.stringMatching(/^its changes take \d+ characters/) });
  expect(Object.keys(failing(opened, () => { throw new Error('nothing'); }).left!)).toEqual(others);
});

test('markup comes out as it went in, and rules in a <style> are not escaped', () => {
  const html = '<div class="a &amp; b"><style>@container (width<500px){[data-xt="0"]>b{display:none}}</style><p>1 &lt; 2 &amp; 3</p><input type="search"></div>';
  expect(Drawn.from(html).outerHTML).toBe(html);
});

/** A page with the chart's own buttons and those of a ready drawing, which hears presses as a visitor makes them. */
function early(run: (page: { press: (value: string, where?: 'own' | 'ready') => boolean; send: (type: string, event: object) => void; ready: Record<string, Button>; own: Record<string, Button> }) => void, dock: object | null = null) {
  const heard: Record<string, (event: unknown) => void> = {}, before = { window: globalThis.window, Element: globalThis.Element, querySelector: chart.querySelector, find: page.querySelector };
  const buttons = (inOwn: boolean): Record<string, Button> => Object.fromEntries(['task-cost', 'task-time', 'cost-intelligence', 'linear', 'log', 'model-1', 'model-2', 'point-1'].map((value) => [value, {
    dataset: { [/^l/.test(value) ? 'scale' : /^m/.test(value) ? 'pin' : value === 'point-1' ? 'point' : 'axis']: value }, disabled: false, isConnected: true, clicks: 0, hasAttribute: () => false, dispatchEvent() { this.clicks += 1; }, closest(selector: string) { return selector === 'astro-island' ? inOwn ? this : null : this; } }]));
  const own = buttons(true), ready = buttons(false);
  Object.assign(globalThis, { Element: Object, MouseEvent: Event, window: { addEventListener: (type: string, listen: (event: unknown) => void) => { heard[type] = listen; } } });
  Object.assign(chart, { contains: () => true, removeAttribute: () => {}, querySelector: (selector: string) => selector.includes('point-dock') ? dock : selector.includes('aria-pressed') ? { getAttribute: () => selector.includes('data-axis') ? 'task-cost' : 'log' } : own[/="([^"]+)"/.exec(selector)?.[1] ?? ''] ?? null });
  Object.assign(page, { getElementById: () => null });
  chart.dataset = {};
  page.documentElement.dataset = {};
  shared.keptChoices = {};
  try {
    answerFirstPress();
    // Whether the press stays here. If not, it goes on to the chart, or to early-taps.ts.
    run({ own, ready, send: (type, event) => heard[type]({ type, ...event }), press: (value, where = 'own') => { let stays = false; heard.click({ target: { own, ready }[where][value], stopPropagation: () => { stays = true; } }); return stays; } });
  } finally { Object.assign(globalThis, { window: before.window, Element: before.Element }); Object.assign(chart, { dataset: {}, querySelector: before.querySelector }); delete shared.keptChoices; }
}
type Button = { dataset: Record<string, string>; disabled: boolean; isConnected: boolean; clicks: number; hasAttribute(): boolean; dispatchEvent(): void; closest(selector: string): Button | null };

test('the last press before the chart runs wins, whether or not a drawing answers it', () => {
  // No press here finds a ready drawing: as with Token price, with Max on, and on a page that a translator rewrote.
  for (const root of [{}, { max: '1' }, { off: 'high' }] as Array<Record<string, string>>) for (const [presses, ends] of [
    [['cost-intelligence', 'task-time', 'cost-intelligence'], 'cost-intelligence log'],
    [['cost-intelligence', 'linear', 'log', 'linear'], 'cost-intelligence linear'],
    [['cost-intelligence', 'task-cost'], 'task-cost log'],
    [['task-time', 'task-time', 'linear'], 'task-time linear'],
  ] as const) early(({ press }) => {
    Object.assign(page.documentElement.dataset, root);
    expect(presses.map((value) => press(value))).toEqual(presses.map(() => true));
    // Kept in the page's one copy, which goes along when a section link makes a new entry.
    expect([chart.dataset.view, shared.keptChoices]).toEqual([ends, ends === 'task-cost log' ? {} : { overview: ends }]);
    expect(viewName(pressedView()!)).toBe(ends);
  });
});

test('a point asked for before the chart runs is kept for it, whatever else was pressed', () => {
  // No card can show here, as with Max on. So a second impatient tap does not take back the first.
  for (const [presses, view, point] of [
    [['model-1'], 'task-cost log', 'model-1'],
    [['model-1', 'model-1'], 'task-cost log', 'model-1'],
    [['model-1', 'model-2'], 'task-cost log', 'model-2'],
    [['model-1', 'linear'], 'task-cost linear', 'model-1'],
    // A screen reader presses the point itself.
    [['model-1', 'point-1'], 'task-cost log', 'point-1'],
    [['task-time', 'model-2'], 'task-time log', 'model-2'],
    // Another axis lets go of the point, and so does the same one.
    [['model-1', 'task-time'], 'task-time log', undefined],
    [['model-1', 'task-cost'], 'task-cost log', undefined],
  ] as const) early(({ press }) => {
    expect(presses.map((value) => press(value))).toEqual(presses.map(() => true));
    const next = pressedView()!;
    expect([viewName(next), next.point]).toEqual([view, point]);
  });
});

test('a second tap on the same point lets go of it only when its card can be seen', () => {
  // On a wide screen, and behind the chart with Max on, the card is in the page but not in sight.
  for (const [offsetParent, point] of [[null, 'model-1'], [{}, undefined]] as const) early(({ press }) => {
    chart.dataset.chosen = 'model-1';
    press('model-1');
    expect(pressedView()?.point).toBe(point);
  }, { offsetParent, remove: () => {} });
});

test('a card goes when no drawing answers the next press', () => {
  let gone = 0;
  early(({ press }) => { press('cost-intelligence'); press('model-2'); expect([gone, pressedView()?.point]).toEqual([2, 'model-2']); }, { offsetParent: null, remove: () => { gone += 1; } });
});

test('the chart brings a card into view only if the page has not been scrolled since the tap', () => {
  for (const [card, scrolled, stays] of [[null, 0, false], [null, 900, true], [{ offsetParent: {}, remove: () => {} }, 0, true]] as const) early(({ press }) => {
    window.scrollY = 100;
    press('model-1');
    window.scrollY += scrolled;
    expect([pressedView()?.point, staysPut()]).toEqual(['model-1', stays]);
  }, card);
});

test('once the chart answers for itself a press goes to it, also from a drawing that is still on screen', () => early(({ press, own }) => {
  press('task-time');
  pressedView();
  expect([press('linear'), press('linear', 'ready'), chart.dataset.view, own.linear.clicks]).toEqual([false, false, 'task-time log', 1]);
}));

test('a button held while the chart takes over still counts, once and only when let go on it', () => early(({ send, own, ready }) => {
  const lets = (over: object, gone = true, key = ' ') => {
    Object.assign(page, { elementFromPoint: () => over, activeElement: over });
    for (const [down, up, event] of [['pointerdown', 'pointerup', { clientX: 1, clientY: 1 }], ['keydown', 'keyup', { key }]] as const) {
      ready.linear.isConnected = true;
      send(down, { target: ready.linear, ...event });
      ready.linear.isConnected = !gone;
      send(up, event);
    }
    return Object.values(own).map(({ clicks }) => clicks);
  };
  expect(lets(own.log)).toEqual([0, 0, 0, 0, 0, 0, 0, 0]);
  expect(lets(own.linear, false)).toEqual([0, 0, 0, 0, 0, 0, 0, 0]);
  expect(lets(own.linear)).toEqual([0, 0, 0, 2, 0, 0, 0, 0]);
  // Enter has already pressed when it goes down.
  expect(lets(own.linear, true, 'Enter')).toEqual([0, 0, 0, 3, 0, 0, 0, 0]);
}));
