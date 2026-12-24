import { afterEach, beforeEach, expect, test } from 'bun:test';
import { keepEarlyTaps } from '../src/lib/early-taps';

/** Just enough of an element for the selectors early-taps.ts uses: a tag, a class, a role and a parent. */
class FakeElement extends EventTarget {
  className = ''; textContent = ''; attributes: Record<string, string> = {}; children: FakeElement[] = []; presses = 0;
  constructor(readonly tagName: string, readonly parent?: FakeElement, set: Partial<Pick<FakeElement, 'className' | 'attributes'>> = {}) {
    super(); Object.assign(this, set); parent?.children.push(this);
  }
  hasAttribute(name: string) { return name in this.attributes; }
  getAttribute(name: string) { return name === 'class' ? this.className : this.attributes[name] ?? null; }
  get parentElement() { return this.parent; }
  querySelector(selector: string): FakeElement | null { return this.children.find((child) => child.matches(selector)) ?? null; }
  matches(selector: string): boolean {
    return selector.split(',').some((one) => {
      const [, tag, role, name, not] = /^([\w-]*)(?:\[([\w-]+)(?:="\w+")?\])?(?:\.([\w-]+))?(?::not\(\.([\w-]+)\))?$/.exec(one)!, classes = this.className.split(' ');
      return (!tag || tag === this.tagName) && (!role || role in this.attributes) && (!name || classes.includes(name)) && !(not && classes.includes(not));
    });
  }
  closest(selector: string): FakeElement | null { return this.matches(selector) ? this : this.parent?.closest(selector) ?? null; }
  querySelectorAll(tag: string): FakeElement[] { return this.children.flatMap((child) => [...(child.tagName === tag ? [child] : []), ...child.querySelectorAll(tag)]); }
  override dispatchEvent(event: Event) { if (event.type === 'click') this.presses += 1; return super.dispatchEvent(event); }
}

const before = { document: globalThis.document, Element: globalThis.Element, MouseEvent: globalThis.MouseEvent, requestAnimationFrame: globalThis.requestAnimationFrame };
let tap: (target: FakeElement) => void;
beforeEach(() => {
  Object.assign(globalThis, {
    Element: FakeElement, MouseEvent: Event, requestAnimationFrame: (run: () => void) => run(),
    document: { addEventListener: (_: string, listen: (event: { target: FakeElement }) => void) => { tap = (target) => listen({ target }); } },
  });
  keepEarlyTaps();
});
afterEach(() => { Object.assign(globalThis, before); });

const chart = () => new FakeElement('astro-island', undefined, { attributes: { ssr: '' } });
const wake = (island: FakeElement) => { island.attributes = {}; island.dispatchEvent(new Event('astro:hydrate')); };

test('presses a button once when its chart wakes, however often it was tapped', () => {
  const island = chart(), button = new FakeElement('button', island);
  tap(button); tap(button);
  expect(button.presses).toBe(0);
  wake(island);
  expect(button.presses).toBe(1);
});

test('leaves a button alone once its chart is awake', () => {
  const island = chart(), button = new FakeElement('button', island);
  island.attributes = {};
  tap(button);
  wake(island);
  expect(button.presses).toBe(0);
});

// The page answers this one itself before any script file loads (MAX_BOOT). A second press would undo the choice.
test('never presses the Max button again', () => {
  const island = chart(), button = new FakeElement('button', island, { className: 'eco-btn max-toggle' });
  tap(button);
  wake(island);
  expect(button.presses).toBe(0);
});

test('a tap on the still drawing reaches the same button of the live one', () => {
  const pair = new FakeElement('div'), island = new FakeElement('astro-island', pair, { attributes: { ssr: '' } });
  const live = new FakeElement('button', island, { className: 'axis' }), still = new FakeElement('div', pair, { className: 'max-still' });
  tap(new FakeElement('button', still, { className: 'axis' }));
  wake(island);
  expect(live.presses).toBe(1);
});

// A press on an axis swaps the drawing under the finger, so an impatient visitor taps two elements that are one button.
test('taps on a drawing that stands in wait until it is gone, and two for one button count once', () => {
  const pair = new FakeElement('div'), island = new FakeElement('astro-island', pair, { attributes: { ssr: '' } });
  const live = new FakeElement('button', island, { className: 'pareto' }), ready = new FakeElement('div', pair, { className: 'first-press' });
  const frames: Array<() => void> = [];
  globalThis.requestAnimationFrame = (run) => frames.push(() => run(0));
  tap(live);
  tap(new FakeElement('button', ready, { className: 'pareto' }));
  wake(island);
  frames.shift()!();
  expect(live.presses).toBe(0);
  pair.children.pop();
  frames.shift()!();
  expect(live.presses).toBe(1);
  expect(frames).toHaveLength(0);
});

test('a tap on a point of a ready drawing reaches that point of the live chart', () => {
  const pair = new FakeElement('div'), island = new FakeElement('astro-island', pair, { attributes: { ssr: '' } });
  const ready = new FakeElement('div', pair, { className: 'first-press' }), point = (id: string, within: FakeElement) => new FakeElement('g', within, { attributes: { role: 'button', 'data-point': id } });
  point('a', island);
  tap(point('b', ready));
  // The live chart draws the pressed view before it wakes the taps, with points it did not have.
  const live = point('b', island);
  pair.children.pop();
  wake(island);
  expect(live.presses).toBe(1);
});
