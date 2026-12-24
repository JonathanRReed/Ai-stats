import { expect, test } from 'bun:test';

const read = (name: string) => Bun.file(new URL(name, import.meta.url)).text();
type Color = number[];
const hex = (value: string): Color => [1, 3, 5].map((at) => parseInt(value.slice(at, at + 2), 16));
const light = (color: Color) => color.map((part) => part / 255).map((part) => (part <= 0.03928 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4))
  .reduce((sum, part, at) => sum + part * [0.2126, 0.7152, 0.0722][at], 0);
const contrast = (a: Color, b: Color) => { const [high, low] = [light(a), light(b)].sort((x, y) => y - x); return (high + 0.05) / (low + 0.05); };
const mix = (color: Color, ink: Color, share: number) => color.map((part, at) => part * share + ink[at] * (1 - share));

test('a lab name in the games reads at 4.5 to 1 or better for every lab color, on every ground, in both themes', async () => {
  const site = await read('./ecosystem.css'), games = (await Promise.all(['./play.css', './play-budget.css', './play-lineup.css'].map(read))).join('\n');
  const shares = [...games.matchAll(/[^-]color: color-mix\(in srgb, var\(--lab\) (\d+)%, var\(--ink-0\)\)/g)].map((match) => Number(match[1]) / 100);
  expect(shares.length).toBeGreaterThan(5);
  // Each name is set once for dark, then once for light.
  const themes = (name: string) => [...site.matchAll(new RegExp(`--${name}:\\s*(#[0-9a-f]{6})`, 'g'))].map((match) => hex(match[1])).slice(0, 2);
  const labs = new Set([...site.matchAll(/--(compare-family-[0-9-]+):/g)].map((match) => match[1]));
  expect(labs.size).toBeGreaterThan(60);
  for (const theme of [0, 1]) for (const ground of ['surface-0', 'surface-1', 'surface-2']) for (const lab of labs) for (const share of new Set(shares))
    expect(contrast(mix(themes(lab)[theme], themes('ink-0')[theme], share), themes(ground)[theme]), `${lab} on ${ground}, theme ${theme}`).toBeGreaterThanOrEqual(4.5);
});
