import { brotliCompressSync, constants } from 'node:zlib';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, posix } from 'node:path';

const compressed = body => brotliCompressSync(body, { params: { [constants.BROTLI_PARAM_QUALITY]: 4 } }).length;
const LOADED_ISLAND = /<astro-island\b[^>]*\bclient="load"[^>]*>/g;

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
  const islands = [...html.matchAll(LOADED_ISLAND)].map(match => match[0]);
  const entries = islands.flatMap(tag => [...tag.matchAll(/\b(?:component|renderer)-url="([^"]+)"/g)].map(match => match[1]));
  const data = islands.flatMap(tag => [...tag.matchAll(/&quot;catalogUrl&quot;:\[0,&quot;([^&]+)&quot;/g)].map(match => match[1]));
  const scripts = importedFiles([...linked.filter(url => url.endsWith('.js')), ...entries], url => read(url)?.text);
  const files = new Set([...linked, ...scripts, ...data]);
  return [...files].reduce((sum, url) => sum + (read(url)?.size ?? 0), compressed(html));
}

/**
 * Weighs every page of a build and stops it when one is over the limit for its kind. A kind is a page ("index.html"),
 * a folder ("models/"), or "*" for all others, so a new page has a limit from its first day.
 * @param {string} root @param {Record<string, number>} most kB by kind
 */
export function checkPageWeights(root, most) {
  const read = siteReader(root), heaviest = {};
  for (const page of readdirSync(root, { recursive: true }).filter(name => name.endsWith('.html')).sort()) {
    const kind = [page, `${page.split('/')[0]}/`].find(name => name in most) ?? '*';
    const size = Math.round(pageWeight(readFileSync(join(root, page), 'utf8'), read) / 1000);
    if (size > (heaviest[kind]?.size ?? 0)) heaviest[kind] = { page, size };
  }
  const over = Object.entries(heaviest).filter(([kind, { size }]) => size > most[kind]);
  if (over.length) throw new Error(`Release blocked: a first visit loads too much. ${over.map(([kind, { page, size }]) => `${page}: ${size} kB, limit ${most[kind]}.`).join(' ')} Find what grew, or raise the limit in scripts/validate-build.mjs and say why.`);
  return Object.fromEntries(Object.entries(heaviest).map(([kind, { page, size }]) => [kind, `${size} of ${most[kind]} kB (${page})`]));
}
