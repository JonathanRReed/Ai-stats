import { expect, test } from 'bun:test';
import { modelDisplayFacets, qualifierParts, reasoningRank, sharedQualifiers } from './model-name';

test('a qualifier every setting carries is shared, and the reasoning level never is', () => {
  const names = ['Opus (Max, Default Fallback)', 'Opus (Low, Default Fallback)'];
  expect(sharedQualifiers(names)).toEqual(['Default Fallback']);
  expect(qualifierParts(names[0])).toEqual(['Max', 'Default Fallback']);
  expect(sharedQualifiers(['Opus (Max)', 'Opus (Max)'])).toEqual([]);
});

test('one record, or a record without the qualifier, shares nothing', () => {
  expect(sharedQualifiers(['Opus (Max, Default Fallback)'])).toEqual([]);
  expect(sharedQualifiers(['Opus (Max, Default Fallback)', 'Opus'])).toEqual([]);
});

test('Persistent is a level of its model, above Max, and never a model of its own', () => {
  expect(modelDisplayFacets('GPT-6.3 Astra (Persistent)')).toEqual({ family: 'GPT-6.3 Astra', reasoning: 'persistent' });
  expect(modelDisplayFacets('GPT-6.3 Astra (Max)').family).toBe('GPT-6.3 Astra');
  expect(reasoningRank('persistent')).toBeGreaterThan(reasoningRank('max'));
  expect(reasoningRank('unknown')).toBeGreaterThan(reasoningRank('persistent'));
});
