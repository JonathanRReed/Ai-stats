import { expect, test } from 'bun:test';
import { epochNamedRuns } from './model-results';
import { LEFT_OUT, unmatchedRunNames } from './run-name-gaps';

test('a name that equals a current model and reaches no page is reported once, unless somebody left it out', () => {
  const records = [{ name: 'Claude Opus 5.6 (Max, Default Fallback)', current: true }, { name: 'Claude Opus 4 (Max)', current: false }, { name: 'Mistral Large 4 (High)', current: true }];
  const arena = (modelId: string, reasoningEffort: string | null) => ({ systemId: modelId, modelId, label: modelId.replace(/ \(.*/, ''), conditions: { reasoningEffort } });
  const sources = [
    epochNamedRuns(['claude-opus-5-6_low', 'claude-opus-5-6_max', 'claude-opus-4_max', 'claude-opus-5-6-fallback_max']),
    { sourceKey: 'lmarena-text', records: [arena('Claude Opus 5.6 (Max)', 'max'), arena('Mistral Large 4', null)] },
  ];
  expect(LEFT_OUT['lmarena-text']['Mistral Large 4']).toBeTruthy();
  expect(unmatchedRunNames(records, sources, new Map())).toEqual(['epoch-ai: claude-opus-5-6 (Claude Opus 5.6?)', 'lmarena-text: Claude Opus 5.6 (Claude Opus 5.6?)']);
  expect(unmatchedRunNames(records, sources, new Map([['claude-opus-5-6_low', '/a'], ['claude-opus-5-6_max', '/a'], ['Claude Opus 5.6 (Max)', '/a']]))).toEqual([]);
});
