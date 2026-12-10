import type { ModelSearchEntry } from './model-search-index';

const fold = (value: string) => value.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, ' ').trim();

type Folded = { name: string; lab: string; words: string[] };
const cache = new WeakMap<ModelSearchEntry, Folded>();
const foldedOf = (entry: ModelSearchEntry): Folded => {
  let value = cache.get(entry);
  if (!value) { value = { name: entry.n.toLowerCase(), lab: entry.p.toLowerCase(), words: `${fold(entry.n)} ${fold(entry.p)}`.split(' ') }; cache.set(entry, value); }
  return value;
};

/**
 * True when `a` and the first `bLength` characters of `b` differ by at most one substitution,
 * insertion, deletion or adjacent swap. Index-based, so the palette can run it on every keystroke.
 */
export function withinOneEdit(a: string, b: string, bLength = b.length): boolean {
  const aLength = a.length;
  if (Math.abs(aLength - bLength) > 1) return false;
  let i = 0;
  while (i < aLength && i < bLength && a.charCodeAt(i) === b.charCodeAt(i)) i++;
  if (i === aLength && i === bLength) return true;
  if (aLength === bLength) return same(a, b, i + 1, i + 1, aLength) || (a[i] === b[i + 1] && a[i + 1] === b[i] && same(a, b, i + 2, i + 2, aLength));
  return aLength > bLength ? same(a, b, i + 1, i, aLength) : same(a, b, i, i + 1, aLength);
}
/** Whether a[ai..aEnd) equals b from bi onward, for the same number of characters. */
function same(a: string, b: string, ai: number, bi: number, aEnd: number): boolean {
  for (; ai < aEnd; ai++, bi++) if (a.charCodeAt(ai) !== b.charCodeAt(bi)) return false;
  return true;
}

const prefixMatch = (token: string, words: string[]) => words.some((word) => word.startsWith(token));
/** From four letters, a query word may carry one typo against a word or the start of one. */
const typoMatch = (token: string, words: string[]) => token.length >= 4 && words.some((word) => {
  const first = word.charCodeAt(0) === token.charCodeAt(0) || word.charCodeAt(1) === token.charCodeAt(1) || word.charCodeAt(0) === token.charCodeAt(1);
  if (!first) return false;
  if (withinOneEdit(token, word)) return true;
  for (let length = token.length - 1; length <= token.length + 1; length++) if (length < word.length && withinOneEdit(token, word, length)) return true;
  return false;
});

/**
 * Palette ranking, keeping the index order inside each tier: the whole query as written, then
 * every query word as a word prefix ("claud fable"). Only when neither finds anything, the same
 * with one typo per word ("antrhopic opus").
 */
export function matchModelSearch(entries: ModelSearchEntry[], query: string, limit: number): ModelSearchEntry[] {
  const raw = query.trim().toLowerCase();
  if (!raw) return entries.slice(0, limit);
  const folded = fold(raw);
  const tokens = folded ? folded.split(' ') : [];
  const whole: ModelSearchEntry[] = [], words: ModelSearchEntry[] = [];
  for (const entry of entries) {
    const folded = foldedOf(entry);
    if (folded.name.includes(raw) || folded.lab.includes(raw)) {
      whole.push(entry);
      if (whole.length >= limit) return whole;
    } else if (tokens.length && tokens.every((token) => prefixMatch(token, folded.words))) words.push(entry);
  }
  const found = [...whole, ...words];
  // Typos are the fallback for a search that found nothing as typed.
  if (found.length || !tokens.some((token) => token.length >= 4)) return found.slice(0, limit);
  for (const entry of entries) {
    const list = foldedOf(entry).words;
    if (tokens.every((token) => prefixMatch(token, list) || typoMatch(token, list))) {
      found.push(entry);
      if (found.length >= limit) break;
    }
  }
  return found;
}
