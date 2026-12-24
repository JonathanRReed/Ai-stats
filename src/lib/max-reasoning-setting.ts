/**
 * The visitor's reasoning levels, shared by Home, Explore and Benchmarks: "Max reasoning", and the Levels menu beside
 * it. They live on <html data-max data-off="low none">, set before the first paint, and read the same way as a link.
 *
 * A link says `max=1` when Max or Persistent is on and `max=0` when neither is, and `off=low+none` when other levels
 * are off. With only one of the two top levels on, `off` names the one that is not: `max=1&off=persistent`. It names
 * what is hidden, so a level a lab invents later still shows in an old link, and a page that lacks a level can ignore
 * it. A link that says either one decides all levels, so an old `max=1` link opens as it always did, and it is never
 * saved. The address says nothing until a control has been used, and only a press is saved.
 */
import { LEVEL_ROWS, levelOut, TOP_LEVELS, type LevelRow, type LevelsOff } from './levels';

const KEY = 'ai-stats:max-reasoning', OFF_KEY = 'ai-stats:levels-off';
const PARAM = 'max', OFF_PARAM = 'off';
const CHANGED = 'ai-stats:max-reasoning';
/** Sent by a control or a list in plain HTML right after it is parsed, so it is never seen in the wrong state. */
const DRAWN = 'ai-stats:levels-drawn';
export const LEVELS_DRAWN = `dispatchEvent(new Event("${DRAWN}"))`;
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
 * It also fills [data-pick="6"] lists. Such a list opens on the default rows and holds a <template> with every row any
 * choice can need, best first (levelPicks). `data-l` is a row's tag and `data-of` its model: the first rows still on,
 * one for each model, are the list. window.levelsOff and window.levelOut serve the lists with more to draw.
 */
export const MAX_BOOT = `(function(){
var d=document.documentElement,L=${JSON.stringify(LEVEL_ROWS)},T=${JSON.stringify([...TOP_LEVELS])},out=${String(levelOut).replace(/\s+/g, ' ')};
function all(s,r){return Array.from((r||document).querySelectorAll(s))}
function has(a,l){return a.indexOf(l)>=0}
function list(s){s=(s||"").split(" ");return L.filter(function(l){return has(s,l)})}
function read(m,s){s=list(s);return L.filter(function(l){return has(s,l)||m!=="1"&&has(T,l)})}
function full(){return read(d.dataset.max,d.dataset.off)}
function put(F){var m=T.some(function(l){return !has(F,l)}),s=F.filter(function(l){return m||!has(T,l)}).join(" ");if(m)d.dataset.max="1";else delete d.dataset.max;if(s)d.dataset.off=s;else delete d.dataset.off}
function linked(){var p=new URLSearchParams(location.search),m=p.get("${PARAM}"),o=p.get("${OFF_PARAM}");if(m!=="0"&&m!=="1"&&!list(o).length)return false;put(read(m,o));return true}
function tell(){dispatchEvent(new Event("${CHANGED}"))}
function boxes(){return all("[data-levels] input")}
function tops(){var h=T.filter(function(l){return boxes().some(function(i){return i.value===l})});return h.length?h:T}
function pressed(F){var t=tops(),n=t.filter(function(l){return has(F,l)}).length;return n?n<t.length?"mixed":"false":"true"}
function why(){var i=boxes(),n=i.filter(function(x){return !x.checked}).map(function(x){return x.closest("label").querySelector("span").firstChild.textContent});
return !n.length?"There is nothing to show.":n.length===i.length?"Every level is off, so there is nothing to show.":"Nothing is left with "+(n.length>1?n.slice(0,-1).join(", ")+" and ":"")+n[n.length-1]+" off."}
function pick(b,F,same){if(same&&!b.dataset.picked)return;var t=b.querySelector("template"),seen=[],key=[],rows=[];
Array.from(t.content.children).forEach(function(e,i){var g=e.dataset.of;if(!g||rows.length>=+b.dataset.pick||has(seen,g)||out(e.dataset.l,F))return;seen.push(g);key.push(i);rows.push(e)});
if(!rows.length)rows=all("[data-none]",t.content);key=key.join()||"none";
if(b.dataset.picked!==key){Array.from(b.children).forEach(function(c){if(c!==t)c.remove()});rows.forEach(function(e){b.append(document.importNode(e,true))});b.dataset.picked=key}
all("[data-why]",b).forEach(function(e){e.textContent=why()});b.dispatchEvent(new Event("${LEVELS_PICKED}",{bubbles:true}))}
function half(){if(pressed(full())==="mixed")all(".max-still .max-toggle").forEach(function(t){t.setAttribute("aria-pressed","mixed")})}
function draw(){var F=full(),same=F.join()===T.join(),p=pressed(F);
all("[data-max-toggle]").forEach(function(t){t.setAttribute("aria-pressed",p)});
half();
all("[data-levels]").forEach(function(e){var n=0,own=true;all("input",e).forEach(function(i){i.checked=!has(F,i.value);if(!i.checked)n++;if(i.checked===has(T,i.value))own=false});
e.querySelector("[data-levels-off]").textContent=own?"":n?", "+n+" off":", all on";e.querySelector("[data-levels-default]").setAttribute("aria-disabled",String(same))});
all("[data-pick]").forEach(function(b){pick(b,F,same)})}
function choose(F,both){var was=full();function moved(top){return both||L.some(function(l){return has(T,l)===top&&has(F,l)!==has(was,l)})}
var t=moved(true),r=moved(false);put(F);var m=d.dataset.max==="1",s=d.dataset.off||"";
try{var k=list(localStorage.getItem("${OFF_KEY}")),n=L.filter(function(l){return has(T,l)?t?m&&has(F,l):has(k,l):has(r?F:k,l)}).join(" ");
if(t)localStorage.setItem("${KEY}",m?"1":"0");if(n)localStorage.setItem("${OFF_KEY}",n);else localStorage.removeItem("${OFF_KEY}")}catch(e){}
try{var u=new URL(location.href);u.searchParams.set("${PARAM}",m?"1":"0");if(s)u.searchParams.set("${OFF_PARAM}",s);else u.searchParams.delete("${OFF_PARAM}");history.replaceState(history.state,"",u)}catch(e){}
tell()}
if(!linked())try{put(read(localStorage.getItem("${KEY}"),localStorage.getItem("${OFF_KEY}")))}catch(e){}
window.levelsOff=full;window.levelOut=out;
document.addEventListener("DOMContentLoaded",half);addEventListener("${CHANGED}",draw);addEventListener("${DRAWN}",draw);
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
document.addEventListener("keydown",function(e){if(e.key==="Escape")all("details.levels-menu[open]").forEach(function(m){m.open=false;m.querySelector("summary").focus()})})
})()`.replaceAll('\n', '');

const page = (): DOMStringMap => document.documentElement.dataset;
/** True when Max, Persistent or both are on. The charts show the two together. */
export const maxShown = (): boolean => page().max === '1';
/** True when only one of the two is on. */
export const maxMixed = (): boolean => maxShown() && (page().off ?? '').split(' ').some((row) => TOP_LEVELS.has(row));
export const levelsOff = (): LevelsOff => {
  const named = (page().off ?? '').split(' ');
  return new Set(LEVEL_ROWS.filter((row): row is LevelRow => named.includes(row) || (!maxShown() && TOP_LEVELS.has(row))));
};

/** Turns Max and Persistent on or off together. `newEntry`: the caller adds its own history entry, so the one behind it is marked with what it showed. */
export function setMaxShown(on: boolean, newEntry = false): void {
  const { dataset } = document.documentElement, mixed = maxMixed(), before = dataset.off ?? '';
  const others = before.split(' ').filter((row) => row && !TOP_LEVELS.has(row)).join(' ');
  try {
    localStorage.setItem(KEY, on ? '1' : '0');
    const saved = (localStorage.getItem(OFF_KEY) ?? '').split(' ').filter((row) => row && !TOP_LEVELS.has(row)).join(' ');
    if (saved) localStorage.setItem(OFF_KEY, saved); else localStorage.removeItem(OFF_KEY);
  } catch { /* storage blocked: the choice lasts as long as the page */ }
  const url = new URL(location.href), off = newEntry ? before : others;
  url.searchParams.set(PARAM, (newEntry ? mixed || !on : on) ? '1' : '0');
  if (off) url.searchParams.set(OFF_PARAM, off); else url.searchParams.delete(OFF_PARAM);
  try { history.replaceState(history.state, '', url); } catch { /* history unavailable */ }
  if (on === maxShown() && !mixed) return;
  if (on) dataset.max = '1'; else delete dataset.max;
  if (others) dataset.off = others; else delete dataset.off;
  window.dispatchEvent(new Event(CHANGED));
}
/** Any level turned on or off, here or by Back and Forward. */
export function onMaxChange(run: () => void, signal?: AbortSignal): () => void {
  window.addEventListener(CHANGED, run, { signal });
  return () => window.removeEventListener(CHANGED, run);
}
/** A link made on this page: it keeps the choice once a control has been used. */
export function keepMax(params: URLSearchParams, from: URLSearchParams = new URLSearchParams(location.search)): URLSearchParams {
  const value = from.get(PARAM), off = from.get(OFF_PARAM);
  if (value === '0' || value === '1') params.set(PARAM, value);
  if (off) params.set(OFF_PARAM, off);
  return params;
}
