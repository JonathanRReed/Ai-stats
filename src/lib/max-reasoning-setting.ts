/**
 * The visitor's reasoning levels, shared by Home, Explore and Benchmarks: "Max reasoning", and the Levels menu beside
 * it. They live on <html data-max data-off="low none">, set before the first paint.
 *
 * A link says `max=0` or `max=1`, and `off=low+none` when other levels are off. It names what is hidden, so a level a
 * lab invents later still shows in an old link, and a page that lacks a level can ignore it. A link that says either
 * one decides all levels, so an old `max=1` link opens as it always did, and it is never saved. The address says
 * nothing until a control has been used, and only a press is saved.
 */
import { OTHER_ROWS, type LevelChoice, type LevelRow } from './levels';

const KEY = 'ai-stats:max-reasoning', OFF_KEY = 'ai-stats:levels-off';
const PARAM = 'max', OFF_PARAM = 'off';
const CHANGED = 'ai-stats:max-reasoning';
/** Sent by a control in plain HTML right after it is parsed, so it is never seen in the wrong state. */
const DRAWN = 'ai-stats:levels-drawn';
export const LEVELS_DRAWN = `dispatchEvent(new Event("${DRAWN}"))`;

/**
 * Runs inline in <head>, before the first paint, and runs the controls that are plain HTML for good: [data-max-toggle],
 * [data-levels] menus and [data-levels-default]. It also answers a chart's Max button until its own script runs
 * ([data-live]), so a press works on a slow connection. A chart's two drawings each carry a button that already says
 * what that drawing shows, and React must find its own untouched, so those are never changed here. Focus follows from
 * one drawing's button to the other's.
 */
export const MAX_BOOT = `(function(){
var d=document.documentElement,L=${JSON.stringify(OTHER_ROWS)};
function all(s,r){return Array.from((r||document).querySelectorAll(s))}
function list(s){s=(s||"").split(" ");return L.filter(function(l){return s.indexOf(l)>=0})}
function max(){return d.dataset.max==="1"}
function put(m,o){if(m)d.dataset.max="1";else delete d.dataset.max;if(o.length)d.dataset.off=o.join(" ");else delete d.dataset.off}
function linked(){var p=new URLSearchParams(location.search),m=p.get("${PARAM}"),o=list(p.get("${OFF_PARAM}"));if(m!=="0"&&m!=="1"&&!o.length)return false;put(m==="1",o);return true}
function tell(){dispatchEvent(new Event("${CHANGED}"))}
function draw(){var m=max(),o=list(d.dataset.off);
all("[data-max-toggle]").forEach(function(t){t.setAttribute("aria-pressed",String(m))});
all("[data-levels]").forEach(function(e){var n=0;all("input",e).forEach(function(i){i.checked=i.value==="max"?m:o.indexOf(i.value)<0;if(!i.checked)n++});
e.querySelector("[data-levels-off]").textContent=n?", "+n+" off":"";e.querySelector("[data-levels-default]").setAttribute("aria-disabled",String(!m&&!o.length))})}
function choose(m,o,both){var s=o.join(" ");
try{if(both||m!==max())localStorage.setItem("${KEY}",m?"1":"0");if(both||s!==(d.dataset.off||"")){if(s)localStorage.setItem("${OFF_KEY}",s);else localStorage.removeItem("${OFF_KEY}")}}catch(e){}
try{var u=new URL(location.href);u.searchParams.set("${PARAM}",m?"1":"0");if(s)u.searchParams.set("${OFF_PARAM}",s);else u.searchParams.delete("${OFF_PARAM}");history.replaceState(history.state,"",u)}catch(e){}
put(m,o);tell()}
if(!linked())try{put(localStorage.getItem("${KEY}")==="1",list(localStorage.getItem("${OFF_KEY}")))}catch(e){}
addEventListener("${CHANGED}",draw);addEventListener("${DRAWN}",draw);
addEventListener("popstate",function(){if(linked())tell()});
document.addEventListener("click",function(e){var t=e.target;if(!t.closest)return;
if(t.closest("[data-levels-default]")){if(max()||d.dataset.off)choose(false,[],true);return}
var b=t.closest(".max-toggle:not([data-live])");if(!b||b.disabled)return;
choose(!max(),list(d.dataset.off));
if(!b.offsetParent)all(".max-pair .max-toggle").forEach(function(o){if(o.offsetParent)o.focus({preventScroll:true})})});
document.addEventListener("change",function(e){var i=e.target,b=i.closest&&i.closest("[data-levels]");if(!b)return;
var on=[],here=all("input",b).map(function(x){if(x.checked)on.push(x.value);return x.value}),o=list(d.dataset.off);
o=on.length?L.filter(function(l){return here.indexOf(l)<0?o.length<L.length&&o.indexOf(l)>=0:on.indexOf(l)<0}):L;
choose(here.indexOf("max")<0?max():on.indexOf("max")>=0,o)});
["pointerdown","focusin"].forEach(function(n){document.addEventListener(n,function(e){all("details.levels-menu[open]").forEach(function(m){if(!m.contains(e.target))m.open=false})})});
document.addEventListener("keydown",function(e){if(e.key==="Escape")all("details.levels-menu[open]").forEach(function(m){m.open=false;m.querySelector("summary").focus()})})
})()`.replaceAll('\n', '');

export const maxShown = (): boolean => document.documentElement.dataset.max === '1';
const offText = (): string => document.documentElement.dataset.off ?? '';
export const levelChoice = (): LevelChoice => ({ max: maxShown(), off: new Set(offText().split(' ').filter(Boolean) as LevelRow[]) });

/** `newEntry`: the caller adds its own history entry, so the one behind it is marked with what it showed. */
export function setMaxShown(on: boolean, newEntry = false): void {
  try { localStorage.setItem(KEY, on ? '1' : '0'); } catch { /* storage blocked: the choice lasts as long as the page */ }
  const url = new URL(location.href);
  url.searchParams.set(PARAM, on !== newEntry ? '1' : '0');
  if (offText()) url.searchParams.set(OFF_PARAM, offText());
  try { history.replaceState(history.state, '', url); } catch { /* history unavailable */ }
  if (on === maxShown()) return;
  if (on) document.documentElement.dataset.max = '1';
  else delete document.documentElement.dataset.max;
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
