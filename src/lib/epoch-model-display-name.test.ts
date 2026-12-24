import { expect, test } from 'bun:test';
import { resolveEpochLeaderboardRunNames } from './epoch-model-display-name';

test("Home's Epoch rows tell the levels of one model apart by the level in the record's ID", () => {
  const names = { 'opus-4_16K': 'Claude Opus 4', 'opus-4': 'Claude Opus 4', 'gpt_high': 'GPT (high)', 'old_unknown': 'Old' };
  const rows = resolveEpochLeaderboardRunNames(Object.keys(names).map((model_version) => ({ model_version })), names);
  expect(rows.map(({ name }) => name)).toEqual(['Claude Opus 4 (16k thinking)', 'Claude Opus 4', 'GPT (high)', 'Old']);
});
