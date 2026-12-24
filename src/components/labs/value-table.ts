/**
 * Sorting and filtering for a table whose rows carry their values in one attribute (data-v, in column order).
 * The address holds the sort. Rows with nothing in the sorted column wait behind "Show".
 */
import { sortByMeasure } from '../models/model-table-sort';

export type ValueColumn = { key: string; missing: string; best: 'asc' | 'desc' };
type Options = { table: HTMLTableElement; columns: readonly ValueColumn[]; rest: HTMLLabelElement | null; noun?: string; sortBox?: HTMLSelectElement | null;
  /** Each tbody is one entry that sorts and hides as a whole, with its values on the tbody. */ grouped?: boolean };

export function bindValueTable({ table, columns, rest, noun = '', sortBox, grouped = false }: Options) {
  const body = grouped ? table : table.tBodies[0], first = columns[0];
  const rows = [...(grouped ? table.tBodies : table.tBodies[0].rows)].map((tr) => ({ tr, values: tr.dataset.v!.split(',').map((text) => text ? Number(text) : null) }));
  const search = new URLSearchParams(location.search), way = search.get('dir');
  let column = columns.find(({ key }) => key === search.get('sort')) ?? first;
  let dir = way === 'asc' || way === 'desc' ? way : column.best;
  let keep: ((tr: HTMLElement) => boolean) | null = null;

  const show = (): number => {
    const at = columns.indexOf(column);
    const sorted = sortByMeasure(rows, (row) => row.values[at], dir);
    body.append(...sorted.map(({ tr }) => tr));
    const found = sorted.filter(({ tr }) => { const hit = !keep || keep(tr); tr.hidden = !hit; return hit; });
    const lacking = found.filter((row) => row.values[at] === null).length;
    // A search asked for its rows, and a list with nothing else left has nothing to put in front.
    const held = keep || lacking === found.length ? 0 : lacking;
    for (const row of found) row.tr.classList.toggle('u', held > 0 && row.values[at] === null);
    if (rest) { rest.hidden = !held; rest.querySelector('[data-rest]')!.textContent = `${held}${noun} with ${column.missing}`; }
    for (const header of table.querySelectorAll<HTMLElement>('th[data-sort]')) {
      const on = header.dataset.sort === column.key, button = header.querySelector('button')!;
      if (on) { header.setAttribute('aria-sort', dir === 'asc' ? 'ascending' : 'descending'); button.dataset.dir = dir; }
      else { header.removeAttribute('aria-sort'); delete button.dataset.dir; }
    }
    if (sortBox) sortBox.value = column.key;
    return found.length;
  };
  const press = (key: string, turn: boolean) => {
    const next = columns.find((item) => item.key === key)!;
    dir = turn && next === column ? (dir === 'asc' ? 'desc' : 'asc') : next.best;
    column = next;
    const url = new URL(location.href);
    for (const [name, value, fallback] of [['sort', column.key, first.key], ['dir', dir, column.best]])
      if (value === fallback) url.searchParams.delete(name); else url.searchParams.set(name, value);
    try { history.replaceState(history.state, '', url.pathname + url.search + url.hash); } catch { /* history unavailable */ }
    show();
  };
  for (const header of table.querySelectorAll<HTMLElement>('th[data-sort]')) {
    const words = header.querySelector<HTMLElement>('[data-label]') ?? header;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'dt-sort';
    button.append(...words.childNodes);
    words.append(button);
    button.addEventListener('click', () => press(header.dataset.sort!, true));
  }
  sortBox?.addEventListener('change', () => press(sortBox.value, false));
  show();
  return { total: rows.length, filter(next: typeof keep) { keep = next; return show(); } };
}
