/** What a visitor has asked Compare for, kept in the address so Back and a shared link bring it back. */
import { RIVAL_MEASURES, type Measure } from './compare-measures';

export type RivalState = {
  /** The chosen model's slug, or '' for the page's own first choice. */
  vs: string;
  sort: string;
  dir: 'asc' | 'desc';
  /** What the grid of every pair shows. */
  grid: string;
};
/** Compare's own parameters. None may be one the chart explorer reads, or the link is sent on to Explore. */
export const RIVAL_PARAMS = ['vs', 'sort', 'dir', 'grid', 'q'] as const;
/** Marks <html> before first paint when the address asks for another view, so the default one never flashes. */
export const RIVAL_FLAG = `try{if(/[?&](${RIVAL_PARAMS.join('|')})=/.test(location.search))document.documentElement.dataset.filtering="1"}catch{}`;

/** The words a search asks for. "vs" is how people write a pair, and no model's name. */
export const rivalTerms = (value: string): string[] => value.toLowerCase().split(/\s+/).filter((term) => term && term !== 'vs' && term !== 'versus');
/**
 * Inline, right after the rows and their "Show" label: a ?q= link opens on its own rows. The page's script does the same
 * later, but on a slow phone it arrives after the held list has had to show, so every row came and then most of them went.
 * Any other part of the address still waits for that script.
 */
export const FILTER_ROWS = `try{var L=document.currentScript.previousElementSibling,v=document.getElementById("rivals-search").value.trim(),w=v.toLowerCase().split(/\\s+/).filter(function(t){return t&&t!="vs"&&t!="versus"}),R=Array.from(L.previousElementSibling.querySelectorAll(".rv-rows tr")),n=0;if(w.length){R.forEach(function(r){r.classList.remove("u");if(!r.hidden&&w.every(function(t){return r.dataset.q.includes(t)}))n++;else r.hidden=true});L.hidden=true;document.getElementById("rivals-status").textContent=n?n+" of "+(R.length-1)+" rivals":"No rival matches \u201c"+v+"\u201d"}if(!/[?&](${RIVAL_PARAMS.filter((name) => name !== 'q').join('|')})=/.test(location.search))delete document.documentElement.dataset.filtering}catch(e){}`;

const measureOf = (key: string | null): Measure | undefined => RIVAL_MEASURES.find((measure) => measure.key === key);
export const bestFirst = (key: string): RivalState['dir'] => (measureOf(key)!.best === 'high' ? 'desc' : 'asc');
/** A second press on the sorted column turns it round; a new column opens with its best value first. */
export const pressSort = (state: RivalState, sort: string): RivalState =>
  ({ ...state, sort, dir: state.sort === sort ? (state.dir === 'asc' ? 'desc' : 'asc') : bestFirst(sort) });

/** Anything the address gets wrong falls back to the default for that part. */
export function readRivals(search: URLSearchParams, slugs: ReadonlySet<string>): RivalState {
  const vs = search.get('vs') ?? '', dir = search.get('dir');
  const sort = measureOf(search.get('sort'))?.key ?? 'index';
  return {
    vs: slugs.has(vs) ? vs : '', sort,
    dir: dir === 'asc' || dir === 'desc' ? dir : bestFirst(sort),
    grid: measureOf(search.get('grid'))?.key ?? 'index',
  };
}
/** The same address with this state in it. Defaults are left out, and other parameters and the hash stay. */
export function writeRivals(href: string, state: RivalState): string {
  const url = new URL(href);
  const set = (key: string, value: string, fallback: string) => value === fallback ? url.searchParams.delete(key) : url.searchParams.set(key, value);
  set('vs', state.vs, '');
  set('sort', state.sort, 'index');
  set('dir', state.dir, bestFirst(state.sort));
  set('grid', state.grid, 'index');
  return url.pathname + url.search + url.hash;
}
export const rivalsPath = (slug: string): string => `/compare?vs=${slug}`;
