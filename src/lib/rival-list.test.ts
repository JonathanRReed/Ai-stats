import { expect, test } from 'bun:test';
import { EXPLORE_PARAMS } from './explore-link';
import { pressSort, readRivals, RIVAL_PARAMS, rivalsPath, writeRivals } from './rival-list';

const slugs = new Set(['claude-opus-5-6', 'step-5']);
const read = (search: string) => readRivals(new URLSearchParams(search), slugs);

test("Compare's parameters are never ones that send a link on to Explore", () => {
  expect(RIVAL_PARAMS.filter((key) => EXPLORE_PARAMS.includes(key))).toEqual([]);
});

test('a shared address brings the same view back', () => {
  const state = { vs: 'step-5', sort: 'cost', dir: 'desc', grid: 'speed' } as const;
  const address = writeRivals('https://x.test/compare?q=claude#grid', state);
  expect(address).toBe('/compare?q=claude&vs=step-5&sort=cost&dir=desc&grid=speed#grid');
  expect(read(address.split('?')[1].split('#')[0])).toEqual(state);
  expect(read(rivalsPath('step-5').split('?')[1]).vs).toBe('step-5');
});

test('defaults stay out of the address and bad values fall back', () => {
  expect(writeRivals('https://x.test/compare?vs=step-5&sort=cost', read(''))).toBe('/compare');
  expect(read('vs=gone&sort=nope&dir=up&grid=x')).toEqual({ vs: '', sort: 'index', dir: 'desc', grid: 'index' });
});

test('a new column opens best first and a second press turns it round', () => {
  const cost = pressSort(read(''), 'cost');
  expect([cost.sort, cost.dir]).toEqual(['cost', 'asc']);
  expect(pressSort(cost, 'cost').dir).toBe('desc');
  expect(pressSort(cost, 'speed').dir).toBe('desc');
});
