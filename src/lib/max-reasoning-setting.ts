/**
 * The visitor's "Max reasoning" choice, shared by Home, Explore and Benchmarks. It lives on <html data-max>, set
 * before the first paint, so a list that holds both versions shows the right one from the start. The address wins
 * over the saved choice, and says nothing until the button has been used.
 */
const KEY = 'ai-stats:max-reasoning';
const PARAM = 'max';
const CHANGED = 'ai-stats:max-reasoning';

/**
 * Runs inline in <head>, before the first paint. It also answers the buttons until their own scripts run ([data-live]),
 * so a press works on a slow connection, or with no other script at all. A chart's two drawings each carry a button
 * that already says what that drawing shows, and React must find its own untouched, so only a list's button is
 * changed. Focus follows from one drawing's button to the other's.
 */
export const MAX_BOOT = `(function(){var d=document.documentElement,v=new URLSearchParams(location.search).get("${PARAM}");if(v!=="0"&&v!=="1")try{v=localStorage.getItem("${KEY}")}catch(e){}if(v==="1")d.dataset.max="1";document.addEventListener("click",function(e){var b=e.target.closest&&e.target.closest(".max-toggle:not([data-live])");if(!b||b.disabled)return;var n=d.dataset.max==="1"?"0":"1";try{localStorage.setItem("${KEY}",n)}catch(e){}try{var u=new URL(location.href);u.searchParams.set("${PARAM}",n);history.replaceState(history.state,"",u)}catch(e){}if(n==="1")d.dataset.max="1";else delete d.dataset.max;document.querySelectorAll("[data-max-toggle]").forEach(function(t){t.setAttribute("aria-pressed",String(n==="1"))});if(!b.offsetParent)document.querySelectorAll(".max-pair .max-toggle").forEach(function(o){if(o.offsetParent)o.focus({preventScroll:true})});dispatchEvent(new Event("${CHANGED}"))})})()`;

export const maxShown = (): boolean => document.documentElement.dataset.max === '1';

const apply = (on: boolean) => {
  if (on === maxShown()) return;
  if (on) document.documentElement.dataset.max = '1';
  else delete document.documentElement.dataset.max;
  window.dispatchEvent(new Event(CHANGED));
};
/** `newEntry`: the caller adds its own history entry, so the one behind it is marked with what it showed. */
export function setMaxShown(on: boolean, newEntry = false): void {
  try { localStorage.setItem(KEY, on ? '1' : '0'); } catch { /* storage blocked: the choice lasts as long as the page */ }
  const url = new URL(location.href);
  url.searchParams.set(PARAM, on !== newEntry ? '1' : '0');
  try { history.replaceState(history.state, '', url); } catch { /* history unavailable */ }
  apply(on);
}
/** Back and Forward can land on an address that names the other choice. */
const followAddress = () => {
  const value = new URLSearchParams(location.search).get(PARAM);
  if (value === '0' || value === '1') apply(value === '1');
};
export function onMaxChange(run: () => void, signal?: AbortSignal): () => void {
  window.addEventListener(CHANGED, run, { signal });
  window.addEventListener('popstate', followAddress, { signal });
  return () => { window.removeEventListener(CHANGED, run); if (!signal) window.removeEventListener('popstate', followAddress); };
}
/** A link made on this page: it keeps the choice once the button has been used. */
export function keepMax(params: URLSearchParams, from: URLSearchParams = new URLSearchParams(location.search)): URLSearchParams {
  const value = from.get(PARAM);
  if (value === '0' || value === '1') params.set(PARAM, value);
  return params;
}
