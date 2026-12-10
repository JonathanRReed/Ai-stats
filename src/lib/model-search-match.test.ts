import { expect, test } from 'bun:test';
import { matchModelSearch, withinOneEdit } from './model-search-match';

const entry = (n: string, p: string) => ({ n, p, u: `/models/${n}`, i: null });
const entries = [entry('GPT-6.2 Sol (High)', 'OpenAI'), entry('Claude Fable 5.2', 'Anthropic'), entry('Claude Opus 5.5', 'Anthropic'), entry('Gemini 4 Neon', 'Google')];
const names = (query: string) => matchModelSearch(entries, query, 10).map((item) => item.n);

test('the query as typed still matches first, in index order', () => {
  expect(names('claude')).toEqual(['Claude Fable 5.2', 'Claude Opus 5.5']);
  expect(names('anthropic')).toEqual(['Claude Fable 5.2', 'Claude Opus 5.5']);
});
test('words match as prefixes in any order, ignoring punctuation', () => {
  expect(names('claud fable')).toEqual(['Claude Fable 5.2']);
  expect(names('fable claude')).toEqual(['Claude Fable 5.2']);
  expect(names('gpt 6 2')).toEqual(['GPT-6.2 Sol (High)']);
});
test('one typo per word of four letters or more is forgiven, after exact matches', () => {
  expect(names('antrhopic opus')).toEqual(['Claude Opus 5.5']);
  expect(names('gemni neon')).toEqual(['Gemini 4 Neon']);
  expect(names('xyz')).toEqual([]);
  expect(names('sol')).toEqual(['GPT-6.2 Sol (High)']);
});
test('an empty query returns the first entries', () => {
  expect(matchModelSearch(entries, '  ', 2).map((item) => item.n)).toEqual(['GPT-6.2 Sol (High)', 'Claude Fable 5.2']);
});
test('one edit means one substitution, insertion, deletion or adjacent swap', () => {
  expect(withinOneEdit('antrhopic', 'anthropic')).toBe(true);
  expect(withinOneEdit('gemni', 'gemini')).toBe(true);
  expect(withinOneEdit('opsu', 'opus')).toBe(true);
  expect(withinOneEdit('opux', 'opus')).toBe(true);
  expect(withinOneEdit('gemnnni', 'gemini')).toBe(false);
  expect(withinOneEdit('abcd', 'badc')).toBe(false);
});
