import { expect, test } from 'bun:test';
import { holdStatus, PREFILL_SEARCH, queryFromUrl, urlWithQuery } from './search-field';

test('the query round-trips through ?q= and keeps the hash and other parameters', () => {
  expect(urlWithQuery('https://x.test/models?view=1#openai', 'claude opus')).toBe('/models?view=1&q=claude+opus#openai');
  expect(queryFromUrl('https://x.test/models?view=1&q=claude+opus#openai')).toBe('claude opus');
});
test('a blank query removes the parameter and reads back as none', () => {
  expect(urlWithQuery('https://x.test/models?q=old#a', '   ')).toBe('/models#a');
  expect(queryFromUrl('https://x.test/models?q=%20')).toBeNull();
  expect(queryFromUrl('https://x.test/models')).toBeNull();
});
test('the search box is filled from ?q= before the page script runs, and never over a restored value', () => {
  const fill = (search: string, value: string) => {
    const box = { value };
    new Function('location', 'document', PREFILL_SEARCH)({ search }, { currentScript: { previousElementSibling: { querySelector: () => box } } });
    return box.value;
  };
  expect(fill('?q=claude', '')).toBe('claude');
  expect(fill('?q=claude', 'typed')).toBe('typed');
  expect(fill('?q=%20', '')).toBe('');
  expect(fill('', '')).toBe('');
});

test('a link that filters holds the status line before the list script runs, and only then', () => {
  const held = (search: string) => {
    const line = { innerHTML: '' }, options: Record<string, string[]> = { effort: ['', 'best', '6'], days: ['', '30'] };
    new Function('location', 'document', holdStatus({ effort: 'effort', days: 'days' }))({ search },
      { currentScript: { previousElementSibling: line }, getElementById: (id: string) => ({ options: options[id].map((value) => ({ value })) }) });
    return line.innerHTML !== '';
  };
  for (const search of ['?q=claude', '?effort=6', '?effort=best', '?days=30', '?sort=cost&q=gpt']) expect(held(search), search).toBe(true);
  for (const search of ['', '?q=%20', '?sort=cost', '?view=table', '?effort=bogus', '?days=1', '?effort=']) expect(held(search), search).toBe(false);
});
test('every list page holds its status line right after the line itself', async () => {
  for (const name of ['models', 'labs', 'benchmarks'])
    expect(await Bun.file(new URL(`../pages/${name}/index.astro`, import.meta.url)).text(), name).toMatch(/<p class="list-status"[^>]*><\/p>\s*<script is:inline set:html=\{holdStatus\(/);
});
