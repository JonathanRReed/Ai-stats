/**
 * The visitor's "Max reasoning" choice, shared by Home, Explore and Benchmarks. It lives on <html data-max>, set
 * before the first paint, so a list that holds both versions shows the right one from the start. The address wins
 * over the saved choice, and says nothing until the button has been used.
 */
const KEY = 'ai-stats:max-reasoning';
const PARAM = 'max';
const CHANGED = 'ai-stats:max-reasoning';

/**
 * Runs inline in <head>. While `data-max-pending` is set, whatever the server drew without Max stays out of sight until
 * its script redraws it. After two seconds it shows as it is, and its button reads off until the redraw.
 */
export const MAX_BOOT = `(function(){var v=new URLSearchParams(location.search).get("${PARAM}"),d=document.documentElement;if(v!=="0"&&v!=="1")try{v=localStorage.getItem("${KEY}")}catch(e){}if(v==="1"){d.dataset.max=d.dataset.maxPending="1";setTimeout(function(){delete d.dataset.maxPending},2000)}})()`;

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
  delete document.documentElement.dataset.maxPending;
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
