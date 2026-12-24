import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
type Face = Record<string, string>;
/** Each @font-face as its properties, so two files that only differ in spacing read the same. */
const faces = (css: string): Face[] => [...css.matchAll(/@font-face\s*\{([^}]*)\}/g)].map(([, body]) =>
  Object.fromEntries(body.split(';').map((rule) => rule.trim()).filter(Boolean).map((rule) => {
    const at = rule.indexOf(':');
    return [rule.slice(0, at).trim(), rule.slice(at + 1).trim().replace(/\s*,\s*/g, ',')];
  })));
const spans = (range: string) => range.split(',').map((part) => {
  const [first, last = first] = part.replace('U+', '').split('-').map((hex) => parseInt(hex, 16));
  return [first, last] as const;
});
const holds = (range: string, char: string) => spans(range).some(([first, last]) => char.codePointAt(0)! >= first && char.codePointAt(0)! <= last);

const page = faces(read('src/components/Layout.astro')), sheet = faces(read('public/fonts/fonts.css'));
const ranged = page.filter((face) => face['unicode-range']);
const small = ranged.filter((face) => face.src.includes('-latin.woff2'));

test('the page and the font stylesheet declare the same faces', () => {
  expect(page.length).toBeGreaterThan(10);
  expect(sheet).toEqual(page);
});

test('each upright face has a small file and a full one, and no character belongs to both', () => {
  expect(small).toHaveLength(5);
  expect(ranged).toHaveLength(10);
  for (const face of small) {
    const full = ranged.find((other) => other.src === face.src.replace('-latin.woff2', '.woff2'))!;
    expect([full['font-family'], full['font-weight']]).toEqual([face['font-family'], face['font-weight']]);
    const all = [...spans(face['unicode-range']), ...spans(full['unicode-range'])].sort((a, b) => a[0] - b[0]);
    for (const [index, [first, last]] of all.entries()) {
      expect(last).toBeGreaterThanOrEqual(first);
      if (index) expect(first).toBeGreaterThan(all[index - 1][1]);
    }
  }
});

test('the small files are cut to the range the page declares', () => {
  const cut = read('scripts/fonts/subset.sh').match(/^RANGE='(.+)'$/m)![1];
  expect(new Set(small.map((face) => face['unicode-range']))).toEqual(new Set([cut]));
});

test('a character no font file holds never asks for a full file', () => {
  // The name of 𝜏-Bench is on most model pages, and the marks are Play's.
  for (const char of '𝜏▾◆■▣□✓') for (const face of ranged) expect(holds(face['unicode-range'], char)).toBe(false);
});
