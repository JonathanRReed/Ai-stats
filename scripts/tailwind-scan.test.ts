import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { Glob } from 'bun';

/** Code tailwind.css leaves out of its scan. A class used there would come out unstyled, with no error. */
const LEFT_OUT = ['src/lib/**/*.{ts,tsx}', 'src/components/play/**/*.{ts,tsx}'];
/** Search's own files are scanned by model-search-dialog.css instead. */
const SEARCH = ['../components/ui', '../components/ModelSearchPalette.tsx'];
/** Only shapes no hand-written class of ours has: a state or width prefix, a bracketed value, or a scale step. */
const UTILITY = /^(?:(?:sm|md|lg|xl|hover|focus|focus-visible|disabled|data-[\w-]+):\S+|-?(?:p|px|py|pt|pb|pl|pr|m|mx|my|mt|mb|ml|mr|gap|space-[xy]|w|h|min-w|min-h|max-w|max-h|text|bg|border|rounded|grid-cols|inset|top|left|z)-(?:\d+(?:\.\d+)?|\[.+\]|x{0,2}[sl]|full|none))$/;

test('code Tailwind does not read uses no Tailwind class', async () => {
  const found: string[] = [];
  for (const pattern of LEFT_OUT) for await (const file of new Glob(pattern).scan('.')) {
    if (file.includes('.test.')) continue;
    for (const [, , value] of readFileSync(file, 'utf8').matchAll(/\bclass(?:Name)?=\{?(["'`])(.*?)\1/g)) {
      for (const name of value.split(/\s+/)) if (UTILITY.test(name)) found.push(`${file}: ${name}`);
    }
  }
  expect(found).toEqual([]);
});

const scan = (file: string) => {
  const css = readFileSync(file, 'utf8');
  return { css, from: /source\("([^"]+)"\)/.exec(css)?.[1], not: [...css.matchAll(/^@source not "([^"]+)";/gm)].map((match) => match[1]) };
};
const page = scan('src/styles/tailwind.css'), dialog = scan('src/styles/model-search-dialog.css');

// `p-1` in one file and `pb-0` in the other came out in the wrong order: search's list grew 4 px taller.
test("search's stylesheet reads all the pages' one reads, and search's own components", () => {
  expect(dialog.from).toBe(page.from!);
  expect(page.not).toEqual([...dialog.not, ...SEARCH]);
});

test('both stylesheets rank their layers the same way, search last', () => {
  const order = '@layer theme, base, components, utilities, dialog;';
  expect(page.css).toContain(order);
  expect(dialog.css).toContain(order);
});
