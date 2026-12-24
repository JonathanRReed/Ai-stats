import {expect,test} from 'bun:test';
import {familyColor} from '../components/compare/ComparisonChart';
test('the default provider families have distinguishable stable plot colors',()=>{
  const families=['Claude Opus 5.5','GPT-6 Astra','Gemini 4 Argon','Muse Spark 1.3','Grok 4.7','MiMo-V2.6-Pro'];
  expect(new Set(families.map(familyColor)).size).toBe(6);
});
import {labFamilyColor} from './family-color';
import {labFromOpenRouterSlug,providerIcon} from './provider-icons';
test('every family of one lab shares a hue, and named families keep the hue they had',()=>{
  expect(labFamilyColor('Claude Opus 5.5','Anthropic')).toBe(familyColor('Claude Opus 5.5'));
  expect(labFamilyColor('Some Other Anthropic Line','Anthropic')).toBe(familyColor('Claude Opus 5.5'));
  expect(labFamilyColor('Nano Banana','Google')).toBe(familyColor('Gemini 4 Argon'));
  expect(labFamilyColor('Unlisted One','Mystery Lab')).toBe(labFamilyColor('Unlisted Two','Mystery Lab'));
  expect(labFamilyColor('Unlisted One')).toBe(familyColor('Unlisted One'));
});
test('OpenRouter authors map to labs, hyphens included',()=>{
  expect(labFromOpenRouterSlug('x-ai/grok-4.7')).toBe('SpaceXAI');
  expect(labFromOpenRouterSlug('z-ai/glm-5.1')).toBe('Z.ai');
  expect(labFromOpenRouterSlug('moonshotai/kimi-k3')).toBe('Moonshot');
  expect(labFromOpenRouterSlug('meta-llama/llama-5')).toBe('Meta');
  expect(labFromOpenRouterSlug('newlab/model')).toBe('newlab');
  expect(labFromOpenRouterSlug('no-author')).toBeNull();
  expect(providerIcon(labFromOpenRouterSlug('z-ai/glm-5.1'))).not.toBeNull();
  expect(providerIcon(labFromOpenRouterSlug('mistralai/mistral-large'))).not.toBeNull();
});
