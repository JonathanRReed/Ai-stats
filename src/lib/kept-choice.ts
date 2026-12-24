/**
 * What a visitor chose on a page, for a reload and for Back. A new visit starts at the defaults.
 *
 * Where the controls beside it are in the address, a choice goes there too. The others live in the page's own history
 * entry, so a link never carries them. Both can hold anything, so a page only takes a value it offers.
 *
 * The server draws every page at its defaults. A block that has to wait for its script to draw something else is held:
 * out of sight and as tall as the visitor left it, so the default never shows and Back lands in the same place.
 */
type Kept = Record<string, unknown>;
const HEIGHT_KEY = 'aistats:height:';
/** How long a block on the screen waits for its script before the default shows after all. */
const HOLD_MS = 6000;

const read = (state: unknown): Kept => {
  const kept = (state as { kept?: unknown } | null)?.kept;
  return kept && typeof kept === 'object' ? kept as Kept : {};
};
const write = (kept: Kept): void => { try { history.replaceState({ ...history.state, kept }, ''); } catch { /* history unavailable */ } };

let current: Kept | null = null;
const here = (): Kept => {
  // A link to a place on the same page makes an entry of its own, for a page that still shows these choices.
  if (!current) addEventListener('hashchange', () => write(current!));
  return current ??= read(history.state);
};
/** The value kept under this name, if the page offers it. */
export const keptChoice = <T extends string>(name: string, offered: readonly T[]): T | null => offered.find((value) => value === here()[name]) ?? null;
/** Keeps a choice in this history entry. The default leaves nothing behind. */
export function keepChoice(name: string, value: string, fallback: string): void {
  current = { ...here(), [name]: value };
  if (value === fallback) delete current[name];
  write(current);
}

/** For inline scripts: what this history entry keeps. */
export const KEPT = '((history.state||{}).kept||{})';
/**
 * Inline snippet placed right after a [data-hold] block. `pending` is an expression that is true when a choice is on its
 * way: `kept` is what the history entry keeps and `search` the address. The block's script calls `drawn`.
 */
export const holdBlock = (pending: string): string =>
  `try{(function(b,kept,search){if(!(${pending}))return;b.dataset.keeping="";var n=performance.getEntriesByType("navigation")[0].type==="navigate"?0:Number(sessionStorage.getItem("${HEIGHT_KEY}"+location.pathname+":"+b.dataset.hold));if(n>0&&n<20000)b.style.minHeight=n+"px";new IntersectionObserver(function(e,o){if(!e.some(function(x){return x.isIntersecting}))return;o.disconnect();setTimeout(function(){delete b.dataset.keeping;b.style.minHeight=""},${HOLD_MS})}).observe(b)})(document.currentScript.previousElementSibling,${KEPT},new URLSearchParams(location.search))}catch(e){}`;

const remembered = new WeakSet<Element>();
/** Shows the held block around this element, and keeps its height for the way Back. */
export function drawn(inside: Element | null | undefined): void {
  const block = inside?.closest<HTMLElement>('[data-hold]');
  if (!block) return;
  delete block.dataset.keeping;
  block.style.minHeight = '';
  if (remembered.has(block)) return;
  remembered.add(block);
  addEventListener('pagehide', () => { try { sessionStorage.setItem(`${HEIGHT_KEY}${location.pathname}:${block.dataset.hold}`, String(block.offsetHeight)); } catch { /* storage blocked */ } });
}
