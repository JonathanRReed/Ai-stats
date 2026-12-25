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
/**
 * How long a block on the screen waits for its script before the default shows after all. page.css has the last word a
 * second later (keeping-limit), so nothing stays hidden when no script runs any more.
 */
const HOLD_MS = 4000;
const GIVE_UP = 'keeping-lost', TAKEN = 'keeping-taken';

/**
 * What this page keeps, one copy for its inline scripts and its modules, read from the history entry the first time.
 * A link to a place on the same page makes a new, empty entry, for a page that still shows these choices. So they go
 * along, also when that happens before any module has loaded. Runs inline from its own source.
 */
function pageChoices(): Kept {
  const page = globalThis as typeof globalThis & { keptChoices?: Kept };
  if (page.keptChoices) return page.keptChoices;
  const kept = history.state?.kept;
  page.keptChoices = kept && typeof kept === 'object' ? kept as Kept : {};
  addEventListener('hashchange', () => {
    if (!history.state?.kept && !Object.keys(page.keptChoices!).length) return;
    try { history.replaceState({ ...history.state, kept: page.keptChoices }, ''); } catch { /* history unavailable */ }
  });
  return page.keptChoices;
}
/** The value kept under this name, if the page offers it. */
export const keptChoice = <T extends string>(name: string, offered: readonly T[]): T | null => offered.find((value) => value === pageChoices()[name]) ?? null;
/** Keeps a choice in this history entry. The default leaves nothing behind. */
export function keepChoice(name: string, value: string, fallback: string): void {
  const kept = pageChoices();
  if (value === fallback) delete kept[name]; else kept[name] = value;
  try { history.replaceState({ ...history.state, kept }, ''); } catch { /* history unavailable */ }
}

/** For inline scripts: what this page keeps. */
export const KEPT = `(${String(pageChoices)})()`;
/**
 * Inline snippet placed before a [data-hold] block, which the server drew at its defaults, and before its controls. It
 * sets the controls and hides what has to wait as the browser reads them, so no paint in between shows the default.
 * `pending` is an expression that reads `block`, `kept` (what the history entry keeps) and `search` (the address), once
 * the block has the element `after`, which follows its controls. It gives null when the default is what the visitor
 * wants, or else [parts, buttons, undo]: the parts that wait, as words in data-keeping (page.css), the buttons to press,
 * and what else to put back. The rest of the block stays in sight. Its script calls `takeOver` if it draws the buttons,
 * and `drawn`. If that never comes, the controls go back and the default shows. `when` is a cheap look at `kept` and
 * `search`: most visits stop there. The way out is ready before anything is hidden.
 */
export const holdBlock = (when: string, pending: string, after?: string): string =>
  `try{(function(script,kept,search){if(!(${when}))return;var block,reading=new MutationObserver(function(){
block=block||script.parentNode.querySelector("[data-hold]");if(!block)return;
${after ? `if(!block.querySelector("${after}")){block.dataset.keeping="soon";return}delete block.dataset.keeping;` : ''}reading.disconnect();
var wait=${pending};if(!wait)return;var undo=wait[2];
var press=wait[1].map(function(b){return [b,b.parentElement.querySelector('[aria-pressed="true"]')]});
function set(on){press.forEach(function(p){if(p[1])p[1].setAttribute("aria-pressed",String(!on));p[0].setAttribute("aria-pressed",String(on))})}
function restart(){if(!("keeping" in block.dataset))return clearInterval(waiting);document.getAnimations().forEach(function(a){if(/^keeping-(limit|end)$/.test(a.animationName))a.currentTime=0})}
block.addEventListener("${TAKEN}",function(){set(false);press=[];undo=null});
block.addEventListener("${GIVE_UP}",function(){if(!("keeping" in block.dataset))return;set(false);if(undo)undo();delete block.dataset.keeping;block.style.minHeight=""});
var waiting=setInterval(restart,1000);
new IntersectionObserver(function(e,o){if(!e.some(function(x){return x.isIntersecting}))return;o.disconnect();clearInterval(waiting);restart();setTimeout(function(){block.dispatchEvent(new Event("${GIVE_UP}"))},${HOLD_MS})}).observe(block);
set(true);block.dataset.keeping=wait[0];restart();
try{var n=performance.getEntriesByType("navigation")[0].type==="navigate"?0:Number(sessionStorage.getItem("${HEIGHT_KEY}"+location.pathname+":"+block.dataset.hold));if(n>0&&n<20000)block.style.minHeight=n+"px"}catch(e){}
});reading.observe(script.parentNode,{childList:true,subtree:true});
document.addEventListener("DOMContentLoaded",function(){reading.disconnect();if(block&&block.dataset.keeping==="soon")delete block.dataset.keeping})
})(document.currentScript,${KEPT},new URLSearchParams(location.search))}catch(e){}`.replaceAll('\n', '');
const blockAround = (inside: Element | null | undefined) => inside?.closest<HTMLElement>('[data-hold]');
/**
 * For a component that draws the buttons, before it sets the kept choice in the same step. The buttons get the server's
 * values back, which is what the component believes they have, so it writes every change from here on and they always
 * say what it draws. True when the block still waits; `lost` runs when that wait ends before `drawn`.
 */
export function takeOver(inside: Element | null | undefined, lost?: () => void): boolean {
  const block = blockAround(inside);
  if (!block) return false;
  block.dispatchEvent(new Event(TAKEN));
  if (lost) block.addEventListener(GIVE_UP, lost);
  return 'keeping' in block.dataset;
}
/** The held choice cannot be drawn, so the block shows the default, buttons included. */
export const giveUp = (block: Element): void => { block.dispatchEvent(new Event(GIVE_UP)); };

const remembered = new WeakSet<Element>();
/** Shows the parts of the held block around this element, and keeps its height for the way Back. */
export function drawn(inside: Element | null | undefined): void {
  const block = blockAround(inside);
  if (!block) return;
  delete block.dataset.keeping;
  block.style.minHeight = '';
  if (remembered.has(block)) return;
  remembered.add(block);
  addEventListener('pagehide', () => { try { sessionStorage.setItem(`${HEIGHT_KEY}${location.pathname}:${block.dataset.hold}`, String(block.offsetHeight)); } catch { /* storage blocked */ } });
}
