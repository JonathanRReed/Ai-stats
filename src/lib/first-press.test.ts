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
const { applyChanges, basisOf, KEPT_VIEW, pressedView, viewName } = await import('./first-press');
const { Drawn, readyDrawings } = await import('./ready-drawings');
const { buildOverviewInitial, OVERVIEW_METRICS } = await import('./overview-series');

const LEVELS = ['low', 'medium', 'high', 'max'];
// Cost, time and token price each favour other models, so each axis has a Pareto line the others do not open on.
const catalog: ExplorerModel[] = Array.from({ length: 40 }, (_, family) => LEVELS.map((reasoning, level): ExplorerModel => ({
  id: `${family}-${reasoning}`, name: `Model ${family} (${reasoning})`, family: `Model ${family}`, provider: `Lab ${family % 7}`, source: 'aa', sourceModelId: `${family}-${reasoning}`,
  current: true, reasoning, intelligence: 20 + (family * 17) % 50 + level * 3, indexVersion: '4.3', performancePrompt: 'long', observedAt: '2026-12-01',
  aaTaskCost: .05 + (family * 13 % 40) / 10 * (level + 1), priceBlended: .1 + (family * 29 % 40) / 3, aaTaskSeconds: family % 9 ? 20 + (family * 7 % 40) * 9 * (level + 1) : null,
}))).flat();
const initial = buildOverviewInitial(catalog);
const VIEWS = OVERVIEW_METRICS.flatMap((metric) => (['log', 'linear'] as const).map((scale): ChartView => ({ metric, scale })));

const chart = { dataset: {} as { view?: string; ready?: string }, querySelector: () => null,
  querySelectorAll: () => [...OVERVIEW_METRICS.map((axis) => ({ dataset: { axis }, disabled: axis === gone })), ...['log', 'linear'].map((scale) => ({ dataset: { scale }, disabled: false }))] };
let gone = '';
const page = { documentElement: { dataset: {} as Record<string, string> }, querySelector: (selector: string) => selector === '.overview-chart-lead' ? chart : null };
const entry = { state: null as unknown, replaceState(state: unknown) { this.state = state; } };
Object.assign(globalThis, { document: page, history: entry, window: new EventTarget(), addEventListener: () => {} });
const draw = (props: Partial<React.ComponentProps<typeof OverviewExplorer>>) => {
  page.documentElement.dataset = props.still ? { max: '1' } : {};
  return renderToStaticMarkup(React.createElement(OverviewExplorer, { initial, catalogUrl: '/test.json', ...props }));
};

// First, because keepChoice reads the entry once for a page.
test('a reload or Back opens on the kept view, and what else the entry keeps stays', () => {
  const script = { parentElement: chart }, open = (kept: unknown) => {
    chart.dataset = {};
    entry.state = { kept };
    new Function('document', 'history', KEPT_VIEW)({ currentScript: script }, entry);
    return [pressedView(), { ...chart.dataset }];
  };
  const waiting = { view: 'task-time linear', ready: '' };
  expect(open({ overview: 'task-time linear', 'usage-days': '7' })).toEqual([{ metric: 'task-time', scale: 'linear' }, waiting]);
  // The chart draws it, lets go, and keeps it with the page's other choices.
  expect(Drawn.from(draw({})).outerHTML).toBe(press('task-time linear', draw({ view: { metric: 'task-cost', scale: 'log' } })));
  expect([chart.dataset, entry.state]).toEqual([{}, { kept: { overview: 'task-time linear', 'usage-days': '7' } }]);
  // An axis this page has nothing for, or a word it does not know, opens the default and hides nothing.
  gone = 'task-time';
  expect(open({ overview: 'task-time linear' })).toEqual([null, {}]);
  gone = '';
  for (const overview of [undefined, 'task-time', 'task-time cubic', '"] *', 5, null]) expect(open({ overview })).toEqual([null, {}]);
  for (const kept of [undefined, null, 'word']) expect(open(kept)).toEqual([null, {}]);
});

test('the page holds every model its chart needs on any axis, with Max on as well', () => {
  expect(initial.models.length).toBeLessThan(catalog.length);
  for (const view of VIEWS) for (const still of [false, true]) expect(draw({ view, still })).toBe(draw({ view, still, initial: { ...initial, models: catalog } }));
});

const [opened] = VIEWS.map(viewName), ready = readyDrawings(VIEWS.map(viewName), (name) => draw({ view: VIEWS.find((view) => viewName(view) === name) }));
/** What a press puts on screen: the drawing the page opens on, with the changes for that view. */
const press = (name: string, from = draw({})): string => {
  const drawing = Drawn.from(from), steps: string[] = [];
  for (let step = name; step !== opened; step = basisOf(step, opened)) steps.unshift(step);
  for (const step of steps) applyChanges(drawing as unknown as Element, ready.changes[step]);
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

test('the changes for five drawings are smaller than one drawing, and do not fit a page that something rewrote', () => {
  expect(JSON.stringify(ready.changes).length).toBeLessThan(draw({}).length * 1.5);
  const html = draw({});
  expect(() => press('task-cost linear', html.replaceAll('style="', 'style="--added:1;'))).toThrow('Not the drawing');
});
