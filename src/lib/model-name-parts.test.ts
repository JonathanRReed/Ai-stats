import { expect, test } from 'bun:test';
import { displayName, levelName, modelNameParts, shortModelName } from './model-name-parts';

const parts = (name: string) => { const { model, effort, qualifiers } = modelNameParts(name); return [model, effort, qualifiers]; };

test('the effort level leaves the name and router noise is dropped', () => {
  expect(parts('Claude Opus 5.6 (Max, Default Fallback)')).toEqual(['Claude Opus 5.6', 'Max', []]);
  expect(parts('GPT-6 Sol (Daybreak Blue, max)')).toEqual(['GPT-6 Sol', 'Max', ['Daybreak Blue']]);
  expect(parts('GPT-6.3 Astra (Persistent)')).toEqual(['GPT-6.3 Astra', 'Persistent', []]);
});

test('a qualifier that changes what was measured stays', () => {
  expect(parts('Beam 2.0 (Pre-RL Checkpoint)')).toEqual(['Beam 2.0', null, ['Pre-RL Checkpoint']]);
  expect(parts('Claude Fable 5 (Max, Opus 4.8 Fallback)')).toEqual(['Claude Fable 5', 'Max', ['Opus 4.8 Fallback']]);
  expect(parts('Solar Pro 2 (Preview) (Non-reasoning)')).toEqual(['Solar Pro 2', 'Non-reasoning', ['Preview']]);
  expect(parts('Nemotron 3.5 Bolt E4B (Q4_K_M) (64K Context)')[2]).toEqual(['Q4_K_M', '64K Context']);
});

test('a level set without reasoning keeps both, and reasoning adds nothing to a level', () => {
  expect(parts('Claude Opus 4.7 (Non-reasoning, High)')[1]).toBe('Non-reasoning, high');
  expect(modelNameParts('Claude Opus 4.7 (Non-reasoning, High)').effortStep).toBe(0);
  expect(parts('Sarvam M (Reasoning, Based on Mistral Small 3.1)')).toEqual(['Sarvam M', 'Reasoning', ['Based on Mistral Small 3.1']]);
});

test('names with nothing to split come back whole', () => {
  expect(parts('Grok Beta')).toEqual(['Grok Beta', null, []]);
  expect(parts('(Max)')).toEqual(['(Max)', null, []]);
  expect(shortModelName("Gemini 2.5 Flash Preview (Sep '25) (Reasoning)")).toBe("Gemini 2.5 Flash Preview Sep '25 Reasoning");
});

test('the wording Epoch AI and publishers use for a level reads the same way', () => {
  expect(parts('Gemini 4 Carbon (High reasoning)')).toEqual(['Gemini 4 Carbon', 'High', []]);
  expect(parts('GPT-6 Astra (pro, max)')).toEqual(['GPT-6 Astra', 'Max', ['pro']]);
  expect(parts('Claude Sonnet 4.6 (no thinking)')).toEqual(['Claude Sonnet 4.6', 'Non-reasoning', []]);
  expect(modelNameParts('Claude Opus 4 (32k thinking)')).toEqual({ model: 'Claude Opus 4', effort: '32k thinking', effortStep: null, qualifiers: [] });
});

test('an effort level nobody recorded is missing, not a qualifier', () => {
  expect(parts('GPT-5.5 (unknown thinking)')).toEqual(['GPT-5.5', null, []]);
  expect(parts('Claude Fable 5.2 (unknown)')).toEqual(['Claude Fable 5.2', null, []]);
});

test('a row in its own model\'s table is named by its level', () => {
  const name = (text: string) => levelName(modelNameParts(text));
  expect([name('Claude Opus 5.6 (Low, Default Fallback)'), name('Beam 2.0 (Pre-RL Checkpoint)'), name('Grok 4')]).toEqual(['Low', 'Pre-RL Checkpoint', 'Grok 4']);
});

test('a name keeps its brackets, one spelling of the level and no router noise', () => {
  expect(displayName('Claude Opus 5.6 (Xhigh, Default Fallback)')).toBe('Claude Opus 5.6 (Extra high)');
  expect(displayName('GPT-6 Astra (pro, xhigh)')).toBe('GPT-6 Astra (pro, extra high)');
  expect(displayName('GPT-6.1 Sol xHigh Effort')).toBe('GPT-6.1 Sol Extra high Effort');
  expect(displayName('Claude Fable 5.2 (unknown)')).toBe('Claude Fable 5.2');
  expect(displayName('Beam 2.0 (Pre-RL Checkpoint)')).toBe('Beam 2.0 (Pre-RL Checkpoint)');
});

test('a name the source puts in brackets stays in the model', () => {
  expect(parts('GPT 6.3 (Astra)')).toEqual(['GPT 6.3 Astra', null, []]);
  expect(parts('GPT 6.3 (Astra) (Max)')).toEqual(['GPT 6.3 Astra', 'Max', []]);
  expect(parts('Mistral 5 Flash (Preview)')).toEqual(['Mistral 5 Flash', null, ['Preview']]);
});
