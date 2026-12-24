import { expect, test } from 'bun:test';
import { EXPLORE_PARAMS } from './explore-link';
import { FILTER_ROWS, pressSort, readRivals, RIVAL_PARAMS, rivalsPath, rivalTerms, writeRivals } from './rival-list';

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

/** Runs the inline filter on a made-up page. The first model is the one the rest are compared with, so its row is hidden. */
function openOn(search: string) {
  const names = ['claude opus 5.6 anthropic', 'gemini 4 neon google', 'gpt-6.2 sol openai', 'gemini helium google', 'vsegpt versus-lab'];
  const rows = names.map((q, index) => ({ dataset: { q }, hidden: index === 0, past: index > 2, classList: { remove: () => { rows[index].past = false; } } }));
  const status = { textContent: '' }, html = { dataset: { filtering: '1' } as Record<string, string> };
  const rest = { hidden: false, previousElementSibling: { querySelectorAll: () => rows } };
  const page = { currentScript: { previousElementSibling: rest }, documentElement: html,
    getElementById: (id: string) => id === 'rivals-status' ? status : { value: new URLSearchParams(search).get('q') ?? '' } };
  new Function('document', 'location', FILTER_ROWS)(page, { search });
  return { shown: names.filter((_, index) => !rows[index].hidden && !rows[index].past), held: 'filtering' in html.dataset, status: status.textContent, rest: !rest.hidden };
}
test('a search link opens on its own rows, before the page script arrives', () => {
  expect(openOn('?q=gemini')).toEqual({ shown: ['gemini 4 neon google', 'gemini helium google'], held: false, status: '2 of 4 rivals', rest: false });
  // The chosen model stays out of its own rivals, and a row past the first twenty is found too.
  expect(openOn('?q=Claude').status).toBe('No rival matches “Claude”');
  expect(openOn('?q=vs%20helium%20Google').shown).toEqual(['gemini helium google']);
  // No search leaves the page as it came. A sort still waits for the script, because the order would change.
  expect(openOn('')).toMatchObject({ shown: ['gemini 4 neon google', 'gpt-6.2 sol openai'], status: '', rest: true });
  expect(openOn('?q=gemini&sort=cost')).toMatchObject({ held: true, status: '2 of 4 rivals' });
});
test('the inline filter reads a search the way the page script does', () => {
  for (const query of ['Gemini', 'opus vs gemini', 'versus', '  sol   OpenAI ']) {
    const terms = rivalTerms(query), rows = ['gemini 4 neon google', 'gpt-6.2 sol openai', 'gemini helium google', 'vsegpt versus-lab'];
    if (terms.length) expect(openOn('?q=' + encodeURIComponent(query)).shown).toEqual(rows.filter((row) => terms.every((term) => row.includes(term))));
    else expect(openOn('?q=' + encodeURIComponent(query)).status).toBe('');
  }
});
