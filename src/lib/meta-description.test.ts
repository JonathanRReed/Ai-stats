import { describe, expect, test } from 'bun:test';
import { fitDescription, META_DESCRIPTION_MAX } from './meta-description';
import { modelPageDescription, type ModelPageRecord } from './model-pages';

const record = (name: string) => ({
  name,
  provider: 'A Provider With A Fairly Long Name',
  pricing: [
    { key: 'price_1m_input_tokens', value: 4 },
    { key: 'price_1m_output_tokens', value: 20 },
  ],
  speed: [{ key: 'median_output_tokens_per_second', value: 118 }],
  indexes: [{ key: 'aa_intelligence_index', value: 59 }],
}) as unknown as ModelPageRecord;

describe('meta descriptions', () => {
  test('adds only the sentences that fit, taking a shorter wording when one is offered', () => {
    const lead = 'x'.repeat(130);
    expect(fitDescription(lead, ['This sentence is far too long to fit here.', 'Short one.'], 'Also far too long to be added.'))
      .toBe(`${lead} Short one.`);
  });

  test('ends a lead that is too long at a whole word', () => {
    const out = fitDescription('word '.repeat(60).trim());
    expect(out.length).toBeLessThanOrEqual(META_DESCRIPTION_MAX);
    expect(out.endsWith('word.')).toBe(true);
  });

  test('keeps a long model name whole and drops readings from the end instead', () => {
    const name = 'Llama Nemotron Super 49B v1.5 (Reasoning, Default Fallback, Preview)';
    const out = modelPageDescription(record(name));
    expect(out.length).toBeLessThanOrEqual(META_DESCRIPTION_MAX);
    expect(out.startsWith(`${name}: $4.00 in and $20.00 out per 1M tokens`)).toBe(true);
    expect(out.endsWith('.')).toBe(true);
  });
});
