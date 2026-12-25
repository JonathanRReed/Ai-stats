import { expect, test } from 'bun:test';
import { isSourceId, siteModelName, siteNames } from './source-model-names';

const known = siteNames(['GPT-6 Astra (max)', 'Claude Opus 5 (Max, Default Fallback)', 'Gemini 3.8 Flash', 'Command A+', 'Muse Spark 1.3 (High)', 'GPT-5.1 Codex', 'Mistral Large 4 (Preview)', 'Claude Haiku 5.5 (Low)', 'Qwen3 Max Thinking', "DeepSeek R1 (Jan '25)"]);
const name = (recorded: string, stated?: string) => siteModelName(recorded, known, stated);

test("an id takes the site's name when the two are spelled the same", () => {
  expect(['gpt-6-astra', 'anthropic/claude-opus-5', 'gemini-3-8-flash', 'command-a-plus', 'deepseek-r1'].map((id) => name(id)))
    .toEqual(['GPT-6 Astra', 'Claude Opus 5', 'Gemini 3.8 Flash', 'Command A+', 'DeepSeek R1']);
});
test('a dated copy, a preview, a near miss and an unknown model keep the id', () => {
  for (const id of ['gpt-6-astra-2026-09-01', 'mistral-large-4', 'command-a', 'antgroup/finix_s1_32b', 'gpt-6']) expect(name(id)).toBe(id);
});
test('a last word is a level only when it says so or the run states it', () => {
  expect(name('claude-haiku-5-5-max-effort')).toBe('Claude Haiku 5.5 (max)');
  expect(name('claude-haiku-5-5-xhigh-effort')).toBe('Claude Haiku 5.5 (xhigh)');
  expect(name('meta/muse_spark_1_3_max', 'max')).toBe('Muse Spark 1.3 (max)');
  expect(name('qwen3-max-thinking-max', 'max')).toBe('Qwen3 Max Thinking (max)');
  expect([name('gpt-5.1-codex-max'), name('gpt-5.1-codex-max', 'high')]).toEqual(['gpt-5.1-codex-max', 'gpt-5.1-codex-max']);
  expect(name('Claude Fable 5.1 Max Effort')).toBe('Claude Fable 5.1 (max)');
  expect(name('Claude 5.5 Opus Thinking xHigh Effort')).toBe('Claude 5.5 Opus (xhigh)');
});
test('a name written as a name stays as its publisher writes it', () => {
  for (const text of ['Claude Opus 5', 'DeepSeek-V3.2', 'Qwen4 Max']) { expect(isSourceId(text)).toBe(false); expect(name(text)).toBe(text); }
});
