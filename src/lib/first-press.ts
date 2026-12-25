import { keepChoice, KEPT } from './kept-choice';
import { nearestMark } from './nearest-mark';
import type { OverviewMetric } from './overview-series';
import { bringIntoView, LEAVES_DOCK, TAP_REACH } from './point-dock';

/**
 * Home's chart is on screen a second or more before its script runs. Until then a press on an axis or a scale is
 * answered with a drawing the build made of that view, by the chart's own code. The page holds what changes from the
 * drawing on screen (ready-drawings.ts). The chart then draws the same view and the ready drawing goes, in one frame
 * (OverviewExplorer.tsx).
 *
 * The ready drawings hold the default levels only, and Token price has none. After a press they can't answer, the
 * chart opens on that view once it runs.
 *
 * A tap on a point works the same way. The page holds the card of every model, as the chart draws it, and a ready
 * drawing gets the one for the point, with its level lit. The guides and the record's details come with the chart.
 *
 * The history entry keeps the view, so a reload or Back opens on it and a new visit on the default.
 */
export type ChartView = { metric: OverviewMetric; scale: 'linear' | 'log'; /** The point the visitor chose. */ point?: string };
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
function viewOf(chart: HTMLElement, name = ''): ChartView | null {
  const { chosen: point } = chart.dataset;
  const [metric, scale] = name.split(' '), buttons = [...chart.querySelectorAll<HTMLButtonElement>('astro-island :is([data-axis],[data-scale])')];
  return metric && scale && buttons.some((button) => button.dataset.axis === metric && !button.disabled) && buttons.some((button) => button.dataset.scale === scale) ? { metric, scale, ...(point && { point }) } as ChartView : null;
}
/** The chart's own drawing is in sight again, and no view is waiting for it. */
function release(chart: HTMLElement | null): void { for (const name of ['ready', 'view', 'chosen', 'tapped', 'details']) delete chart?.dataset[name]; }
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
/** The points of one model by their row in its card, and that card with no level lit. */
export type Card = [points: Array<string | null>, html: string];
export type ReadyDrawings = { opened: string; /** Elements in the first drawing. */ size: number; changes: Record<string, Change[]>; /** For each axis. Linear and Log share them. */ cards: Record<string, Card[]>; /** What the chart says with any point chosen, beyond plain letters. scripts/page-weight.mjs checks that the small font files hold them. */ letters: string; /** Views and points without one, and why. */ left?: Record<string, string> };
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
/** Makes a model's card that of one point: its name for screen readers, and its row lit. `says` is what the point itself says. */
export function lightLevel(card: Element, row: number, says: string): void {
  card.setAttribute('aria-label', `${says.slice(0, says.lastIndexOf(': '))}, selected`);
  card.querySelectorAll('tr')[row + 1].setAttribute('data-on', '');
}
/** Marks the ids in a ready drawing, so they differ from those in the chart behind it. */
export const READY_IDS = 'ready';
const pointIn = (drawing: Element, id: string) => [...drawing.querySelectorAll<SVGElement>('[data-point]')].find((point) => point.dataset.point === id);
function readyDrawing(chart: Element, name: string, point?: string): Element | null {
  try {
    const { opened, size, changes, cards }: ReadyDrawings = JSON.parse(document.getElementById(READY)!.textContent!), holder = document.createElement('div');
    holder.innerHTML = chart.querySelector('astro-island>section')!.outerHTML.replace(/_r\d+R_/g, `_${READY_IDS}R_`);
    const drawing = holder.children[0], steps: string[] = [];
    if (drawing.querySelectorAll('*').length !== size) return null;
    for (let step = name; step !== opened; step = basisOf(step, opened)) steps.unshift(step);
    for (const step of steps) applyChanges(drawing, changes[step]);
    const mark = point && pointIn(drawing, point), card = cards[name.split(' ')[0]]?.find(([points]) => points.includes(point!));
    if (mark && card) {
      const dock = document.createElement('div');
      dock.innerHTML = card[1];
      lightLevel(dock.children[0], card[0].indexOf(point!), mark.getAttribute('aria-label')!);
      mark.classList.add('is-active');
      drawing.querySelector('.plot-canvas')!.after(dock.children[0]);
    }
    return drawing;
  } catch { return null; }
}

/** What a menu is called, without the count in it: "Exact data, 45 records" and "Exact data, 48 records" are one menu. */
const menuName = (menu: Element): string => menu.querySelector('summary')?.textContent?.split(/\d/)[0] ?? '';
const named = (element: Element): string => element.matches('summary') ? menuName(element.parentElement!) : element.textContent ?? '';
/** Swaps the drawing on screen for the other. The menus that were open and the focus go along. */
function swap(from: Element, to: Element, change: () => void): void {
  const open = [...from.querySelectorAll('details[open]')].map(menuName), focused = document.activeElement;
  // A chosen point has another class.
  const same = focused?.hasAttribute('data-point') ? 'data-point' : 'class';
  const next = focused && from.contains(focused) ? [...to.querySelectorAll<HTMLElement>(focused.tagName)].find((element) =>
    element.getAttribute(same) === focused.getAttribute(same) && named(element) === named(focused)) : undefined;
  to.querySelectorAll('details').forEach((menu) => { menu.open = open.includes(menuName(menu)); });
  change();
  next?.focus({ preventScroll: true });
}

const readyIn = (chart: Element): Element | null => chart.querySelector(`:scope>.${READY}`);
/** The chart's own drawing takes over from a ready one, once it shows the same view. */
export function takeOverView(chart = findChart()): void {
  const ready = chart && readyIn(chart), own = chart?.querySelector('astro-island');
  const details = chart && 'details' in chart.dataset, change = () => { ready?.remove(); release(chart); };
  if (ready && own) swap(ready, own, change); else change();
  if (details) own?.querySelector<HTMLElement>('.point-dock button')?.click();
}
/** The card of a point, when a ready drawing shows it. Its styles keep it to a phone. */
const dockIn = (chart: Element | null) => chart?.querySelector<HTMLElement>(`:scope>.${READY} .point-dock`);
const dockShown = (chart: Element | null): boolean => Boolean(dockIn(chart)?.offsetParent);
/** Whether the page stays where it is when the chart opens the card: it shows already, or the visitor scrolled on since the tap. */
export const staysPut = (chart = findChart()): boolean => dockShown(chart) || chart?.dataset.tapped !== String(window.scrollY);
/** False when there is no ready drawing to show. The chart then answers once it runs. */
function show(chart: HTMLElement, name: string, opened: string): boolean {
  const { chosen: point } = chart.dataset;
  if (name === opened && !point) { takeOverView(chart); chart.dataset.view = name; return true; }
  const drawing = readyDrawing(chart, name, point);
  if (!drawing) return false;
  const ready = document.createElement('div'), current = readyIn(chart);
  ready.className = READY;
  ready.append(drawing);
  swap(current ?? chart.querySelector('astro-island')!, ready, () => { chart.append(ready); current?.remove(); chart.dataset.view = name; chart.dataset.ready = ''; });
  return true;
}

/** What a visitor can press: an axis or a scale, a model's name, or the plot, where the closest point answers. A screen reader presses a point itself. */
const PRESSED = '[data-axis],[data-scale],[data-pin],[data-point],.plot-surface';
type Pressed = HTMLButtonElement | SVGElement;
const pressedIn = (target: unknown): Pressed | null => target instanceof Element ? target.closest<Pressed>(PRESSED) : null;
/** The point a tap on the plot means, by the chart's own rule (nearest-mark.ts). */
function pointAt(plot: Element, { clientX, clientY }: MouseEvent): string | null {
  const { left, top, width, height } = plot.getBoundingClientRect(), place = (mark: Element, across: string, down: string) => ({ x: parseFloat(mark.getAttribute(across)!) * width / 100, y: parseFloat(mark.getAttribute(down)!) * height / 100 });
  const points = [...plot.querySelectorAll<SVGElement>('[data-point]')].map((point) => ({ id: point.dataset.point!, ...place(point.querySelector('.point-mark')!, 'cx', 'cy') }));
  const end = (line: Element, at: 1 | 2) => { const { x, y } = place(line, `x${at}`, `y${at}`); return { x, y, id: points.find((point) => point.x === x && point.y === y)?.id ?? '' }; };
  return nearestMark(clientX - left, clientY - top, points, [...plot.querySelectorAll('.variant-link line')].map((line) => ({ points: [end(line, 1), end(line, 2)] })), TAP_REACH) || null;
}

/**
 * Runs inline, right after the chart and the changes for its ready drawings. On `window`, so it hears a press before
 * anything on the page. Until the chart takes over (pressedView), the view and the point last asked for stand on the
 * chart's element, drawn or not. So the last press always wins, also when the chart is rebuilt because something
 * rewrote the page.
 */
export function answerFirstPress(): void {
  const chart = findChart();
  if (!chart) return;
  const pressed = (kind: string) => chart.querySelector(`astro-island [data-${kind}][aria-pressed="true"]`)?.getAttribute(`data-${kind}`), opened = `${pressed('axis')} ${pressed('scale')}`;
  const root = document.documentElement.dataset, kept = TAKEN in chart.dataset ? null : keptView(chart);
  const draws = (name: string) => {
    const drawn = !('max' in root || 'off' in root) && show(chart, name, opened);
    // The card still there is for an earlier choice.
    if (!drawn) { dockIn(chart)?.remove(); readyIn(chart)?.querySelector('.is-active')?.classList.remove('is-active'); }
    return drawn;
  };
  // Without a ready drawing the default shows, and the chart still opens on the kept view.
  if (kept && !draws(viewName(kept))) delete chart.dataset.ready;
  const asked = () => chart.dataset.view ?? opened;
  /** The point's card, or none. A second tap closes it only when it can be seen: not on a wide screen or with Max on. */
  const choose = (point: string | null) => {
    const { dataset } = chart, open = dockShown(chart), next = point === dataset.chosen && open ? null : point;
    delete dataset.details;
    if (next) dataset.chosen = next; else delete dataset.chosen;
    dataset.tapped = String(window.scrollY);
    const name = dataset.view = asked();
    if (draws(name) && !open && dockShown(chart)) bringIntoView(dockIn(chart)!, 'nearest');
  };
  /** The same button in the chart's own drawing. */
  const own = ({ dataset: { axis, scale, pin } }: Pressed) => chart.querySelector<Pressed>(`astro-island ${axis ? `[data-axis="${axis}"]` : scale ? `[data-scale="${scale}"]` : pin ? `[data-pin="${pin}"]` : '.plot-surface'}`);
  const press = (element: Element | null | undefined, { clientX, clientY }: Partial<MouseEvent> = {}) => element?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX, clientY }));
  window.addEventListener('click', (event) => {
    const target = event.target as Element, button = pressedIn(target), taken = TAKEN in chart.dataset;
    if (!button || !chart.contains(button)) {
      const dock = dockIn(chart);
      if (taken || !dock) return;
      const control = dock.contains(target) && target.closest('button'), { chosen: point } = chart.dataset;
      if (!control) { if (dockShown(chart) && !target.closest?.(LEAVES_DOCK)) choose(null); return; }
      event.stopPropagation();
      // Details come with the chart. Closed from a keyboard, the focus goes back to the point.
      if (!control.hasAttribute('aria-label')) { chart.dataset.details = ''; return; }
      choose(null);
      if (event.detail === 0 && point) pointIn(readyIn(chart) ?? chart.querySelector('astro-island')!, point)?.focus();
      return;
    }
    if (button.hasAttribute('disabled')) return;
    const { axis, scale, pin, point: itself } = button.dataset, point = axis || scale ? null : pin ?? itself ?? pointAt(button.parentElement!, event);
    if (taken) {
      // The chart runs, but another drawing is still on screen.
      if (!button.closest('astro-island')) press(point ? pointIn(chart.querySelector('astro-island')!, point) : own(button));
      return;
    }
    event.stopPropagation();
    if (!axis && !scale) { if (point || dockShown(chart)) choose(point); return; }
    const was = asked(), [metric, now] = was.split(' '), name = viewName({ metric: axis ?? metric, scale: scale ?? now } as ChartView);
    // Another axis lets go of the point, as in the chart. Another scale keeps it.
    if (axis && chart.dataset.chosen) { delete chart.dataset.chosen; delete chart.dataset.details; if (name === was) draws(name); }
    if (name === was) return;
    // The heights held for the view from before a reload (chart-height.ts) are not this one's.
    if (draws(name)) chart.removeAttribute('style');
    chart.dataset.view = name;
    keepChoice(KEPT_AS, name, opened);
  }, true);
  window.addEventListener('keydown', (event) => {
    if (TAKEN in chart.dataset) return;
    const { point } = event.target instanceof SVGElement && chart.contains(event.target) ? event.target.dataset : {};
    if (point && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); choose(point); }
    if (event.key === 'Escape' && chart.dataset.chosen && !document.querySelector('[role="dialog"]')) choose(null);
  }, true);
  // What is held down while the chart takes over is gone when it is let go, and the browser then makes no click of it.
  let held: Pressed | null = null;
  const hold = (event: Event) => {
    const target = pressedIn(event.target);
    // A point has already answered when its key goes down.
    held = target?.dataset.point || event.type === 'keydown' && (event as KeyboardEvent).key !== ' ' ? null : target;
  };
  const letGo = (event: Event) => {
    const was = held, now = was && !was.isConnected ? own(was) : null;
    held = null;
    const { clientX, clientY } = event as PointerEvent, over = event.type === 'keyup' ? document.activeElement : document.elementFromPoint(clientX, clientY);
    if (now && pressedIn(over) === now) press(now, event as PointerEvent);
  };
  for (const type of ['pointerdown', 'keydown']) window.addEventListener(type, hold, true);
  for (const type of ['pointerup', 'keyup']) window.addEventListener(type, letGo, true);
}
