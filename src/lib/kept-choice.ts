/**
 * What a visitor chose on a page, for a reload and for Back. A new visit starts at the defaults.
 *
 * Where the controls beside it are in the address, a choice goes there too. The others live in the page's own history
 * entry, so a link never carries them. Both can hold anything, so a page only takes a value it offers.
 *
 * The server draws every page at its defaults. A block that has to wait for its script to draw something else is held:
 * its buttons already say what was chosen, the drawing or rows are out of sight, and it is as tall as the visitor left
 * it. So the default never shows, and Back lands in the same place.
 */
type Kept = Record<string, unknown>;
const HEIGHT_KEY = 'aistats:height:';
/** How long a block on the screen waits for its script before the default shows after all. */
const HOLD_MS = 4000;
const GIVE_UP = 'keeping-lost';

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
 * Inline snippet placed before a [data-hold] block, which the server drew at its defaults, and before its controls. It
 * sets the controls and hides what has to wait as the browser reads them, so no paint in between shows the default.
 * `pending` is an expression that reads `block`, `kept` (what the history entry keeps) and `search` (the address), once
 * the block has the element `after`, which follows its controls. It gives null when the default is what the visitor
 * wants, or else [parts, buttons, undo]: the parts that wait, as words in data-keeping (page.css), the buttons to press,
 * and what else to put back. The rest of the block stays in sight. Its script calls `drawn`, and if that never comes,
 * the controls go back and the default shows. `when` is a cheap look at `kept` and `search`: most visits stop there.
 */
export const holdBlock = (when: string, pending: string, after?: string): string =>
  `try{(function(script,kept,search){if(!(${when}))return;var block,reading=new MutationObserver(function(){
block=block||script.parentNode.querySelector("[data-hold]");if(!block)return;
${after ? `if(!block.querySelector("${after}")){block.dataset.keeping="soon";return}delete block.dataset.keeping;` : ''}reading.disconnect();
var wait=${pending};if(!wait)return;
var press=wait[1].map(function(b){return [b,b.parentElement.querySelector('[aria-pressed="true"]')]});
function set(on){press.forEach(function(p){if(p[1])p[1].setAttribute("aria-pressed",String(!on));p[0].setAttribute("aria-pressed",String(on))})}
set(true);block.dataset.keeping=wait[0];
var n=performance.getEntriesByType("navigation")[0].type==="navigate"?0:Number(sessionStorage.getItem("${HEIGHT_KEY}"+location.pathname+":"+block.dataset.hold));if(n>0&&n<20000)block.style.minHeight=n+"px";
block.addEventListener("${GIVE_UP}",function(){if(!("keeping" in block.dataset))return;set(false);if(wait[2])wait[2]();delete block.dataset.keeping;block.style.minHeight=""});
new IntersectionObserver(function(e,o){if(!e.some(function(x){return x.isIntersecting}))return;o.disconnect();setTimeout(function(){block.dispatchEvent(new Event("${GIVE_UP}"))},${HOLD_MS})}).observe(block)
});reading.observe(script.parentNode,{childList:true,subtree:true})})(document.currentScript,${KEPT},new URLSearchParams(location.search))}catch(e){}`.replaceAll('\n', '');
/** The held choice cannot be drawn, so the block shows the default, buttons included. */
export const giveUp = (block: Element): void => { block.dispatchEvent(new Event(GIVE_UP)); };

const remembered = new WeakSet<Element>();
/** Shows the parts of the held block around this element, and keeps its height for the way Back. */
export function drawn(inside: Element | null | undefined): void {
  const block = inside?.closest<HTMLElement>('[data-hold]');
  if (!block) return;
  delete block.dataset.keeping;
  block.style.minHeight = '';
  if (remembered.has(block)) return;
  remembered.add(block);
  addEventListener('pagehide', () => { try { sessionStorage.setItem(`${HEIGHT_KEY}${location.pathname}:${block.dataset.hold}`, String(block.offsetHeight)); } catch { /* storage blocked */ } });
}
