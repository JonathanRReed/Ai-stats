import { expect, test } from 'bun:test';
import { buildModelSiblingLinks, type SiblingRecord } from './model-siblings';

const record = (name: string, extra: Partial<SiblingRecord> = {}): SiblingRecord => {
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/-$/, '');
  return { slug, name, path: `/models/${slug}`, provider: 'Anthropic', current: true, index: null, releaseDate: null, ...extra };
};
const names = (records: SiblingRecord[], slug: string) => buildModelSiblingLinks(records).get(slug)!.map(({ name, previous }) => previous ? `${name} (previous)` : name);

test('a model is offered once however many levels it has, and never on its own page', () => {
  const records = [
    ...['Low', 'High', 'Max'].map((level, step) => record(`Claude Opus 5.6 (${level})`, { index: 60 + step })),
    ...['Low', 'High', 'Max'].map((level, step) => record(`Claude Sonnet 5.6 (${level})`, { index: 50 + step })),
  ];
  const links = buildModelSiblingLinks(records).get('claude-opus-5-6-low')!;
  expect(links).toEqual([{ name: 'Claude Sonnet 5.6', path: '/models/claude-sonnet-5-6-max', previous: false }]);
});
test('current siblings by Index, with only the direct predecessor from the past', () => {
  const records = [
    record('Claude Opus 5.6', { index: 65, releaseDate: '2026-12-21' }), record('Claude Fable 5.2', { index: 62 }), record('Claude Haiku 5.5', { index: 34 }),
    record('Claude Opus 5.5', { current: false, releaseDate: '2026-09-22' }), record('Claude Opus 5', { current: false }), record('Claude Sonnet 4.6', { current: false }),
  ];
  expect(names(records, 'claude-opus-5-6')).toEqual(['Claude Opus 5.5 (previous)', 'Claude Fable 5.2', 'Claude Haiku 5.5']);
  expect(names(records, 'claude-opus-5')).toEqual(['Claude Opus 5.6', 'Claude Fable 5.2', 'Claude Haiku 5.5']);
});
test('a size is not a version, and a later release is never the predecessor', () => {
  const records = [
    record('Llama 3.1 Instruct 405B', { current: false }), record('Llama 3.1 Instruct 70B', { current: false }), record('Llama 3 Instruct 70B', { current: false }),
    record('Gemini 2.5 Pro', { current: false, releaseDate: '2025-06-01' }), record('Gemini 1.5 Pro', { current: false, releaseDate: '2025-09-01' }),
  ];
  expect(names(records, 'llama-3-1-instruct-405b')).toEqual([]);
  expect(names(records, 'llama-3-1-instruct-70b')).toEqual(['Llama 3 Instruct 70B (previous)']);
  expect(names(records, 'gemini-2-5-pro')).toEqual([]);
});
test('a lab with one model offers nothing', () => expect(names([record('Solo')], 'solo')).toEqual([]));

test('on a tied Index the link opens the cheaper level, and with no Index the one with the most effort', () => {
  const link = (levels: SiblingRecord[]) => buildModelSiblingLinks([...levels, record('GPT-6.2 Sol', { index: 50 })]).get('gpt-6-2-sol')![0].path;
  expect(link([record('Grok 4.7 (Extra high)', { index: 60, cost: 16.07 }), record('Grok 4.7 (High)', { index: 60, cost: 13.13 })])).toBe('/models/grok-4-7-high');
  expect(link([record('Grok 4.7 (Low)'), record('Grok 4.7 (High)')])).toBe('/models/grok-4-7-high');
});
