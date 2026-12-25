/**
 * The visitor's reasoning levels, shared by Home, Explore and Benchmarks: "Max reasoning", and the Levels menu beside
 * it. They live on <html data-max data-off="low none">, set before the first paint, and read the same way as a link.
 *
 * A link says `max=1` when Max or Persistent is on and `max=0` when neither is, and `off=low+none` when other levels
 * are off. With only one of the two top levels on, `off` names the one that is not: `max=1&off=persistent`. It names
 * what is hidden, so a level a lab invents later still shows in an old link, and a page that lacks a level can ignore
 * it. A link that says either one decides all levels, so an old `max=1` link opens as it always did, and it is never
 * saved. The address says nothing until a control has been used, and only a press is saved. Explore's older links
 * name the levels that stay, `reason=high&reason=low`, and still open on those alone.
 */
import { DEFAULT_OFF, LEVEL_ROWS, levelOut, TOP_LEVELS, type LevelRow, type LevelsOff } from './levels';

const KEY = 'ai-stats:max-reasoning', OFF_KEY = 'ai-stats:levels-off';
const PARAM = 'max', OFF_PARAM = 'off', KEPT_PARAM = 'reason';
/** What a change made by a press carries, unlike one made by Back or by a page. */
const PRESS = 'press';
const CHANGED = 'ai-stats:max-reasoning';
/** Sent by a control or a list in plain HTML right after it is parsed, so it is never seen in the wrong state. */
const DRAWN = 'ai-stats:levels-drawn';
export const LEVELS_DRAWN = `dispatchEvent(new Event("${DRAWN}"))`;
/** Ticks the boxes and names the controls that were just added to the page. */
export const drawLevels = (): void => { window.dispatchEvent(new Event(DRAWN)); };
/** When a page's own script has to look at the levels again. */
export const LEVEL_EVENTS = [CHANGED, DRAWN];
/** Sent by a [data-pick] list after its rows were put in, for a page that numbers them or listens to them. */
export const LEVELS_PICKED = 'ai-stats:levels-picked';

/**
 * Runs inline in <head>, before the first paint, and runs the controls that are plain HTML for good: [data-max-toggle],
 * [data-levels] menus and [data-levels-default]. It also answers a chart's Max button until its own script runs
 * ([data-live]), so a press works on a slow connection. A chart's two drawings each carry a button that already says
 * what that drawing shows, and React must find its own untouched, so only the still one is ever changed here. Focus
 * follows from one drawing's button to the other's.
 *
 * In the open menu it brings a row reached by keyboard fully into view, since Firefox leaves one half off the screen.
 *
 * Escape closes an open menu, and is then used up: a chart's own Escape leaves a pinned point alone.
 *
 * window.levelsOff and window.levelOut serve the scripts of the lists.
 */
export const MAX_BOOT = `(function(){
var d=document.documentElement,L=${JSON.stringify(LEVEL_ROWS)},T=${JSON.stringify([...TOP_LEVELS])},out=${String(levelOut).replace(/\s+/g, ' ')};
function all(s,r){return Array.from((r||document).querySelectorAll(s))}
function has(a,l){return a.indexOf(l)>=0}
function list(s){s=(s||"").split(" ");return L.filter(function(l){return has(s,l)})}
function read(m,s){s=list(s);return L.filter(function(l){return has(s,l)||m!=="1"&&has(T,l)})}
function full(){return read(d.dataset.max,d.dataset.off)}
function put(F){var m=T.some(function(l){return !has(F,l)}),s=F.filter(function(l){return m||!has(T,l)}).join(" ");if(m)d.dataset.max="1";else delete d.dataset.max;if(s)d.dataset.off=s;else delete d.dataset.off}
function linked(){var p=new URLSearchParams(location.search),m=p.get("${PARAM}"),o=p.get("${OFF_PARAM}"),k=list(p.getAll("${KEPT_PARAM}").join(" "));if(k.length){put(L.filter(function(l){return !has(k,l)}));return true}if(m!=="0"&&m!=="1"&&!list(o).length)return false;put(read(m,o));return true}
function tell(by){dispatchEvent(new CustomEvent("${CHANGED}",{detail:by}))}
function boxes(){return all("[data-levels] input")}
function tops(){var h=T.filter(function(l){return boxes().some(function(i){return i.value===l})});return h.length?h:T}
function pressed(F){var t=tops(),n=t.filter(function(l){return has(F,l)}).length;return n?n<t.length?"mixed":"false":"true"}
function half(){if(pressed(full())==="mixed")all(".max-still .max-toggle").forEach(function(t){t.setAttribute("aria-pressed","mixed")})}
function draw(){var F=full(),same=F.join()===T.join(),p=pressed(F);
all("[data-max-toggle]").forEach(function(t){t.setAttribute("aria-pressed",p)});
half();
all("[data-levels]").forEach(function(e){var n=0,own=true;all("input",e).forEach(function(i){i.checked=!has(F,i.value);if(!i.checked)n++;if(i.checked===has(T,i.value))own=false});
e.querySelector("[data-levels-off]").textContent=own?"":n?", "+n+" off":", all on";e.querySelector("[data-levels-default]").setAttribute("aria-disabled",String(same))})}
function choose(F,both){var was=full();function moved(l){return both||has(F,l)!==has(was,l)}
var t=T.some(moved);put(F);var m=d.dataset.max==="1",s=d.dataset.off||"";
try{var k=list(localStorage.getItem("${OFF_KEY}")),n=L.filter(function(l){return has(T,l)?t?m&&has(F,l):has(k,l):has(moved(l)?F:k,l)}).join(" ");
if(t)localStorage.setItem("${KEY}",m?"1":"0");if(n)localStorage.setItem("${OFF_KEY}",n);else localStorage.removeItem("${OFF_KEY}")}catch(e){}
try{var u=new URL(location.href);u.searchParams.set("${PARAM}",m?"1":"0");if(s)u.searchParams.set("${OFF_PARAM}",s);else u.searchParams.delete("${OFF_PARAM}");u.searchParams.delete("${KEPT_PARAM}");history.replaceState(history.state,"",u)}catch(e){}
tell("${PRESS}")}
if(!linked())try{put(read(localStorage.getItem("${KEY}"),localStorage.getItem("${OFF_KEY}")))}catch(e){}
window.levelsOff=full;window.levelOut=out;
document.addEventListener("DOMContentLoaded",draw);addEventListener("${CHANGED}",draw);addEventListener("${DRAWN}",draw);
addEventListener("popstate",function(){if(linked())tell()});
document.addEventListener("click",function(e){var t=e.target;if(!t.closest)return;
if(t.closest("[data-levels-default]")){if(full().join()!==T.join())choose(T,true);return}
var b=t.closest(".max-toggle:not([data-live])");if(!b||b.disabled)return;
var F=full(),on=pressed(F)==="true";choose(L.filter(function(l){return has(T,l)?on:has(F,l)}));
if(!b.offsetParent)all(".max-pair .max-toggle").forEach(function(o){if(o.offsetParent)o.focus({preventScroll:true})})});
document.addEventListener("change",function(e){var i=e.target,b=i.closest&&i.closest("[data-levels]");if(!b)return;
var on=[],here=all("input",b).map(function(x){if(x.checked)on.push(x.value);return x.value}),F=full(),none=F.length===L.length;
choose(on.length?L.filter(function(l){return has(here,l)?!has(on,l):has(T,l)&&has(T,i.value)?!i.checked:none?has(T,l):has(F,l)}):L)});
["pointerdown","focusin"].forEach(function(n){document.addEventListener(n,function(e){all("details.levels-menu[open]").forEach(function(m){if(!m.contains(e.target))m.open=false;else if(n==="focusin"&&e.target.matches(":focus-visible"))e.target.scrollIntoView({block:"nearest"})})})});
document.addEventListener("keydown",function(e){if(e.key==="Escape")all("details.levels-menu[open]").forEach(function(m){m.open=false;m.querySelector("summary").focus();e.preventDefault()})})
})()`.replaceAll('\n', '');

/** How long a page waits for its file before it says so. */
const FILE_WAIT_MS = 12_000;
/**
 * A page holds the rows for the default and for "Max reasoning". Any other choice, which <html data-off> marks, needs
 * the page's file. This asks for it when the Levels menu opens, or at once in <head> for a saved choice or a link.
 * window.levelFile gives its text. After a failure the next call asks again.
 */
export const levelFile = (url: string): string => `(function(){var got;
window.levelFile=function(){return got=got||fetch(${JSON.stringify(url)},{signal:AbortSignal.timeout(${FILE_WAIT_MS})}).then(function(r){if(!r.ok)throw Error(r.status);return r.text()}).catch(function(e){got=0;throw e})};
function early(){levelFile().catch(function(){})}
if(document.documentElement.dataset.off)early();
document.addEventListener("toggle",function(e){if(e.target.open&&e.target.matches("[data-levels]"))early()},true)
})()`.replaceAll('\n', '');

/**
 * Fills [data-pick="6"] lists, inline in <head> after MAX_BOOT and levelFile. Such a list opens on the default rows and
 * holds a <template> with the rows for the default and for Max on (levelOpeners), best first. The file has the same
 * template, by its data-rows, with every row any choice can need (levelPicks). `data-l` is a row's tag and `data-of`
 * its model: the first rows still on, one for each model, are the list. While the file is on its way the list is
 * blank, never at the wrong levels, and if it fails the list says so. A list the browser is still reading stays blank
 * too: its last default rows would come in after the picked ones. LEVELS_DRAWN follows each list.
 */
export const LEVEL_LISTS = `(function(){
var d=document.documentElement,file,asking,lost,home;
function all(s,r){return Array.from((r||document).querySelectorAll(s))}
function why(){var i=all("input",document.querySelector("[data-levels]")),n=i.filter(function(x){return !x.checked}).map(function(x){return x.closest("label").querySelector("span").firstChild.textContent});
return !n.length?"There is nothing to show.":n.length===i.length?"Every level is off, so there is nothing to show.":"Nothing is left with "+(n.length>1?n.slice(0,-1).join(", ")+" and ":"")+n[n.length-1]+" off."}
function pick(b,F,gone){if(!d.dataset.off&&!d.dataset.max&&!b.dataset.picked)return;var t=b.querySelector("template"),seen=[],key=[],rows=[];
if(!gone)Array.from(t.content.children).forEach(function(e,i){var g=e.dataset.of;if(!g||rows.length>=+b.dataset.pick||seen.indexOf(g)>=0||levelOut(e.dataset.l,F))return;seen.push(g);key.push(i);rows.push(e)});
if(!rows.length)rows=all("[data-none]",t.content);key=key.join()||(gone?"gone":"none");
if(b.dataset.picked!==key){Array.from(b.children).forEach(function(c){if(c!==t)c.remove()});rows.forEach(function(e){b.append(document.importNode(e,true))});b.dataset.picked=key}
all("[data-why]",b).forEach(function(e){e.textContent=gone?"The rows for your levels could not load.":why()});all("[data-again]",b).forEach(function(e){e.hidden=!gone});
b.dispatchEvent(new Event("${LEVELS_PICKED}",{bubbles:true}));
if(home===b){home=0;var f=all("a,button",b).filter(function(e){return e.offsetParent})[0];if(f)f.focus({preventScroll:true})}}
function unread(b){if(document.readyState!=="loading")return false;while(b&&!b.nextSibling)b=b.parentElement;return !b}
function draw(){var other=d.dataset.off,F=levelsOff();
if(other&&!file&&!asking&&!lost){asking=1;levelFile().then(function(h){file=document.createElement("template");file.innerHTML=h},function(){lost=1}).then(function(){asking=0;draw();lost=0})}
all("[data-pick]").forEach(function(b){if(unread(b))return;var t=file&&!("full" in b.dataset)&&file.content.querySelector('[data-rows="'+b.dataset.rows+'"]');
if(t){b.querySelector("template").replaceWith(t);b.dataset.full="";if(b.dataset.picked)b.dataset.picked="page"}
var short=other&&!("full" in b.dataset),wait=!!short&&!lost&&!file;b.toggleAttribute("data-wait",wait);if(!wait)pick(b,F,short)})}
addEventListener("${CHANGED}",draw);addEventListener("${DRAWN}",draw);
document.addEventListener("click",function(e){var b=e.target.closest&&e.target.closest("[data-pick] :is([data-again],[data-levels-default])");if(!b)return;home=b.closest("[data-pick]");if(b.matches("[data-again]"))draw()},true)
})()`.replaceAll('\n', '');

const page = (): DOMStringMap => document.documentElement.dataset;
/** True when Max, Persistent or both are on. The charts show the two together. */
export const maxShown = (): boolean => page().max === '1';
export const levelsOff = (): LevelsOff => {
  const named = (page().off ?? '').split(' ');
  return new Set(LEVEL_ROWS.filter((row): row is LevelRow => named.includes(row) || (!maxShown() && TOP_LEVELS.has(row))));
};

/** A choice in the words of <html> and of a link. */
const words = (off: LevelsOff): { max: boolean; off: string } => {
  const max = [...TOP_LEVELS].some((row) => !off.has(row as LevelRow));
  return { max, off: LEVEL_ROWS.filter((row) => off.has(row) && (max || !TOP_LEVELS.has(row))).join(' ') };
};
function show(off: LevelsOff): void {
  const { dataset } = document.documentElement, choice = words(off);
  if (choice.max) dataset.max = '1'; else delete dataset.max;
  if (choice.off) dataset.off = choice.off; else delete dataset.off;
}
/** Turns Max and Persistent on or off together. The address says so at once, whether or not the page adds a history entry. */
export function setMaxShown(on: boolean): void {
  const before = levelsOff(), after = new Set(LEVEL_ROWS.filter((row) => TOP_LEVELS.has(row) ? !on : before.has(row)));
  try {
    localStorage.setItem(KEY, on ? '1' : '0');
    const saved = (localStorage.getItem(OFF_KEY) ?? '').split(' ').filter((row) => row && !TOP_LEVELS.has(row)).join(' ');
    if (saved) localStorage.setItem(OFF_KEY, saved); else localStorage.removeItem(OFF_KEY);
  } catch { /* storage blocked: the choice lasts as long as the page */ }
  markEntry(after);
  if (levelsKey(after) === levelsKey(before)) return;
  show(after);
  window.dispatchEvent(new CustomEvent(CHANGED, { detail: PRESS }));
}
/** Turns levels on for this page alone, because the visitor's own selection holds them. Nothing is saved. */
export function showLevels(rows: Iterable<LevelRow>): void {
  const off = new Set(levelsOff());
  for (const row of rows) off.delete(row);
  show(off);
  window.dispatchEvent(new CustomEvent(CHANGED));
}
/** Any level turned on or off, here or by Back and Forward. */
export function onMaxChange(run: () => void, signal?: AbortSignal): () => void {
  window.addEventListener(CHANGED, run, { signal });
  return () => window.removeEventListener(CHANGED, run);
}
/** The same, for a press alone. */
export const onLevelPress = (run: () => void, signal?: AbortSignal): (() => void) => {
  const pressed = (event: Event) => { if ((event as CustomEvent).detail === PRESS) run(); };
  window.addEventListener(CHANGED, pressed, { signal });
  return () => window.removeEventListener(CHANGED, pressed);
};
/** Writes the page's levels into a link, so it opens on them whatever the reader has saved. */
export function writeLevels(params: URLSearchParams, levels: LevelsOff = levelsOff()): URLSearchParams {
  const { max, off } = words(levels);
  params.set(PARAM, max ? '1' : '0');
  if (off) params.set(OFF_PARAM, off); else params.delete(OFF_PARAM);
  params.delete(KEPT_PARAM);
  return params;
}
/** Writes levels into the history entry the visitor is on, so a reload and Back open on them. */
export function markEntry(levels: LevelsOff): void {
  const url = new URL(location.href);
  writeLevels(url.searchParams, levels);
  try { history.replaceState(history.state, '', url); } catch { /* history unavailable */ }
}
/** A link made on this page: it keeps the choice once a control has been used. */
export function keepMax(params: URLSearchParams, from: URLSearchParams = new URLSearchParams(location.search)): URLSearchParams {
  const value = from.get(PARAM), off = from.get(OFF_PARAM);
  if (value === '0' || value === '1') params.set(PARAM, value);
  if (off) params.set(OFF_PARAM, off);
  return from.has(KEPT_PARAM) ? writeLevels(params) : params;
}
/** The choice as one word, which is the same word for the same choice. */
export const levelsKey = (off: LevelsOff = levelsOff()): string => LEVEL_ROWS.filter((row) => off.has(row)).join(' ');
/** Whether a drawing without the levels in `off` is what the visitor chose. While a chart hydrates it holds the default, so with one level off it is not, even though Max is as they left it. */
export const isChoice = (off: LevelsOff): boolean => levelsKey(off) === levelsKey();
export const DEFAULT_KEY = levelsKey(DEFAULT_OFF);
/** A choice the page does not hold the models or rows for: anything but the default and "Max reasoning". */
export const isOwnChoice = (off: LevelsOff): boolean => off.size > 0 && levelsKey(off) !== DEFAULT_KEY;
