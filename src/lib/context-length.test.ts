import { expect, test } from 'bun:test';
import { comparedContext, contextReadings } from './context-length';

const aa = (value: number | null) => ({ key: 'aa_context_window', value, source: 'Artificial Analysis' as const });
const openRouter = (value: number | null) => ({ key: 'openrouter_context_length', value, source: 'OpenRouter' as const });

test('sources that agree give one length and name both', () => {
  expect(contextReadings([aa(192000), openRouter(192000)])).toEqual([{ value: 192000, sources: ['Artificial Analysis', 'OpenRouter'] }]);
});
test('sources that disagree each keep their own length', () => {
  expect(contextReadings([aa(1048576), openRouter(262144)])).toEqual([{ value: 1048576, sources: ['Artificial Analysis'] }, { value: 262144, sources: ['OpenRouter'] }]);
});
test('a source with no length adds nothing, and another limit is not a context length', () => {
  expect(contextReadings([aa(null), openRouter(262144)])).toEqual([{ value: 262144, sources: ['OpenRouter'] }]);
  expect(contextReadings([aa(null), openRouter(null), { key: 'litellm_max_input_tokens', value: 8192, source: 'LiteLLM' }])).toEqual([]);
});
test('Compare keeps OpenRouter\'s length and takes Artificial Analysis\'s only when OpenRouter has none', () => {
  const liteLlm = { key: 'litellm_max_input_tokens', value: 8192, source: 'LiteLLM' as const };
  expect(comparedContext([aa(1048576), openRouter(262144), liteLlm])).toEqual({ value: 262144, source: 'OpenRouter' });
  expect(comparedContext([aa(1048576), openRouter(null), liteLlm])).toEqual({ value: 1048576, source: 'Artificial Analysis' });
  expect(comparedContext([aa(null), openRouter(null), liteLlm])).toEqual({ value: 8192, source: 'LiteLLM' });
  expect(comparedContext([aa(null), openRouter(null)])).toBeNull();
});
