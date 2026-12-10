import { expect, test } from 'bun:test';
import { PREFILL_SEARCH, queryFromUrl, urlWithQuery } from './search-field';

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
