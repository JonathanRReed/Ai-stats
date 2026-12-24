/**
 * Client behaviour shared by the list pages' search boxes (Models, Benchmarks, Matchups):
 * the query lives in the URL as ?q=, so Back and a shared link bring the filtered list back,
 * and Enter opens the first result still on screen.
 */
export const SEARCH_PARAM = 'q';

/** Pre-paint snippet for a list page's head: marks <html> while a ?q= filter is pending. */
export const FILTERING_FLAG = `try{if(new URLSearchParams(location.search).get("${SEARCH_PARAM}"))document.documentElement.dataset.filtering="1"}catch{}`;

/** Inline snippet placed right after a list page's search label: fills the box from ?q= before first paint. */
export const PREFILL_SEARCH = `try{var q=new URLSearchParams(location.search).get("${SEARCH_PARAM}"),box=document.currentScript.previousElementSibling.querySelector("input");if(q&&q.trim()&&!box.value)box.value=q.trim()}catch{}`;

/**
 * Inline snippet placed right after a list's status line. A link that filters gets that line's height before first paint,
 * so nothing moves when the count arrives. WebKit restores the scroll position in between, and Back landed too far down.
 * `menus` names the select each other filter in the address belongs to; a value it does not offer filters nothing.
 */
export const holdStatus = (menus: Record<string, string> = {}): string =>
  `try{var s=new URLSearchParams(location.search),m=${JSON.stringify(menus)};if((s.get("${SEARCH_PARAM}")||"").trim()||Object.keys(m).some(function(k){var v=s.get(k);return v&&Array.from(document.getElementById(m[k]).options).some(function(o){return o.value===v})}))document.currentScript.previousElementSibling.innerHTML='<button type="button" class="text-button" style="visibility:hidden">Clear</button>'}catch{}`;

/** The query to restore from a URL, or null. */
export function queryFromUrl(href: string): string | null {
  const value = new URL(href).searchParams.get(SEARCH_PARAM)?.trim();
  return value ? value : null;
}

/** The same URL with the query set, or removed when blank. The hash and other parameters stay. */
export function urlWithQuery(href: string, query: string, param = SEARCH_PARAM): string {
  const url = new URL(href);
  const value = query.trim();
  if (value) url.searchParams.set(param, value);
  else url.searchParams.delete(param);
  return url.pathname + url.search + url.hash;
}

/** Keeps the address in step with what is typed, without adding history entries. */
export function keepQuery(input: HTMLInputElement, param = SEARCH_PARAM): void {
  let timer = 0;
  input.addEventListener('input', () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      try { window.history.replaceState(window.history.state, '', urlWithQuery(window.location.href, input.value, param)); } catch { /* history unavailable */ }
    }, 250);
  });
}

/**
 * Fills the box from ?q= when the browser has not restored a value already, then keeps the URL
 * in step and makes Enter follow the first visible link under `results` that matches `links`.
 */
export function bindSearchField(input: HTMLInputElement, results: ParentNode, links: string): void {
  const restored = queryFromUrl(window.location.href);
  if (restored && !input.value) input.value = restored;
  // FILTERING_FLAG hid the results before first paint. The page filters synchronously right
  // after binding, so a microtask shows them already filtered.
  queueMicrotask(() => { delete document.documentElement.dataset.filtering; });
  keepQuery(input);
  input.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' || event.isComposing || !input.value.trim()) return;
    const first = Array.from(results.querySelectorAll<HTMLAnchorElement>(links)).find((link) => link.getClientRects().length > 0);
    if (!first) return;
    event.preventDefault();
    first.click();
  });
}
