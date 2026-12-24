import { afterEach, beforeEach, expect, test } from 'bun:test';
import { readJson, withinLimit } from './lost-files';

type LostFiles = typeof import('./lost-files');
/** What a page load is to this code: a fresh copy of the module over the same tab's storage. */
let loadOrReload: LostFiles['loadOrReload'], keepOverReload: LostFiles['keepOverReload'], page = 0;
const openPage = async () => { ({ loadOrReload, keepOverReload } = await import(`./lost-files.ts?page=${page += 1}`) as LostFiles); };

const kept = new Map<string, string>(), before = { fetch: globalThis.fetch, sessionStorage: globalThis.sessionStorage, location: globalThis.location };
let reloads = 0, online = true;
beforeEach(async () => {
  await openPage();
  kept.clear(); reloads = 0; online = true;
  const storage = { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => { kept.set(key, value); }, removeItem: (key: string) => { kept.delete(key); } };
  const answer = async () => { if (!online) throw new TypeError('offline'); return new Response('', { status: 200 }); };
  for (const [name, value] of Object.entries({ sessionStorage: storage, fetch: answer, location: { href: 'https://site.test/', reload: () => { reloads += 1; } } })) Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
});
afterEach(() => { for (const [name, value] of Object.entries(before)) Object.defineProperty(globalThis, name, { value, configurable: true, writable: true }); });

const gone = () => { let asked = 0; return { load: async () => { asked += 1; throw new Error('404'); }, asked: () => asked }; };
/** A load that ends in a reload never settles: the page is on its way out. */
const settles = (work: Promise<unknown>) => Promise.race([work.then(() => 'loaded', () => 'failed'), Bun.sleep(20).then(() => 'reloading')]);

test('a file that comes back on the second try needs no reload', async () => {
  let asked = 0;
  expect(await loadOrReload('usage', async () => { asked += 1; if (asked === 1) throw new Error('blip'); return 'data'; })).toBe('data');
  expect(reloads).toBe(0);
});

test('a file that is gone: asks twice, reloads once, and the page after it says so instead of reloading again', async () => {
  const old = gone(), next = gone();
  expect(await settles(loadOrReload('usage', old.load))).toBe('reloading');
  expect([old.asked(), reloads]).toEqual([2, 1]);
  for (let visit = 0; visit < 3; visit++) { await openPage(); expect(await settles(loadOrReload('usage', next.load))).toBe('failed'); }
  expect(reloads).toBe(1);
});

test('once the file loads, a later build may be met the same way', async () => {
  await settles(loadOrReload('usage', gone().load));
  await openPage();
  await loadOrReload('usage', async () => 'data');
  expect(await settles(loadOrReload('usage', gone().load))).toBe('reloading');
  expect(reloads).toBe(2);
});

// Opening the task section and picking a value at once are two loads.
test('loads that fail together share one reload', async () => {
  const both = [loadOrReload('tasks', gone().load), loadOrReload('tasks', gone().load)].map(settles);
  expect(await Promise.all(both)).toEqual(['reloading', 'reloading']);
  expect(await settles(loadOrReload('usage', gone().load))).toBe('reloading');
  expect(reloads).toBe(1);
  // Each has had its one reload, so if either file is still gone the next page says so.
  await openPage();
  for (const name of ['tasks', 'usage']) expect(await settles(loadOrReload(name, gone().load))).toBe('failed');
});

test('never reloads offline, for something no longer wanted, or where the mark cannot be kept', async () => {
  online = false;
  expect(await settles(loadOrReload('usage', gone().load))).toBe('failed');
  expect(kept.size).toBe(0);
  online = true;
  expect(await settles(loadOrReload('tasks', gone().load, () => false))).toBe('failed');
  sessionStorage.setItem = () => {};
  expect(await settles(loadOrReload('usage', gone().load))).toBe('failed');
  expect(reloads).toBe(0);
});

// The usage chart's reload closed the task section a visitor had just opened.
test('a reload for one section keeps what was set up in another, for the next page only', async () => {
  let open = false;
  const note = () => (open ? 'coding 5' : null);
  expect(keepOverReload('tasks', note)).toBeNull();
  open = true;
  await settles(loadOrReload('usage', gone().load));
  await openPage();
  expect(keepOverReload('tasks', note)).toBe('coding 5');
  await openPage();
  expect(keepOverReload('tasks', note)).toBeNull();
});

test('a section that was closed leaves nothing', async () => {
  keepOverReload('tasks', () => null);
  await settles(loadOrReload('usage', gone().load));
  await openPage();
  expect(keepOverReload('tasks', () => null)).toBeNull();
});

test('a request that hangs is given up, without asking again or reloading', async () => {
  let asked = 0;
  const hang = () => { asked += 1; return withinLimit(new Promise(() => {}), 5); };
  expect(await loadOrReload('usage', hang).catch((error) => error.name)).toBe('TimeoutError');
  expect([asked, reloads]).toEqual([1, 0]);
});

test('an answer that is not OK counts as a failure', async () => {
  globalThis.fetch = (async () => new Response('', { status: 404 })) as unknown as typeof fetch;
  expect(await readJson('/gone.json').catch((error) => error.message)).toContain('404');
});
