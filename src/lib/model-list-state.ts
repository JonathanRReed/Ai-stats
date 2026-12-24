/** What a visitor has asked the Models list for, kept in the address so Back and a shared link bring it back. */
import { MODEL_COLUMNS, type Direction, type ModelColumn } from './model-columns';

export type ModelListState = {
  view: 'labs' | 'table';
  sort: ModelColumn;
  dir: Direction;
  /** Every level, the best one per model, or one recorded step ("0" for no reasoning to "6" for Max). */
  effort: '' | 'best' | '0' | '2' | '3' | '4' | '5' | '6';
  /** Released in the last so many days. */
  days: '' | '30' | '90' | '365';
};
export const DEFAULT_STATE: ModelListState = { view: 'labs', sort: 'index', dir: 'desc', effort: '', days: '' };
export const EFFORT_FILTERS: { value: ModelListState['effort']; label: string }[] = [
  { value: '', label: 'Every effort level' }, { value: 'best', label: 'Best level only' },
  { value: '6', label: 'Max' }, { value: '5', label: 'Extra high' }, { value: '4', label: 'High' },
  { value: '3', label: 'Medium' }, { value: '2', label: 'Low' }, { value: '0', label: 'Non-reasoning' },
];
export const DAYS_FILTERS: { value: ModelListState['days']; label: string }[] = [
  { value: '', label: 'Any release date' }, { value: '30', label: 'Last 30 days' },
  { value: '90', label: 'Last 90 days' }, { value: '365', label: 'Last 12 months' },
];

export const firstDirection = (sort: ModelColumn): Direction => MODEL_COLUMNS.find(({ key }) => key === sort)!.best;
/** A second press on the sorted column turns it round; a new column opens with its best value first. */
export const pressColumn = (state: ModelListState, sort: ModelColumn): ModelListState =>
  ({ ...state, sort, dir: state.sort === sort ? (state.dir === 'asc' ? 'desc' : 'asc') : firstDirection(sort) });

/** Anything the address gets wrong falls back to the default for that part. */
export function readState(search: URLSearchParams): ModelListState {
  const sort = MODEL_COLUMNS.find(({ key }) => key === search.get('sort'))?.key ?? DEFAULT_STATE.sort;
  const dir = search.get('dir');
  return {
    view: search.get('view') === 'table' ? 'table' : 'labs',
    sort,
    dir: dir === 'asc' || dir === 'desc' ? dir : firstDirection(sort),
    effort: EFFORT_FILTERS.find(({ value }) => value === search.get('effort'))?.value ?? '',
    days: DAYS_FILTERS.find(({ value }) => value === search.get('days'))?.value ?? '',
  };
}
/**
 * Inline snippet placed right after the status line. A link that filters gets that line's height before first paint,
 * so nothing moves when the count arrives. WebKit restores the scroll position in between, and Back landed too far down.
 */
export const HOLD_STATUS = `try{var s=new URLSearchParams(location.search);if((s.get("q")||"").trim()||${JSON.stringify(EFFORT_FILTERS.flatMap(({ value }) => value || []))}.includes(s.get("effort"))||${JSON.stringify(DAYS_FILTERS.flatMap(({ value }) => value || []))}.includes(s.get("days")))document.currentScript.previousElementSibling.innerHTML='<button type="button" class="text-button" style="visibility:hidden">Clear</button>'}catch{}`;
/** Where the list's height is kept when a visitor leaves, for each filter. */
const HEIGHT_KEY = 'aistats:models-height:';
/**
 * Inline snippet placed before the list. On the way Back the list is as tall as the visitor left it until the list
 * script has filtered it, so a browser that restores the scroll position early can reach a row far down.
 */
export const HOLD_HEIGHT = `try{var n=Number(sessionStorage.getItem("${HEIGHT_KEY}"+location.search));if(performance.getEntriesByType("navigation")[0].type==="back_forward"&&n>0&&n<200000)document.documentElement.style.setProperty("--ml-held",n+"px")}catch{}`;
/** Keeps the height for HOLD_HEIGHT, and lets go of the one held. */
export function keepHeight(list: HTMLElement): void {
  document.documentElement.style.removeProperty('--ml-held');
  addEventListener('pagehide', () => { try { sessionStorage.setItem(HEIGHT_KEY + location.search, String(list.offsetHeight)); } catch { /* storage blocked */ } });
}
/** The same address with this state in it. Defaults are left out, and other parameters and the hash stay. */
export function writeState(href: string, state: ModelListState): string {
  const url = new URL(href);
  const set = (key: string, value: string, fallback: string) => value === fallback ? url.searchParams.delete(key) : url.searchParams.set(key, value);
  set('view', state.view, DEFAULT_STATE.view);
  set('sort', state.sort, DEFAULT_STATE.sort);
  set('dir', state.dir, firstDirection(state.sort));
  set('effort', state.effort, '');
  set('days', state.days, '');
  return url.pathname + url.search + url.hash;
}

export type FilterableRow = { step: number | null; otherLevel: boolean; released: number | null };
/** YYYYMMDD, that many days before a YYYY-MM-DD day. */
export const cutoff = (today: string, days: number): number =>
  Number(new Date(Date.parse(`${today}T00:00:00Z`) - days * 864e5).toISOString().slice(0, 10).replaceAll('-', ''));
export function passes(row: FilterableRow, state: ModelListState, today: string): boolean {
  if (state.effort === 'best' ? row.otherLevel : state.effort !== '' && row.step !== Number(state.effort)) return false;
  return !state.days || (row.released !== null && row.released >= cutoff(today, Number(state.days)));
}
