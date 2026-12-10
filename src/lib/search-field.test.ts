import { expect, test } from 'bun:test';
import { queryFromUrl, urlWithQuery } from './search-field';

test('the query round-trips through ?q= and keeps the hash and other parameters', () => {
  expect(urlWithQuery('https://x.test/models?view=1#openai', 'claude opus')).toBe('/models?view=1&q=claude+opus#openai');
  expect(queryFromUrl('https://x.test/models?view=1&q=claude+opus#openai')).toBe('claude opus');
});
test('a blank query removes the parameter and reads back as none', () => {
  expect(urlWithQuery('https://x.test/models?q=old#a', '   ')).toBe('/models#a');
  expect(queryFromUrl('https://x.test/models?q=%20')).toBeNull();
  expect(queryFromUrl('https://x.test/models')).toBeNull();
});
