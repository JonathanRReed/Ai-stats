import type { OverviewMetric } from './overview-series';

/**
 * Home's chart is on screen a second or more before its script runs. Until then a press on an axis or a scale is
 * answered with a drawing the build made of that view, by the chart's own code: a <template> in the page. The chart
 * then draws the same view and the ready drawing goes, in one frame (OverviewExplorer.tsx).
 *
 * The ready drawings hold the default levels only. With any other choice a press is kept, as on every other chart
 * (early-taps.ts).
 *
 * The history entry keeps the view, so a reload or Back opens on it and a new visit on the default.
 */
export type ChartView = { metric: OverviewMetric; scale: 'linear' | 'log' };
const READY = 'first-press';
/** How a view is named on the chart, on its ready drawing and in the history entry. */
export const viewName = ({ metric, scale }: ChartView): string => `${metric} ${scale}`;

const KEPT = 'overview';
/**
 * Inline as the first thing in the chart's element, before the chart itself. It names the kept view there, and the
 * chart's own drawing stays hidden, so the default is never seen on the way to another view.
 */
export const KEPT_VIEW = `try{var v=history.state&&history.state.${KEPT};if(typeof v=="string")document.currentScript.parentElement.dataset.view=v}catch(e){}`;
export function keepView(view: ChartView): void {
  try { history.replaceState({ ...history.state, [KEPT]: viewName(view) }, ''); } catch { /* history unavailable */ }
}

const chartOf = (page: Document): HTMLElement | null => page.querySelector('.overview-chart-lead');
/** Reads a view's name, if the chart has buttons for it. A kept one can be older than the page. */
function viewOf(chart: Element, name = ''): ChartView | null {
  const [metric, scale] = name.split(' '), buttons = [...chart.querySelectorAll<HTMLButtonElement>('astro-island :is([data-axis],[data-scale])')];
  return metric && scale && buttons.some((button) => button.dataset.axis === metric && !button.disabled) && buttons.some((button) => button.dataset.scale === scale) ? { metric, scale } as ChartView : null;
}
/** The view the visitor pressed or came back to. The chart's own first view needs no ready drawing. */
export function pressedView(chart = chartOf(document)): ChartView | null {
  if (!chart?.dataset.view) return null;
  const view = viewOf(chart, chart.dataset.view);
  if (!view) delete chart.dataset.view;
  return view;
}

/** What a menu is called, without the count in it: "Exact data, 45 records" and "Exact data, 48 records" are one menu. */
const menuName = (menu: Element): string => menu.querySelector('summary')?.textContent?.split(/\d/)[0] ?? '';
const named = (element: Element): string => element.matches('summary') ? menuName(element.parentElement!) : element.textContent ?? '';
/** Swaps the drawing on screen for the other. The menus that were open and the focus go along. */
function swap(from: Element, to: Element, change: () => void): void {
  const open = [...from.querySelectorAll('details[open]')].map(menuName), focused = document.activeElement;
  const next = focused && from.contains(focused) ? [...to.querySelectorAll<HTMLElement>(focused.tagName)].find((element) =>
    ['class', 'data-point'].every((name) => element.getAttribute(name) === focused.getAttribute(name)) && named(element) === named(focused)) : undefined;
  to.querySelectorAll('details').forEach((menu) => { menu.open = open.includes(menuName(menu)); });
  change();
  next?.focus({ preventScroll: true });
}

const readyIn = (chart: Element): Element | null => chart.querySelector(`:scope>.${READY}`);
/** The chart's own drawing takes over from a ready one, once it shows the same view. */
export function takeOverView(chart = chartOf(document)): void {
  const ready = chart && readyIn(chart), own = chart?.querySelector('astro-island');
  if (ready && own) swap(ready, own, () => { ready.remove(); delete chart.dataset.view; });
  else delete chart?.dataset.view;
}
function show(chart: HTMLElement, name: string): void {
  const drawing = document.querySelector<HTMLTemplateElement>(`template[data-view="${name}"]`);
  // The one view without a ready drawing is the chart's own.
  if (!drawing) return takeOverView(chart);
  const ready = document.createElement('div'), current = readyIn(chart);
  ready.className = READY;
  ready.append(document.importNode(drawing.content, true));
  swap(current ?? chart.querySelector('astro-island')!, ready, () => { chart.append(ready); current?.remove(); chart.dataset.view = name; });
}

/** Runs inline, right after the chart. On `window`, so it hears a press before anything on the page. */
export function answerFirstPress(): void {
  const chart = chartOf(document), root = document.documentElement.dataset;
  if (!chart) return;
  const pressed = (kind: string) => chart.querySelector(`astro-island [data-${kind}][aria-pressed="true"]`)?.getAttribute(`data-${kind}`), opened = `${pressed('axis')} ${pressed('scale')}`;
  const kept = 'chartLive' in root ? null : pressedView(chart);
  if (kept) show(chart, viewName(kept));
  window.addEventListener('click', (event) => {
    if ('chartLive' in root || 'max' in root || 'off' in root) return;
    const button = event.target instanceof Element ? event.target.closest<HTMLButtonElement>('[data-axis],[data-scale]') : null;
    if (!button || button.disabled || !chart.contains(button)) return;
    event.stopPropagation();
    const shown = chart.dataset.view ?? opened, [metric, scale] = shown.split(' ');
    const view = { metric: button.dataset.axis ?? metric, scale: button.dataset.scale ?? scale } as ChartView;
    if (viewName(view) === shown) return;
    show(chart, viewName(view));
    keepView(view);
  }, true);
}
