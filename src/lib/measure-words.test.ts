import { expect, test } from 'bun:test';
import { conditionList, conditionText, fieldWords, scoreWords, toolWords, versionWords } from './measure-format';

test('field names, versions and tools read as words', () => {
  expect(['average_score', 'mean_score', 'Best score (across scorers)', 'EM'].map(fieldWords)).toEqual(['Average score', 'Mean score', 'Best score (across scorers)', 'EM']);
  expect(['METR-Horizon-v1.1', 'LiveBench-2024-11-25', 'v2.1', '2.0', 'refined'].map(versionWords)).toEqual(['version 1.1', 'version 2024-11-25', 'version 2.1', 'version 2.0', 'refined']);
  expect(['claude_code', 'codex_cli@0.154.0', 'opencode:1.18.30', 'mini-swe-agent'].map(toolWords)).toEqual(['Claude Code', 'Codex CLI 0.154.0', 'OpenCode 1.18.30', 'mini-swe-agent']);
});
test('settings use the words of the site and leave out a level nobody recorded', () => {
  expect(conditionText({ 'METR version': 'METR-Horizon-v1.1', reasoningEffort: 'budget_10000' })).toBe('METR version 1.1, reasoning level 10,000 thinking tokens');
  expect(conditionText({ 'LiveBench Version': 'LiveBench-2024-11-25', reasoningEffort: 'unknown' })).toBe('LiveBench version 2024-11-25');
  expect(conditionList({ agent: 'claude_code', reasoningEffort: 'high' })).toBe('agent: Claude Code · reasoning level: high');
  expect([conditionList({ reasoningEffort: 'unknown' }), conditionList({})]).toEqual(['Not recorded', 'None recorded']);
});
test('a score choice reads without field names or codes', () => {
  expect(scoreWords('["average_score","percent","METR-Horizon-v1.1"]')).toBe('Average score · percent · version 1.1');
  expect(scoreWords('["mean_score","native"]')).toBe('Mean score');
});
