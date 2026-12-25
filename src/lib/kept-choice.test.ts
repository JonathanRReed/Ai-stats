import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { barFilterParam, barFilterScript } from './bar-filter';
import { holdBlock, KEPT } from './kept-choice';
import { parse, type TinyElement } from './tiny-dom';

/** A page's history entry, as the browser keeps it. The module is loaded anew for each visit. */
const globals = ['history', 'addEventListener'] as const, before = globals.map((name) => Object.getOwnPropertyDescriptor(globalThis, name));
let state: unknown = null, address = '', entries = 0, hashchange: () => void = () => {}, visits = 0, heard: Record<string, () => void> = {};
beforeEach(() => {
  state = null; heard = {}; entries = 0; delete (globalThis as { keptChoices?: unknown }).keptChoices;
  Object.defineProperty(globalThis, 'history', { configurable: true, value: { get state() { return state; }, replaceState: (next: unknown, _: string, url = '') => { state = structuredClone(next); address = url; }, pushState: () => { entries += 1; } } });
  Object.defineProperty(globalThis, 'addEventListener', { configurable: true, value: (type: string, run: () => void) => { heard[type] = run; if (type === 'hashchange') hashchange = run; } });
});
afterEach(() => { globals.forEach((name, index) => { if (before[index]) Object.defineProperty(globalThis, name, before[index]); else delete (globalThis as Record<string, unknown>)[name]; }); });
const visit = (): Promise<typeof import('./kept-choice')> => { delete (globalThis as { keptChoices?: unknown }).keptChoices; return import(`./kept-choice.ts?visit=${++visits}`); };

describe('a choice kept in the history entry', () => {
  test('is there after a reload, and a new visit has none', async () => {
    state = { other: 'stays' };
    (await visit()).keepChoice('usage-days', '7', '30');
    const again = await visit();
    expect(again.keptChoice('usage-days', ['7', '90'])).toBe('7');
    expect(state).toEqual({ other: 'stays', kept: { 'usage-days': '7' } });
    expect(entries).toBe(0);
    state = null;
    expect((await visit()).keptChoice('usage-days', ['7', '90'])).toBeNull();
  });
  test('the default leaves nothing behind, and the other choices stay', async () => {
    const page = await visit();
    page.keepChoice('usage-days', '7', '30'); page.keepChoice('usage-measure', 'volume', 'share'); page.keepChoice('usage-days', '30', '30');
    expect(state).toEqual({ kept: { 'usage-measure': 'volume' } });
  });
  test('follows a link to a place on the same page, which makes a new entry', async () => {
    (await visit()).keepChoice('board', 'gpqa', 'aa_intelligence_index');
    state = null; hashchange();
    expect((await visit()).keptChoice('board', ['gpqa'])).toBe('gpqa');
  });
  test('goes along with such a link before any script file has arrived, also what the page does not use yet', async () => {
    state = { kept: { board: 'gpqa', 'usage-days': '7', 'usage-measure': 'volume' } };
    // The inline script alone, then the link, then the modules.
    new Function(`return ${KEPT}`)();
    state = null; hashchange();
    expect(state as unknown).toEqual({ kept: { board: 'gpqa', 'usage-days': '7', 'usage-measure': 'volume' } });
    const late: typeof import('./kept-choice') = await import(`./kept-choice.ts?visit=${++visits}`);
    expect([late.keptChoice('usage-days', ['7', '90']), late.keptChoice('usage-measure', ['volume'])]).toEqual(['7', 'volume']);
  });
  test('writes nothing on such a link when nothing was chosen', async () => {
    (await visit()).keptChoice('board', ['gpqa']);
    state = null; hashchange();
    expect(state).toBeNull();
  });
  test('takes only what the page offers', async () => {
    for (const bad of [{ kept: { board: 'made-up' } }, { kept: { board: 7 } }, { kept: null }, { kept: 'gpqa' }, 'gpqa', { kept: ['gpqa'] }]) {
      state = bad;
      expect((await visit()).keptChoice('board', ['gpqa', 'hle'])).toBeNull();
    }
    state = {};
    expect((await visit()).keptChoice('constructor', ['gpqa'])).toBeNull();
  });
});

describe('a block that waits for a kept choice', () => {
  /** A block with two buttons, the first one pressed, after an inline script that asks for `pending`. `read` is the browser reading on. */
  const open = (pending: string, { type = 'back_forward', saved = '640' as string | Error, search = '', kept = {} as unknown, when = 'true', after = undefined as string | undefined, forget = '' } = {}) => {
    const section = parse('<section></section>').children[0], timers: (() => void)[] = [], undone: string[] = [], limits = [{ animationName: 'keeping-limit', currentTime: 900 }, { animationName: 'other', currentTime: 900 }];
    const block = parse('<div data-hold="latency"><p><button aria-pressed="true">Some</button><button aria-pressed="false">All</button></p><p><b aria-pressed="false">Volume</b></p></div>').children[0];
    const style = { minHeight: '' };
    Object.assign(block, { style });
    let seen: (isIntersecting: boolean) => void = () => {}, changed: (() => void) | null = null, parsed = () => {}, tick: (() => void) | null = null;
    class Observer { constructor(run: (entries: { isIntersecting: boolean }[], observer: Observer) => void) { seen = (isIntersecting) => run([{ isIntersecting }], this); } observe() {} disconnect() {} }
    class Reading { constructor(private run: () => void) {} observe() { changed = this.run; } disconnect() { changed = null; } }
    state = { kept }; delete (globalThis as { keptChoices?: unknown }).keptChoices;
    new Function('document', 'location', 'performance', 'sessionStorage', 'IntersectionObserver', 'MutationObserver', 'setTimeout', 'setInterval', 'clearInterval', 'undone', holdBlock(when, pending, after, forget))(
      { currentScript: { parentNode: section }, addEventListener: (_: string, run: () => void) => { parsed = run; }, getAnimations: () => limits }, { search, pathname: '/market', hash: '#latency' }, { getEntriesByType: () => [{ type }] },
      { getItem: (key: string) => { if (saved instanceof Error) throw saved; return key.endsWith('/market:latency') ? saved : null; } }, Observer, Reading, (run: () => void) => { timers.push(run); }, (run: () => void) => { tick = run; return 1; }, () => { tick = null; }, undone);
    const read = (element: TinyElement, into = section) => { into.append(element); changed?.(); };
    read(parse('<p>Before</p>').children[0]);
    read(block);
    return { block, read, reading: () => changed !== null, end: () => parsed(), limits, tick: () => tick?.(), ticking: () => tick !== null, timers, undone, scroll: (isIntersecting: boolean) => seen(isIntersecting),
      now: () => [block.dataset.keeping, style.minHeight, block.querySelectorAll('button').map((button) => button.getAttribute('aria-pressed')).join()] };
  };
  const ALL = 'search.get("records")==="all"?["chart key",[block.querySelectorAll("button")[1]],function(){undone.push("menu")}]:null';
  const DEFAULT = [undefined, '', 'true,false'], HELD = ['chart key', '640px', 'false,true'];
  test('names the parts that wait, presses the button and has the height it had', () => {
    expect(open(ALL, { search: '?records=all' }).now()).toEqual(HELD);
    expect(open('kept.board?["rows",[]]:null', { kept: { board: 'gpqa' } }).now()).toEqual(['rows', '640px', 'true,false']);
  });
  test('is left alone when the default is what the visitor wants', () => {
    for (const search of ['', '?records=junk', '?lab=Google']) expect(open(ALL, { search }).now()).toEqual(DEFAULT);
  });
  test('gets no height on a new visit or from a bad value', () => {
    expect(open(ALL, { search: '?records=all', type: 'navigate' }).now()[1]).toBe('');
    for (const saved of ['-5', '1e9', 'red;}', 'NaN', '']) expect(open(ALL, { search: '?records=all', saved }).now()[1], saved).toBe('');
  });
  test('goes back to the default, controls included, if its script never comes once it is on the screen', () => {
    const page = open(ALL, { search: '?records=all' });
    page.scroll(false);
    expect(page.timers).toHaveLength(0);
    page.scroll(true); page.timers[0]();
    expect([page.now(), page.undone]).toEqual([DEFAULT, ['menu']]);
  });
  test('keeps what its script drew when the wait runs out after that', () => {
    const page = open(ALL, { search: '?records=all' });
    page.scroll(true);
    delete page.block.dataset.keeping;
    page.timers[0]();
    expect([page.now()[2], page.undone]).toEqual(['false,true', []]);
  });
  test('comes back when storage is blocked and no script ever arrives', () => {
    const page = open(ALL, { search: '?records=all', saved: new Error('The operation is insecure.') });
    expect(page.now()).toEqual(['chart key', '', 'false,true']);
    page.scroll(true); page.timers[0]();
    expect([page.now(), page.undone]).toEqual([DEFAULT, ['menu']]);
  });
  test('has its limit in page.css start again until it is on the screen, and no longer', () => {
    const page = open(ALL, { search: '?records=all' }), at = () => page.limits.map(({ currentTime }) => currentTime);
    expect(at()).toEqual([0, 900]);
    page.limits[0].currentTime = 700; page.tick();
    expect([at(), page.ticking()]).toEqual([[0, 900], true]);
    page.limits[0].currentTime = 700; page.scroll(true);
    expect([at(), page.ticking()]).toEqual([[0, 900], false]);
  });
  test('is shown again by page.css alone, a little after the script gives up, also with reduced motion', async () => {
    const css = await Bun.file(new URL('../styles/page.css', import.meta.url)).text(), gives = Number(holdBlock('1', 'null').match(/\},(\d+)\)\}\)\.observe\(block\)/)![1]);
    const hiding = [...css.matchAll(/(?:^|\})([^{}]*\[data-keeping[^{}]*)\{([^{}]*visibility: hidden[^{}]*)\}/g)];
    expect(hiding.length).toBeGreaterThan(0);
    for (const [, , rule] of hiding) {
      const wait = Number(rule.match(/animation: keeping-limit \d+ms ([\d.]+)s forwards !important/)?.[1]) * 1000;
      expect(wait).toBeGreaterThan(gives); expect(wait).toBeLessThanOrEqual(gives + 1500);
    }
    expect(css).toContain('@keyframes keeping-limit { to { visibility: visible; } }');
  });
  test('gives its component the buttons as the server drew them, and never touches them again', async () => {
    const page = open(ALL, { search: '?records=all' }), { takeOver, drawn } = await visit(), lost: string[] = [];
    const element = page.block as unknown as Element;
    expect(takeOver(element, () => { lost.push('lost'); })).toBe(true);
    expect(page.now()).toEqual(['chart key', '640px', 'true,false']);
    // The component presses "All" itself. The wait then runs out.
    page.block.querySelectorAll('button').forEach((button, index) => { button.setAttribute('aria-pressed', String(index === 1)); });
    page.scroll(true); page.timers[0]();
    expect([page.now(), page.undone, lost]).toEqual([[undefined, '', 'false,true'], [], ['lost']]);
    drawn(element);
    expect(takeOver(element)).toBe(false);
  });
  test('shows the default when the page ends before its controls', () => {
    const page = open(ALL, { search: '?records=all', after: '.legend' });
    page.end();
    expect([page.now(), page.reading()]).toEqual([DEFAULT, false]);
  });
  test('shows the default at once when it is pressed during the wait, and forgets the choice', () => {
    const page = open(ALL, { search: '?lab=Google&records=all', kept: { board: 'gpqa' }, forget: 'search.delete("records")' }), [some, all] = page.block.querySelectorAll('button');
    const press = (target: TinyElement) => page.block.heard.filter(([type]) => type === 'click').forEach(([, run]) => (run as (event: unknown) => void)({ target }));
    press(all);
    expect(page.now()).toEqual(HELD);
    press(some);
    expect([page.now(), address, state]).toEqual([DEFAULT, '/market?lab=Google#latency', { kept: { board: 'gpqa' } }]);
    // The wait is over, so nothing hides or changes any more.
    page.scroll(true); page.timers[0](); press(some);
    expect(page.now()).toEqual(DEFAULT);
  });
  test('waits on for the choice that is left when the default of another is pressed', () => {
    const TWO = 'kept.days||kept.volume?[kept.days?"chart figures":"chart",[kept.days&&block.querySelectorAll("button")[1],kept.volume&&block.querySelectorAll("b")[0]].filter(Boolean)]:null';
    const page = open(TWO, { kept: { days: '7', volume: 'on' }, forget: 'delete kept.days' }), [some] = page.block.querySelectorAll('button');
    page.block.heard.filter(([type]) => type === 'click').forEach(([, run]) => (run as (event: unknown) => void)({ target: some }));
    expect([page.now(), state]).toEqual([['chart', '640px', 'true,false'], { kept: { volume: 'on' } }]);
    expect(page.block.querySelector('b')!.getAttribute('aria-pressed')).toBe('true');
  });
  test('prints the default with its buttons, and waits on for the kept choice after that', async () => {
    const page = open(ALL, { search: '?records=all' }), { takeOver } = await visit();
    heard.beforeprint();
    expect([page.now(), page.undone]).toEqual([DEFAULT, ['menu']]);
    // The dialog can stay open for long. The limits start again after it.
    page.tick(); heard.afterprint(); page.limits[0].currentTime = 700; page.tick();
    expect([page.now(), page.limits[0].currentTime]).toEqual([HELD, 0]);
    // Once its component draws the buttons, only that changes them.
    const lost: string[] = [];
    takeOver(page.block as unknown as Element, () => { lost.push('lost'); });
    heard.beforeprint(); heard.afterprint();
    expect([page.now(), lost]).toEqual([DEFAULT, ['lost']]);
  });
  test('prints like any other page when nothing waits', () => {
    const page = open(ALL, { search: '?records=all' });
    delete page.block.dataset.keeping;
    heard.beforeprint(); heard.afterprint();
    expect(page.now()[2]).toBe('false,true');
  });
  test('is never hidden on paper, whatever its scripts do', async () => {
    const css = (await Bun.file(new URL('../styles/page.css', import.meta.url)).text()).replace(/\/\*[^]*?\*\//g, ''), paper = css.match(/@media print \{\s*([^}]*)\{ visibility: visible !important; \}/)![1];
    const hidden = [...css.matchAll(/([^{}]*\[data-keeping[^{}]*)\{[^{}]*visibility: hidden/g)].map(([, selector]) => selector).join();
    const parts = [...new Set([...hidden.matchAll(/\.[\w-]+(?: > p)?|#[\w-]+/g)].map(([part]) => part))];
    expect(parts.length).toBeGreaterThan(8);
    for (const part of parts) expect(paper).toContain(part);
  });
  test('looks no further when nothing was asked for', () => {
    const when = 'kept.board||search.get("records")==="all"';
    for (const [search, kept] of [['', null], ['?records=junk', {}], ['?utm=x', 'gpqa']] as const) {
      const page = open(ALL, { when, search, kept });
      expect([page.reading(), page.now()]).toEqual([false, DEFAULT]);
    }
    expect(open(ALL, { when, search: '?records=all' }).now()).toEqual(HELD);
  });
  test('waits while its controls are still being read, then sets them and stops looking', () => {
    for (const [search, end] of [['?records=all', HELD], ['?records=junk', DEFAULT]] as const) {
      const page = open(ALL, { search, after: '.legend' });
      expect([page.now()[0], page.reading()]).toEqual(['soon', true]);
      page.read(parse('<ul class="legend"></ul>').children[0], page.block);
      expect([page.now(), page.reading()]).toEqual([[...end], false]);
    }
  });
  test('reads an entry with no state', () => {
    expect(new Function(`return ${KEPT}`)()).toEqual({});
  });
});

describe('the filter over a benchmark’s bars', () => {
  const NAMES = ['Claude Opus 5.6 Anthropic', 'GPT-6.3 Astra OpenAI', 'Gemini 4 Neon Google', 'Gemini Helium Google'];
  const row = (name: string) => `<li class="bench-bar-row"><span class="bench-bar-name">${name}</span></li>`;
  const open = (search: string, index = 0) => {
    const frame = parse(`<div class="bench-bars-frame"><div class="bench-filter"><input type="search" value="" /><span role="status"></span></div><ol>${NAMES.slice(0, 2).map(row).join('')}</ol><details class="bench-bars-more"><summary>More</summary><ol>${NAMES.slice(2).map(row).join('')}</ol></details></div>`).children[0];
    const input = frame.querySelector('input')!;
    Object.defineProperty(input, 'value', { value: '', writable: true });
    Object.assign(frame, { hasAttribute: (name: string) => frame.attributes.has(name) });
    Object.assign(frame.querySelector('details')!, { open: false });
    new Function('document', 'location', barFilterScript(index))({ currentScript: { previousElementSibling: frame } }, { search });
    return { frame, input: input as TinyElement & { value: string }, shown: () => frame.querySelectorAll('.bench-bar-row').filter((item) => !item.hidden).map((item) => item.textContent), status: () => frame.querySelector('.bench-filter span')!.textContent };
  };
  test('is on at once for a filter in the address, folded rows included', () => {
    const page = open('?q=+gemini+&off=low');
    expect([page.input.value, page.status(), page.shown()]).toEqual(['gemini', '2 of 4', NAMES.slice(2)]);
  });
  test('leaves a page without one alone', () => {
    for (const search of ['', '?q=', '?q=%20%20', '?q2=gemini']) expect(open(search).shown()).toEqual(NAMES);
  });
  test('treats the address as words, never as markup', () => {
    const page = open(`?q=${encodeURIComponent('<img src=x onerror=1>')}`);
    expect([page.status(), page.shown(), page.frame.querySelectorAll('img')]).toEqual(['No matches', [], []]);
  });
  test('keeps two score groups apart, and filters again when the levels change the rows', () => {
    expect([0, 1, 2].map(barFilterParam)).toEqual(['q', 'q2', 'q3']);
    const page = open('?q=gemini&q2=openai', 1);
    expect(page.shown()).toEqual([NAMES[1]]);
    page.frame.querySelector('ol')!.append(parse(row('GPT-6 Luna OpenAI')).children[0]);
    page.frame.dispatchEvent({ type: 'levels-drawn' });
    expect(page.status()).toBe('2 of 5');
  });
});
