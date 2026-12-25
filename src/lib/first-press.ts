import { keepChoice, KEPT } from './kept-choice';
import type { OverviewMetric } from './overview-series';

/**
 * Home's chart is on screen a second or more before its script runs. Until then a press on an axis or a scale is
 * answered with a drawing the build made of that view, by the chart's own code. The page holds what changes from the
 * drawing on screen (ready-drawings.ts). The chart then draws the same view and the ready drawing goes, in one frame
 * (OverviewExplorer.tsx).
 *
 * The ready drawings hold the default levels only, and Token price has none. After a press they can't answer, the
 * chart opens on that view once it runs.
 *
 * The history entry keeps the view, so a reload or Back opens on it and a new visit on the default.
 */
export type ChartView = { metric: OverviewMetric; scale: 'linear' | 'log' };
export const READY = 'first-press';
/** How a view is named on the chart, on its ready drawing and in the history entry. */
export const viewName = ({ metric, scale }: ChartView): string => `${metric} ${scale}`;

/** The view's name in what the history entry keeps (kept-choice.ts). */
export const KEPT_AS = 'overview';
/**
 * Inline as the first thing in the chart's element, before the chart itself. It names the kept view there, and the
 * chart's own drawing stays hidden (data-ready), so the default is never seen on the way to another view. The ready
 * drawing comes with the next inline script. Should that not happen, the default shows once the page is read, and the
 * styles have the last word (IntelligenceOverview.astro).
 */
export const KEPT_VIEW = `try{(function(c,v){if(typeof v!="string")return;document.addEventListener("DOMContentLoaded",function(){if(!c.querySelector(":scope>.${READY}"))delete c.dataset.ready});c.dataset.view=v;c.dataset.ready=""})(document.currentScript.parentElement,${KEPT}.${KEPT_AS})}catch(e){}`;

const findChart = (): HTMLElement | null => document.querySelector('.overview-chart-lead');
/** Reads a view's name, if the chart has buttons for it. A kept one can be older than the page. */
function viewOf(chart: Element, name = ''): ChartView | null {
  const [metric, scale] = name.split(' '), buttons = [...chart.querySelectorAll<HTMLButtonElement>('astro-island :is([data-axis],[data-scale])')];
  return metric && scale && buttons.some((button) => button.dataset.axis === metric && !button.disabled) && buttons.some((button) => button.dataset.scale === scale) ? { metric, scale } as ChartView : null;
}
/** The chart's own drawing is in sight again, and no view is waiting for it. */
function release(chart: HTMLElement | null): void { delete chart?.dataset.ready; delete chart?.dataset.view; }
/** The view the visitor pressed or came back to, until the chart shows it. */
function keptView(chart: HTMLElement | null): ChartView | null {
  const view = chart && viewOf(chart, chart.dataset.view);
  if (!view) release(chart);
  return view;
}
/** On the chart's element from the moment the chart answers presses itself. */
const TAKEN = 'taken';
/** The same view, for the chart as it starts. From here on it answers every press itself. */
export function pressedView(chart = findChart()): ChartView | null {
  if (chart) chart.dataset[TAKEN] = '';
  return keptView(chart);
}

/** One element's new attributes (or the middle of one: how much stays before and after it, and how long it was), its new content, or its children by their old place, new ones as markup. */
export type Change = [at: number, change: Record<string, string | null | [number, number, string, number]> | string | Array<number | string>];
export type ReadyDrawings = { opened: string; /** Elements in the first drawing. */ size: number; changes: Record<string, Change[]>; /** Views without one, and why. */ left?: Record<string, string> };
/** The drawing a view's changes start from: Linear from the same axis on Log, and that from the chart's first view. */
export const basisOf = (name: string, opened: string): string => { const log = name.replace(/ linear$/, ' log'); return log === name ? opened : log; };
/** Throws when the drawing is not the one the changes were made for, as after a browser extension rewrote it. */
export function applyChanges(drawing: Element, changes: readonly Change[]): void {
  const elements = [drawing, ...drawing.querySelectorAll('*')];
  for (const [at, change] of changes) {
    const element = elements[at];
    if (typeof change === 'string') element.innerHTML = change;
    else if (Array.isArray(change)) {
      const old = [...element.children];
      element.replaceChildren(...change.map((child) => {
        if (typeof child === 'number') return old[child];
        const parent = element.cloneNode(false) as Element;
        parent.innerHTML = child;
        return parent.children[0];
      }));
    } else for (const [name, value] of Object.entries(change)) {
      if (value === null) { element.removeAttribute(name); continue; }
      if (typeof value === 'string') { element.setAttribute(name, value); continue; }
      const [start, end, part, length] = value, before = element.getAttribute(name);
      if (before?.length !== length) throw new Error('Not the drawing these changes are for');
      element.setAttribute(name, before.slice(0, start) + part + before.slice(length - end));
    }
  }
}
/** Marks the ids in a ready drawing, so they differ from those in the chart behind it. */
export const READY_IDS = 'ready';
function readyDrawing(chart: Element, name: string): Element | null {
  try {
    const { opened, size, changes }: ReadyDrawings = JSON.parse(document.getElementById(READY)!.textContent!), holder = document.createElement('div');
    holder.innerHTML = chart.querySelector('astro-island>section')!.outerHTML.replace(/_r\d+R_/g, `_${READY_IDS}R_`);
    const drawing = holder.children[0], steps: string[] = [];
    if (drawing.querySelectorAll('*').length !== size) return null;
    for (let step = name; step !== opened; step = basisOf(step, opened)) steps.unshift(step);
    for (const step of steps) applyChanges(drawing, changes[step]);
    return drawing;
  } catch { return null; }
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
export function takeOverView(chart = findChart()): void {
  const ready = chart && readyIn(chart), own = chart?.querySelector('astro-island');
  const change = () => { ready?.remove(); release(chart); };
  if (ready && own) swap(ready, own, change); else change();
}
/** False when there is no ready drawing to show. The chart then answers once it runs. */
function show(chart: HTMLElement, name: string, opened: string): boolean {
  if (name === opened) { takeOverView(chart); chart.dataset.view = name; return true; }
  const drawing = readyDrawing(chart, name);
  if (!drawing) return false;
  const ready = document.createElement('div'), current = readyIn(chart);
  ready.className = READY;
  ready.append(drawing);
  swap(current ?? chart.querySelector('astro-island')!, ready, () => { chart.append(ready); current?.remove(); chart.dataset.view = name; chart.dataset.ready = ''; });
  return true;
}

/** The axis or scale button a visitor means. */
const PRESSED = '[data-axis],[data-scale]';
const buttonOf = (target: unknown): HTMLButtonElement | null => target instanceof Element ? target.closest(PRESSED) : null;

/**
 * Runs inline, right after the chart and the changes for its ready drawings. On `window`, so it hears a press before
 * anything on the page. Until the chart takes over (pressedView), the view last asked for stands on the chart's element,
 * drawn or not. So the last press always wins, also when the chart is rebuilt because something rewrote the page.
 */
export function answerFirstPress(): void {
  const chart = findChart();
  if (!chart) return;
  const pressed = (kind: string) => chart.querySelector(`astro-island [data-${kind}][aria-pressed="true"]`)?.getAttribute(`data-${kind}`), opened = `${pressed('axis')} ${pressed('scale')}`;
  const root = document.documentElement.dataset, kept = TAKEN in chart.dataset ? null : keptView(chart);
  const draws = (name: string) => !('max' in root || 'off' in root) && show(chart, name, opened);
  // Without a ready drawing the default shows, and the chart still opens on the kept view.
  if (kept && !draws(viewName(kept))) delete chart.dataset.ready;
  /** The same button in the chart's own drawing. */
  const own = ({ dataset: { axis, scale } }: HTMLButtonElement) => chart.querySelector<HTMLButtonElement>(`astro-island ${axis ? `[data-axis="${axis}"]` : `[data-scale="${scale}"]`}`);
  window.addEventListener('click', (event) => {
    const button = buttonOf(event.target);
    if (!button || button.disabled || !chart.contains(button)) return;
    if (TAKEN in chart.dataset) {
      // The chart runs, but another drawing is still on screen.
      if (!button.closest('astro-island')) own(button)?.click();
      return;
    }
    const asked = chart.dataset.view ?? opened, [metric, scale] = asked.split(' ');
    const name = viewName({ metric: button.dataset.axis ?? metric, scale: button.dataset.scale ?? scale } as ChartView);
    if (name !== asked) {
      // The heights held for the view from before a reload (chart-height.ts) are not this one's.
      if (draws(name)) chart.removeAttribute('style');
      chart.dataset.view = name;
      keepChoice(KEPT_AS, name, opened);
    }
    event.stopPropagation();
  }, true);
  // A button held down while the chart takes over is gone when it is let go, and the browser then makes no click of it.
  let held: HTMLButtonElement | null = null;
  const hold = (event: Event) => { held = event.type === 'keydown' && (event as KeyboardEvent).key !== ' ' ? null : buttonOf(event.target); };
  const letGo = (event: Event) => {
    const was = held, now = was && !was.isConnected ? own(was) : null;
    held = null;
    const { clientX, clientY } = event as PointerEvent, over = event.type === 'keyup' ? document.activeElement : document.elementFromPoint(clientX, clientY);
    if (now && buttonOf(over) === now) now.click();
  };
  for (const type of ['pointerdown', 'keydown']) window.addEventListener(type, hold, true);
  for (const type of ['pointerup', 'keyup']) window.addEventListener(type, letGo, true);
}
