import { brotliCompressSync, constants } from 'node:zlib';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, posix } from 'node:path';

const compressed = body => brotliCompressSync(body, { params: { [constants.BROTLI_PARAM_QUALITY]: 4 } }).length;
/** Googlebot reads the first 2 MB of a page and drops the rest without a word. */
const MOST_HTML_BYTES = 1_500_000;
const LOADED_ISLAND = /<astro-island\b[^>]*\bclient="load"[^>]*>/g;
/** The tags of the charts and games that run as soon as the page opens. @param {string} html */
const loadedIslands = html => [...html.matchAll(LOADED_ISLAND)].map(match => match[0]);
/** @param {string[]} islands */
const islandScripts = islands => islands.flatMap(tag => [...tag.matchAll(/\b(?:component|renderer)-url="([^"]+)"/g)].map(match => match[1]));

/**
 * The scripts and all they import.
 * @param {string[]} entries @param {(url: string) => string | undefined} read
 */
export function importedFiles(entries, read) {
  const found = new Set();
  const visit = url => {
    if (found.has(url)) return;
    const code = read(url);
    if (code === undefined) return;
    found.add(url);
    // Static imports only: `import(` is for later.
    for (const [, path] of code.matchAll(/(?:\bfrom|\bimport)\s*["'](\.{1,2}\/[^"']+\.js)["']/g)) visit(posix.join(posix.dirname(url), path));
  };
  entries.forEach(visit);
  return [...found];
}

/**
 * The page, asking for its chart's scripts once the font file is in. On its own a chart finds them in steps, and
 * React, the largest, came last. They wait for the fonts, because the first paint waits for those.
 * @param {string} html @param {(url: string) => {text?: string} | undefined} read
 */
export function askForChartScripts(html, read) {
  const scripts = importedFiles(islandScripts(loadedIslands(html)), url => read(url)?.text);
  if (!scripts.length) return html;
  const ask = `for(const u of '${scripts.join(' ')}'.split(' '))document.head.append(Object.assign(document.createElement('link'),{rel:'modulepreload',href:u}))`;
  return html.replace(/<link id="faces"[^>]*?(?=\s*\/?>)/, link => `${link} onload="${ask}"`);
}

/** Reads each file of a build once, so a check of every model page stays quick. */
export function siteReader(root) {
  const kept = new Map();
  return url => {
    if (!kept.has(url)) {
      const path = join(root, url), body = existsSync(path) ? readFileSync(path) : undefined;
      kept.set(url, body && { size: url.endsWith('.woff2') ? body.length : compressed(body), text: url.endsWith('.js') ? body.toString() : undefined });
    }
    return kept.get(url);
  };
}

/**
 * Compressed bytes a first visit loads without a tap: the page, its styles, preloaded fonts, scripts with everything
 * they import, and the data its chart asks for at once. Response headers, icons and Cloudflare's counter are not in it.
 * @param {string} html @param {(url: string) => {size: number, text?: string} | undefined} read
 */
export function pageWeight(html, read) {
  const linked = [...html.matchAll(/<(?:link|script)\b[^>]*\b(?:href|src)="(\/[^"]+\.(?:css|js|woff2))"/g)].map(match => match[1]);
  const islands = loadedIslands(html), entries = islandScripts(islands);
  const data = islands.flatMap(tag => [...tag.matchAll(/&quot;catalogUrl&quot;:\[0,&quot;([^&]+)&quot;/g)].map(match => match[1]));
  const scripts = importedFiles([...linked.filter(url => url.endsWith('.js')), ...entries], url => read(url)?.text);
  const files = new Set([...linked, ...scripts, ...data]);
  return [...files].reduce((sum, url) => sum + (read(url)?.size ?? 0), compressed(html));
}

/**
 * The heaviest page of each kind in a build, and what is wrong with it, if anything. A kind is a page ("index.html"),
 * a folder ("models/"), or "*" for all others, so a new page has a limit from its first day.
 * @param {string} root @param {Record<string, number>} most kB by kind
 */
export function pageWeights(root, most) {
  const read = siteReader(root), heaviest = {}, long = [];
  for (const page of readdirSync(root, { recursive: true }).filter(name => name.endsWith('.html')).sort()) {
    const kind = [page, `${page.split('/')[0]}/`].find(name => name in most) ?? '*';
    const html = readFileSync(join(root, page)), size = Math.round(pageWeight(html.toString(), read) / 1000);
    if (html.length > MOST_HTML_BYTES) long.push(`${page}: ${Math.round(html.length / 1000)} kB of HTML, and Google stops reading at 2,000.`);
    if (size > (heaviest[kind]?.size ?? 0)) heaviest[kind] = { page, size };
  }
  const over = Object.entries(heaviest).filter(([kind, { size }]) => size > most[kind]).map(([kind, { page, size }]) => `${page}: ${size} kB, limit ${most[kind]}.`);
  return {
    sizes: Object.fromEntries(Object.entries(heaviest).map(([kind, { page, size }]) => [kind, `${size} of ${most[kind]} kB (${page})`])),
    problem: over.length || long.length ? `A first visit loads too much. ${[...over, ...long].join(' ')} Find what grew, or raise the limit in scripts/validate-build.mjs and say why.` : undefined,
  };
}

/**
 * Whether a page that is too heavy, needs a full font file or lacks a ready drawing stops this build. It does in a
 * pull request and on a developer's machine. The data grows every day, and old numbers are worse than a heavy page, so a refresh and a build of main only warn.
 * @param {Record<string, string | undefined>} env
 */
export const weightStops = env => env.CF_PAGES ? Boolean(env.CF_PAGES_BRANCH) && env.CF_PAGES_BRANCH !== 'main'
  : !env.GITHUB_ACTIONS || env.GITHUB_EVENT_NAME === 'pull_request';

/** @param {string | undefined} problem @param {Record<string, string | undefined>} env @param {(line: string) => void} warn */
function stopOrWarn(problem, env, warn) {
  if (problem && weightStops(env)) throw new Error(`Release blocked: ${problem}`);
  // GitHub lists a line that starts with ::warning:: on the run's own page.
  if (problem) warn(`${env.GITHUB_ACTIONS ? '::warning::' : 'WARNING: '}${problem}`);
}

/** @param {string} root @param {Record<string, number>} most @param {Record<string, string | undefined>} env @param {(line: string) => void} warn */
export function checkPageWeights(root, most, env, warn) {
  const { sizes, problem } = pageWeights(root, most);
  stopOrWarn(problem, env, warn);
  return sizes;
}

/** What the page holds for a press before Home's chart runs (src/lib/ready-drawings.ts). @param {string} html */
const readyData = html => { const found = html.match(/<script\b[^>]*\bid="first-press"[^>]*>([^]*?)<\/script>/)?.[1]; return found ? JSON.parse(found) : undefined; };

/**
 * The letters in a page's text, or in what Home's chart adds to it for a chosen point, that its small font files lack. For each of them the browser loads a full file, 70 kB
 * or more. The page itself says which those are, in the ranges of its full files (Layout.astro).
 * @param {string} html
 */
export function lettersInFullFonts(html) {
  const full = [...html.matchAll(/unicode-range:\s*([^;}]+)/g)].flatMap(([, ranges]) => ranges.split(',').map(range => {
    const [first, last = first] = range.trim().replace(/^U\+/i, '').split('-').map(hex => parseInt(hex, 16));
    return [first, last];
  }));
  const text = html.slice(html.indexOf('<body')).replace(/<!--[^]*?-->|<(script|style|template)\b[^]*?<\/\1>|<[^>]+>/g, '')
    .replace(/&#(?:x([\da-f]+)|(\d+));/gi, (_, hex, decimal) => String.fromCodePoint(hex ? parseInt(hex, 16) : Number(decimal))) + (readyData(html)?.letters ?? '');
  return [...new Set(text)].filter(letter => full.some(([first, last]) => letter.codePointAt(0) >= first && letter.codePointAt(0) <= last));
}

/** A new name in the data can bring in any letter, so this stops a pull request and only warns after a refresh, like the weights. @param {string} root @param {string[]} pages @param {Record<string, string | undefined>} env @param {(line: string) => void} warn */
export function checkFontLetters(root, pages, env, warn) {
  const found = pages.map(page => [page, lettersInFullFonts(readFileSync(join(root, page), 'utf8'))]).filter(([, letters]) => letters.length);
  stopOrWarn(found.length ? `A page loads a full font file for a few letters. ${found.map(([page, letters]) => `${page}: ${letters.map(letter => `"${letter}" (U+${letter.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')})`).join(', ')}.`).join(' ')} Add them to the small files with scripts/fonts/subset.sh, and to the ranges in src/styles/faces.css and src/components/Layout.astro.` : undefined, env, warn);
  return pages.length;
}

/** The ready drawings of Home's chart (src/lib/ready-drawings.ts). Without one a press waits for the chart's script, so a view the build had to leave out only warns after a refresh. @param {string} html @param {Record<string, string | undefined>} env @param {(line: string) => void} warn */
export function checkReadyDrawings(html, env, warn) {
  const found = readyData(html), { changes = {}, left = {} } = found ?? {};
  const reasons = Object.entries(left).map(([view, reason]) => `"${view}": ${reason}.`);
  stopOrWarn(!found ? 'Home has no ready drawings.' : reasons.length ? `Home lacks a ready drawing or a point's card, so a press waits for the chart. ${reasons.join(' ')}` : undefined, env, warn);
  return Object.keys(changes);
}
