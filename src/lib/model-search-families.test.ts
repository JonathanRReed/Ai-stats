import { expect, test } from 'bun:test';
import { closestFamilies, groupFamilies } from './model-search-families';

const page = (n: string, i: number | null, p = 'Anthropic · Artificial Analysis') => ({ n, p, i, u: `/models/${n}` });
const opus = [
  page('Claude Opus 5.5 (Low, Default Fallback)', 35),
  page('Claude Opus 5.5 (Max, Default Fallback)', 59),
  page('Claude Opus 5.5 (Xhigh, Default Fallback)', 58),
];

test('one family per model, best variant first, without the note every record carries', () => {
  const [family] = groupFamilies(opus).pages;
  expect(family.family).toBe('Claude Opus 5.5');
  expect(family.lab).toBe('Anthropic');
  expect(family.source).toBeNull();
  expect(family.shared).toBe('');
  expect(family.variants.map((v) => v.tag)).toEqual(['Max', 'Extra high', 'Low']);
  expect(family.best).toBe(59);
});
test('two levels with the same Index open at the lower one', () => {
  const [family] = groupFamilies([page('GPT-6.3 Astra (Persistent)', 61), page('GPT-6.3 Astra (Max)', 61), page('GPT-6.3 Astra (Low)', 39)]).pages;
  expect(family.variants.map((v) => v.tag)).toEqual(['Max', 'Persistent', 'Low']);
});
test('missing scores fall back to reasoning effort', () => {
  const [family] = groupFamilies([page('Model (Low)', null), page('Model (High)', null), page('Model (Non-reasoning)', null)]).pages;
  expect(family.variants.map((v) => v.tag)).toEqual(['High', 'Low', 'Non-reasoning']);
});
test('qualifiers that only some variants carry stay on the tag', () => {
  const [family] = groupFamilies([page('Model (Non-reasoning, High)', 3), page('Model (Max)', 9)]).pages;
  expect(family.shared).toBe('');
  expect(family.variants.map((v) => v.tag)).toEqual(['Max', 'Non-reasoning, High']);
});
test('records from other sources are kept apart and named', () => {
  const grouped = groupFamilies([
    ...opus,
    { n: 'Claude Opus 5.5 (high)', p: 'anthropic · Epoch AI', i: null, u: '/compare?m=epoch%3Aa' },
  ]);
  expect(grouped.pages).toHaveLength(1);
  expect(grouped.records).toHaveLength(1);
  expect(grouped.records[0].source).toBe('Epoch AI');
  expect(grouped.records[0].variants[0].tag).toBe('high');
});
test('a single record without a level has no tag, and families keep match order', () => {
  const { pages } = groupFamilies([page('Gemini 4 Neon', 62, 'Google · Artificial Analysis'), ...opus]);
  expect(pages.map((f) => f.family)).toEqual(['Gemini 4 Neon', 'Claude Opus 5.5']);
  expect(pages[0].variants[0].tag).toBe('');
});
test('closest families name the nearest spellings and nothing for noise', () => {
  const { pages } = groupFamilies([...opus, page('Gemini 4 Neon', 62, 'Google · Artificial Analysis')]);
  expect(closestFamilies(pages, 'claude opsu 55').map((f) => f.family)).toEqual(['Claude Opus 5.5']);
  expect(closestFamilies(pages, 'gemini neonn pro')[0]?.family).toBe('Gemini 4 Neon');
  expect(closestFamilies(pages, 'qqqqzz')).toEqual([]);
});

test('among names about as close, the higher AA Index is offered first', () => {
  const family = (name: string, best: number) => ({ family: name, lab: 'Anthropic', best });
  const near = closestFamilies([family('Claude 3 Opus', 10), family('Claude Opus 5', 44), family('Claude Opus 5.5', 59)], 'claud opsu', 2);
  expect(near.map((item) => item.family)).toEqual(['Claude Opus 5.5', 'Claude Opus 5']);
});
