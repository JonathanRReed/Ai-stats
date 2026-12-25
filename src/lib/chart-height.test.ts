import { afterAll, expect, test } from 'bun:test';
import { HOLD_HEIGHT, KEEP_HEIGHT } from './chart-height';

const saved = new Map<string, string>();
type Visit = { off?: string; max?: string; width?: number; overview?: string; key?: number; chart?: number; live?: boolean; waits?: boolean; opened?: boolean };
/** One load of Home: the heights it is held at, and then the page is left with the key and the chart at `key` and `chart`. */
const visit = ({ off = 'low', max, width = 390, overview, key = 264, chart = 1022, live = true, waits = false, opened = false }: Visit = {}) => {
  const held: Record<string, string> = {}, dataset: Record<string, string> = { ...(off ? { off } : {}), ...(max ? { max } : {}) };
  let leave = () => {};
  Object.assign(globalThis, { keptChoices: { overview } });
  const island = { offsetHeight: chart, querySelector: (path: string) => path.includes('.family-key') ? waits && path.includes(':not([data-wait])') ? null : { offsetHeight: key } : opened ? {} : null };
  const page = { documentElement: { dataset }, currentScript: { parentElement: { style: { setProperty: (name: string, value: string) => { held[name] = value; } } } }, querySelector: () => island };
  const run = (script: string) => new Function('document', 'innerWidth', 'sessionStorage', 'addEventListener', script)(page, width,
    { getItem: (name: string) => saved.get(name) ?? null, setItem: (name: string, value: string) => saved.set(name, value) }, (_: string, listener: () => void) => { leave = listener; });
  run(HOLD_HEIGHT);
  run(KEEP_HEIGHT);
  if (live) dataset.chartLive = '';
  leave();
  return held;
};
afterAll(() => { delete (globalThis as { keptChoices?: unknown }).keptChoices; });
const both = { '--key-height': '264px', '--chart-height': '1022px' };

test('the chart and its key keep their height over a reload, for the same levels, width and view', () => {
  expect([visit(), visit()]).toEqual([{}, both]);
  for (const other of [{ off: 'high' }, { max: '1' }, { width: 844 }, { overview: 'task-time log' }]) expect([visit(other), visit()]).toEqual([{}, {}]);
  // Also for a kept view with the default levels, as Token price has no ready drawing.
  const price = { off: '', overview: 'cost-intelligence log' };
  expect([visit(price), visit(price)]).toEqual([{}, both]);
  // A wide screen has no key under the chart.
  expect([visit({ width: 1440, key: 0 }), visit({ width: 1440, key: 0 })]).toEqual([{}, { '--chart-height': '1022px' }]);
});

test('nothing is saved for the default, before the chart shows the choice, or with something opened or picked on it', () => {
  saved.clear();
  for (const other of [{ off: '' }, { live: false }, { waits: true }, { opened: true }]) { visit(other); expect(saved.size).toBe(0); }
  for (const value of ['||', 'x|x|', '-5|99999|390,,low,']) { saved.set('aistats:height:chart', value); expect(visit({ live: false })).toEqual({}); }
});
