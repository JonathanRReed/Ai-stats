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

const small = faces(read('src/styles/faces.css'));
const page = faces(read('src/components/Layout.astro')), full = page.filter((face) => face['unicode-range']);
const file = (face: Face) => face.src.match(/([\w-]+)\.woff2/)![1];

test('each upright face has a small file and a full one, and no character belongs to both', () => {
  expect(small).toHaveLength(5);
  expect(full).toHaveLength(5);
  for (const face of small) {
    const rest = full.find((other) => file(other) === file(face))!;
    // Browsers only fall from one file to the other when both describe the same face.
    expect([rest['font-family'], rest['font-weight'], rest['font-style']]).toEqual([face['font-family'], face['font-weight'], face['font-style']]);
    const all = [...spans(face['unicode-range']), ...spans(rest['unicode-range'])].sort((a, b) => a[0] - b[0]);
    for (const [index, [first, last]] of all.entries()) {
      expect(last).toBeGreaterThanOrEqual(first);
      if (index) expect(first).toBeGreaterThan(all[index - 1][1]);
    }
  }
});

test('the small files are cut to the range the pages declare', () => {
  const cut = read('scripts/fonts/subset.sh').match(/^RANGE='(.+)'$/m)![1];
  expect(new Set(small.map((face) => face['unicode-range']))).toEqual(new Set([cut]));
});

// "optional" showed Arial for a whole first visit: a file inside a stylesheet still takes a moment to unpack.
test('text waits for the small files, and the first paint waits for their stylesheet', () => {
  for (const face of small) { expect(face['font-display']).toBe('block'); expect(face.src).toContain('?inline'); }
  const layout = read('src/components/Layout.astro');
  const link = layout.indexOf('<link id="faces" rel="stylesheet" href={faces} />');
  expect(link).toBeGreaterThan(0);
  expect(link).toBeLessThan(layout.indexOf('</head>'));
  // The limit has to be set first: a script after the link waits for the file it is there to give up on.
  const limit = layout.indexOf("faces.media = 'not all'");
  expect(limit).toBeGreaterThan(0);
  expect(limit).toBeLessThan(link);
});

test('a character no font file holds never asks for a full file', () => {
  // The name of 𝜏-Bench is on most model pages, and the marks are Play's.
  for (const char of '𝜏▾◆■▣□✓') for (const face of [...small, ...full]) expect(holds(face['unicode-range'], char)).toBe(false);
});
