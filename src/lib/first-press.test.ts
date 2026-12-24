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
const { KEPT_VIEW, keepView, pressedView, viewName } = await import('./first-press');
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

const chart = { dataset: {} as { view?: string }, querySelector: () => null,
  querySelectorAll: () => [...OVERVIEW_METRICS.map((axis) => ({ dataset: { axis }, disabled: axis === gone })), ...['log', 'linear'].map((scale) => ({ dataset: { scale }, disabled: false }))] };
let gone = '';
const page = { documentElement: { dataset: {} as Record<string, string> }, querySelector: (selector: string) => selector === '.overview-chart-lead' ? chart : null };
const entry = { state: null as unknown, replaceState(state: unknown) { this.state = state; } };
Object.assign(globalThis, { document: page, history: entry, window: new EventTarget() });
const draw = (props: Partial<React.ComponentProps<typeof OverviewExplorer>>) => {
  page.documentElement.dataset = props.still ? { max: '1' } : {};
  return renderToStaticMarkup(React.createElement(OverviewExplorer, { initial, catalogUrl: '/test.json', ...props }));
};

test('the page holds every model its chart needs on any axis, with Max on as well', () => {
  expect(initial.models.length).toBeLessThan(catalog.length);
  for (const view of VIEWS) for (const still of [false, true]) expect(draw({ view, still })).toBe(draw({ view, still, initial: { ...initial, models: catalog } }));
});

test('a ready drawing is what the chart draws when it takes over', () => {
  const drawn = new Set(VIEWS.map((view) => {
    const ready = draw({ view });
    chart.dataset.view = viewName(view);
    expect(draw({})).toBe(ready);
    // It has let go of the ready drawing.
    expect(chart.dataset.view).toBeUndefined();
    return ready;
  }));
  expect(drawn.size).toBe(VIEWS.length);
});

test('a reload or Back finds the view in the history entry, and what else the entry holds stays', () => {
  const script = { parentElement: chart }, open = () => { delete chart.dataset.view; new Function('document', 'history', KEPT_VIEW)({ currentScript: script }, entry); return pressedView(); };
  expect(open()).toBeNull();
  entry.state = { other: 1 };
  expect(open()).toBeNull();
  keepView({ metric: 'task-time', scale: 'linear' });
  expect(open()).toEqual({ metric: 'task-time', scale: 'linear' });
  expect(entry.state).toMatchObject({ other: 1 });
  // An axis this page has nothing for, or a word it does not know, opens the default and hides nothing.
  gone = 'task-time';
  expect([open(), chart.dataset.view]).toEqual([null, undefined]);
  gone = '';
  for (const overview of ['task-time', 'task-time cubic', '"] *', 5, null]) {
    entry.state = { overview };
    expect([open(), chart.dataset.view]).toEqual([null, undefined]);
  }
});
