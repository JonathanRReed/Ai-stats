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

/** The query to restore from a URL, or null. */
export function queryFromUrl(href: string): string | null {
  const value = new URL(href).searchParams.get(SEARCH_PARAM)?.trim();
  return value ? value : null;
}

/** The same URL with the query set, or removed when blank. The hash and other parameters stay. */
export function urlWithQuery(href: string, query: string): string {
  const url = new URL(href);
  const value = query.trim();
  if (value) url.searchParams.set(SEARCH_PARAM, value);
  else url.searchParams.delete(SEARCH_PARAM);
  return url.pathname + url.search + url.hash;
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
  let timer = 0;
  input.addEventListener('input', () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      try { window.history.replaceState(window.history.state, '', urlWithQuery(window.location.href, input.value)); } catch { /* history unavailable */ }
    }, 250);
  });
  input.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' || event.isComposing || !input.value.trim()) return;
    const first = Array.from(results.querySelectorAll<HTMLAnchorElement>(links)).find((link) => link.getClientRects().length > 0);
    if (!first) return;
    event.preventDefault();
    first.click();
  });
}
