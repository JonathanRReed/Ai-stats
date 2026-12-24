import {expect,test} from 'bun:test';
import {usageColors} from './usage-colors';

test('previously colliding DeepSeek models have distinct colors',()=>{
 const keys=['deepseek/deepseek-v4.1-flash-20260910','deepseek/deepseek-v4-flash-20260731'];
 const colors=usageColors(keys);
 expect(colors.get(keys[0])).not.toBe(colors.get(keys[1]));
});

test('eight selected models always receive unique colors, stable under reordering',()=>{
 const keys=Array.from({length:8},(_,index)=>'model/'+index);
 const a=usageColors(keys),b=usageColors([...keys].reverse());
 expect(a).toEqual(b);
 expect(new Set(keys.map(key=>a.get(key))).size).toBe(8);
});

import {usageLabColors} from './usage-colors';
test('models of one lab share a hue and differ by lightness; another lab gets another hue',()=>{
 const keys=['deepseek/deepseek-v4-flash-20260731','deepseek/deepseek-v4.1-flash-20260910','z-ai/glm-5.1-20261201'];
 const colors=usageLabColors(keys);
 expect(colors.get(keys[0])).toBe('var(--compare-family-5)');
 expect(colors.get(keys[1])).toContain('var(--compare-family-5)');
 expect(colors.get(keys[1])).toContain('color-mix');
 expect(colors.get(keys[2])).toBe('var(--compare-family-7)');
 expect(new Set(keys.map(key=>colors.get(key))).size).toBe(3);
});
test('lab shades are stable when the selection is reordered, and aggregates keep their greys',()=>{
 const keys=['openai/gpt-6.2-astra','openai/gpt-6.2-astra-mini','anthropic/claude-opus-5.5'];
 expect(usageLabColors(keys)).toEqual(usageLabColors([...keys].reverse()));
 const colors=usageLabColors(keys);
 expect(colors.get('other')).toBe('var(--usage-outside)');expect(colors.get('unselected')).toBe('var(--usage-rest)');
 expect(colors.get('anthropic/claude-opus-5.5')).toBe('var(--compare-family-1)');
});
test('a key with no author part gets a neutral grey and an unlisted author hashes on its own name',()=>{
 const colors=usageLabColors(['lonely-model','newlab/a-1','newlab/b-2']);
 expect(colors.get('lonely-model')).toBe('var(--ink-3)');
 expect(colors.get('newlab/a-1')).toMatch(/^var\(--compare-family-[0-8]\)$/);
 expect(colors.get('newlab/b-2')).toContain(colors.get('newlab/a-1')!);
});
