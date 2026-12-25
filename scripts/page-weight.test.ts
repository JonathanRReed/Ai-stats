import { afterAll, expect, test } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { askForChartScripts, checkFontLetters, checkPageWeights, checkReadyDrawings, importedFiles, lettersInFullFonts, pageWeights, siteReader, weightStops } from './page-weight.mjs';

const root = mkdtempSync(join(tmpdir(), 'page-weight-'));
afterAll(() => rmSync(root, { recursive: true }));

/** Bytes that do not compress, so sizes are the ones written. */
const noise = (length: number) => crypto.getRandomValues(new Uint8Array(length));
const put = (path: string, body: string | Uint8Array) => { mkdirSync(join(root, path, '..'), { recursive: true }); writeFileSync(join(root, path), body); };
const text = (length: number) => Buffer.from(noise(Math.ceil(length * 0.75))).toString('base64');

put('_astro/page.css', text(10_000));
put('fonts/face.woff2', noise(20_000));
put('_astro/react.js', `//${text(30_000)}`);
put('_astro/chart.js', 'import"./react.js"');
put('api/page-data/all.json', text(40_000));
put('_astro/search.js', `//${text(50_000)}`);
put('_astro/site.js', 'const later=()=>import("./search.js")');
const head = '<link rel="stylesheet" href="/_astro/page.css"><link rel="preload" href="/fonts/face.woff2" as="font"><script type="module" src="/_astro/site.js"></script>';
const island = (load: string) => `<astro-island component-url="/_astro/chart.js" renderer-url="/_astro/react.js" props="{&quot;catalogUrl&quot;:[0,&quot;/api/page-data/all.json&quot;]}" ssr client="${load}">`;
put('index.html', head + island('load'));
put('explore.html', head + island('visible'));
put('models/small.html', head);
put('models/large.html', `${head}<p>${text(60_000)}</p>`);

put('404.html', head);

const roomy = { 'index.html': 500, 'explore.html': 500, 'models/': 500, '*': 500 };
const size = (line: string) => Number.parseInt(line, 10);

test('counts what a visit loads: styles, fonts, scripts with their imports and the chart data, each once', () => {
  const home = size(pageWeights(root, roomy).sizes['index.html']);
  expect(home).toBeGreaterThan(72);
  expect(home).toBeLessThan(82);
});

test('leaves out what waits: a chart further down and a script fetched on a tap', () => {
  expect(size(pageWeights(root, roomy).sizes['explore.html'])).toBeLessThan(32);
});

test('names the page that grew past its limit', () => {
  expect(pageWeights(root, roomy).sizes['models/']).toContain('models/large.html');
  expect(pageWeights(root, roomy).problem).toBeUndefined();
  expect(pageWeights(root, { ...roomy, 'models/': 40 }).problem).toContain('models/large.html');
  expect(pageWeights(root, { ...roomy, 'index.html': 40 }).problem).toContain('index.html');
});

// Joining small scripts once sent the chart code to the 404 and Compare pages, which no limit covered.
test('a page with no limit of its own still has one', () => {
  expect(pageWeights(root, { ...roomy, '*': 20 }).problem).toContain('404.html');
});

// Compressed, a page this long can look light. With its styles inside, each page is longer than it was.
test('names a page so long that Google would not read the end of it', () => {
  const at = join(root, 'long.html');
  writeFileSync(at, 'a'.repeat(1_600_000));
  expect(pageWeights(root, roomy).problem).toContain('long.html: 1600 kB of HTML');
  rmSync(at);
  expect(pageWeights(root, roomy).problem).toBeUndefined();
});

const PULL_REQUESTS = [{ CF_PAGES: '1', CF_PAGES_BRANCH: 'site/weight' }, { GITHUB_ACTIONS: 'true', GITHUB_EVENT_NAME: 'pull_request' }, {}];
const REFRESHES = [{ CF_PAGES: '1', CF_PAGES_BRANCH: 'main' }, { CF_PAGES: '1' }, ...['schedule', 'workflow_dispatch', 'workflow_run', 'push'].map((GITHUB_EVENT_NAME) => ({ GITHUB_ACTIONS: 'true', GITHUB_EVENT_NAME }))];
const heavy = { ...roomy, 'index.html': 40 };

test('a heavy page stops a pull request and a local build', () => {
  for (const env of PULL_REQUESTS) {
    expect(weightStops(env)).toBe(true);
    expect(() => checkPageWeights(root, heavy, env, () => {})).toThrow('index.html');
  }
});

test('a heavy page never stops a data refresh or a build of main: it warns, by name', () => {
  for (const env of REFRESHES) {
    const lines: string[] = [];
    expect(checkPageWeights(root, heavy, env, (line) => lines.push(line))['index.html']).toContain('of 40 kB');
    expect(lines).toEqual([expect.stringContaining('index.html')]);
    expect(lines[0].startsWith('::warning::')).toBe('GITHUB_ACTIONS' in env);
  }
});

// One "ő" in a benchmark's name cost Home 72 kB: the browser loads a full font file for a single letter.
test('names the page and the letter that need a full font file, and never stops a data refresh for it', () => {
  const faces = '<head><style>@font-face{src:url(a.woff2);unicode-range:U+00A1-00AF,U+0152-2012}@font-face{src:url(b.woff2);unicode-range: U+00A1-00AF, U+0152-2012 }</style></head>';
  put('letters.html', `${faces}<body title="ű"><!-- ű --><script>"ű"</script><p>Erdős 𝜏</p><option>Erd&#x171;s ű</option></body>`);
  put('plain.html', `${faces}<body><p>Erdős</p></body>`);
  expect(lettersInFullFonts(`${faces}<body>Erdős 𝜏</body>`)).toEqual([]);
  // Home's chart draws the record of a point only once it is chosen. The build says which letters that takes.
  const points = (letters: string) => `${faces}<body><script id="first-press" type="application/json">${JSON.stringify({ changes: {}, letters })}</script></body>`;
  expect([lettersInFullFonts(points('×')), lettersInFullFonts(points('×ű'))]).toEqual([[], ['ű']]);
  for (const env of PULL_REQUESTS) expect(() => checkFontLetters(root, ['plain.html', 'letters.html'], env, () => {})).toThrow('letters.html: "ű" (U+0171)');
  for (const env of REFRESHES) {
    const lines: string[] = [];
    checkFontLetters(root, ['plain.html', 'letters.html'], env, (line) => lines.push(line));
    expect(lines).toEqual([expect.stringMatching(/letters\.html: "ű" \(U\+0171\)/)]);
    expect(lines[0]).not.toContain('plain.html');
    expect(lines[0].startsWith('::warning::')).toBe('GITHUB_ACTIONS' in env);
  }
  for (const page of ['letters.html', 'plain.html']) rmSync(join(root, page));
});

test('nothing is said when every page is within its limit', () => {
  checkPageWeights(root, roomy, {}, (line) => { throw new Error(line); });
});

const scripts: Record<string, string> = {
  '/_astro/Chart.a.js': 'import{t as e}from"./react.b.js";import"./shared.c.js";const n=()=>import("./later.d.js");export default e',
  '/_astro/react.b.js': 'import{a}from"./site.e.js";export{a as t}',
  '/_astro/shared.c.js': 'export*from"./site.e.js"',
  '/_astro/site.e.js': 'import{x}from"./react.b.js";export const a=1',
  '/_astro/later.d.js': '',
};
test('follows static imports only, through a circle, once each', () => {
  expect(importedFiles(['/_astro/Chart.a.js'], (url) => scripts[url]).sort()).toEqual(['/_astro/Chart.a.js', '/_astro/react.b.js', '/_astro/shared.c.js', '/_astro/site.e.js']);
});

// A chart was drawn a second or more before its buttons worked: it found its scripts in steps, the largest last.
test('a page with a chart asks for all of its scripts once the fonts are in, and no other page asks for any', () => {
  const faces = '<link id="faces" rel="stylesheet" href="/_astro/faces.css">', read = siteReader(root);
  const chart = askForChartScripts(faces + island('load'), read), ask = chart.match(/<link id="faces"[^>]* onload="([^"]+)">/)?.[1] ?? '';
  const added: Array<{ rel: string; href: string }> = [];
  new Function('document', ask)({ createElement: () => ({}), head: { append: (link: { rel: string; href: string }) => added.push(link) } });
  expect(added.map(({ rel }) => rel)).toEqual(['modulepreload', 'modulepreload']);
  expect(added.map(({ href }) => href).sort()).toEqual(['/_astro/chart.js', '/_astro/react.js']);
  expect(chart.replace(` onload="${ask}"`, '')).toBe(faces + island('load'));
  for (const page of [faces, faces + island('visible')]) expect(askForChartScripts(page, read)).toBe(page);
});

test('names a view without a ready drawing, and never stops a data refresh for it', () => {
  const home = (ready: object) => `<body><script id="first-press" type="application/json">${JSON.stringify(ready).replaceAll('</', '<\\/')}</script><script>1</script></body>`;
  const lost = home({ changes: { 'task-cost linear': [] }, left: { 'task-time log': 'no "</b>" for A & B 🚀' } });
  for (const env of [...PULL_REQUESTS, ...REFRESHES]) expect(checkReadyDrawings(home({ changes: { 'task-time log': [] } }), env, () => { throw new Error('warned'); })).toEqual(['task-time log']);
  for (const env of PULL_REQUESTS) {
    expect(() => checkReadyDrawings(lost, env, () => {})).toThrow('"task-time log": no "</b>" for A & B 🚀.');
    expect(() => checkReadyDrawings('<body></body>', env, () => {})).toThrow('no ready drawings');
  }
  for (const env of REFRESHES) {
    const lines: string[] = [], warn = (line: string) => lines.push(line);
    expect([checkReadyDrawings(lost, env, warn), checkReadyDrawings('<body></body>', env, warn)]).toEqual([['task-cost linear'], []]);
    expect(lines).toEqual([expect.stringContaining('"task-time log"'), expect.stringContaining('no ready drawings')]);
    for (const line of lines) expect(line.startsWith('::warning::')).toBe('GITHUB_ACTIONS' in env);
  }
});
