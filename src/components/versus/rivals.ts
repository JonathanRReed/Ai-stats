/**
 * Compare's table and pair grid. The server sends both for the page's first model, so they read without this.
 * Here a visitor picks another model, sorts, searches and changes what the grid shows.
 */
import { advantage, changeText, columnBar, columnScale, RIVAL_MEASURES, tint, type Measure } from '../../lib/compare-measures';
import { compareHrefForFamilies } from '../../lib/head-to-head-search';
import { pressSort, readRivals, writeRivals, type RivalState } from '../../lib/rival-list';
import { bindSearchField } from '../../lib/search-field';
import { matchupPath } from '../../lib/site-routes';
import { sortByMeasure } from '../models/model-table-sort';

type Row = { slug: string; name: string; tr: HTMLTableRowElement; link: HTMLAnchorElement; values: (number | null)[]; text: string };

const root = document.getElementById('rivals');
const raw = document.getElementById('rivals-data')?.textContent;
if (root && raw) {
  const data = JSON.parse(raw) as { base: string; shown: number; ids: Record<string, string[]> };
  const table = root.querySelector<HTMLTableElement>('.rv-table')!;
  const body = table.querySelector<HTMLElement>('.rv-rows')!;
  const baseRow = table.querySelector<HTMLTableRowElement>('.rv-base tr')!;
  const pick = document.getElementById('rivals-base') as HTMLSelectElement;
  const input = document.getElementById('rivals-search') as HTMLInputElement;
  const sortBox = document.getElementById('rivals-sort') as HTMLSelectElement;
  const status = document.getElementById('rivals-status')!;
  const rest = root.querySelector<HTMLLabelElement>('.show-rest')!;
  const grid = document.querySelector<HTMLTableElement>('.pg-table')!;
  const switches = [...document.querySelectorAll<HTMLButtonElement>('[data-grid]')];

  const names = new Map([...pick.options].map((option) => [option.value, option.text]));
  const rows: Row[] = [...body.querySelectorAll('tr')].map((tr) => ({
    slug: tr.dataset.s!, name: names.get(tr.dataset.s!)!, tr, link: tr.querySelector('a')!,
    values: tr.dataset.v!.split(',').map((value) => (value === '' ? null : Number(value))), text: tr.dataset.q!,
  }));
  const bySlug = new Map(rows.map((row) => [row.slug, row]));
  /** The pages that exist are the ones this page links to. */
  const pages = new Set([...document.querySelectorAll<HTMLAnchorElement>('#pairs a[href^="/compare/"]')].map((link) => link.getAttribute('href')!));
  const family = (slug: string) => ({ s: slug, n: '', p: '', r: null, ids: data.ids[slug] });

  let state: RivalState = readRivals(new URLSearchParams(location.search), new Set(bySlug.keys()));
  let drawnBase = data.base, drawnGrid = 'index';
  const setTone = (node: HTMLElement, ahead: number | null) => {
    if (ahead) node.dataset.tone = ahead > 0 ? 'better' : 'worse'; else delete node.dataset.tone;
  };

  /** Every difference is from the chosen model, so a new choice redraws all of them. */
  const drawBase = (slug: string) => {
    const base = bySlug.get(slug)!;
    drawnBase = slug;
    RIVAL_MEASURES.forEach((measure: Measure, column) => {
      const own = base.values[column];
      const ahead = rows.map((row) => advantage(measure, row.values[column], own));
      const scale = columnScale(ahead);
      table.style.setProperty(`--at-${measure.key}`, `${(scale.axis * 100).toFixed(1)}%`);
      baseRow.querySelectorAll('.rv-v')[column].textContent = base.tr.querySelectorAll('.rv-v')[column].textContent;
      rows.forEach((row, index) => {
        const cell = row.tr.cells[column + 1];
        const change = cell.querySelector<HTMLElement>('.rv-d')!, mark = cell.querySelector<HTMLElement>('i')!;
        change.textContent = changeText(measure, row.values[column], own);
        setTone(change, ahead[index]);
        setTone(mark, ahead[index]);
        const bar = columnBar(ahead[index], scale);
        mark.style.cssText = bar ? `left:${(bar.left * 100).toFixed(1)}%;width:${(bar.width * 100).toFixed(1)}%` : '';
      });
    });
    for (const row of rows) {
      const path = matchupPath(row.slug, slug), page = pages.has(path);
      row.link.href = page ? path : compareHrefForFamilies(family(slug), family(row.slug));
      row.link.toggleAttribute('rel', false);
      if (!page) row.link.rel = 'nofollow';
      row.tr.querySelector<HTMLElement>('.rv-x')!.hidden = page;
    }
  };
  const drawGrid = (key: string) => {
    drawnGrid = key;
    const column = RIVAL_MEASURES.findIndex((measure) => measure.key === key), measure = RIVAL_MEASURES[column];
    const models = [...grid.tBodies[0].rows].map((tr) => bySlug.get(tr.dataset.s!)!);
    models.forEach((row, r) => models.forEach((other, c) => {
      const link = grid.tBodies[0].rows[r].cells[c + 1].querySelector('a');
      if (!link) return;
      const ahead = advantage(measure, row.values[column], other.values[column]);
      link.textContent = ahead === null ? '–' : ahead === 0 ? '0' : changeText(measure, row.values[column], other.values[column]);
      setTone(link, ahead);
      link.style.cssText = ahead ? `--t:${tint(measure, ahead).toFixed(2)}` : '';
    }));
  };

  const show = () => {
    const slug = state.vs || data.base;
    pick.value = slug;
    sortBox.value = state.sort;
    if (slug !== drawnBase) drawBase(slug);
    if (state.grid !== drawnGrid) drawGrid(state.grid);
    for (const button of switches) button.setAttribute('aria-pressed', String(button.dataset.grid === state.grid));

    const terms = input.value.toLowerCase().split(/\s+/).filter((term) => term && term !== 'vs' && term !== 'versus');
    const column = RIVAL_MEASURES.findIndex((measure) => measure.key === state.sort);
    const sorted = sortByMeasure(rows, (row) => row.values[column], state.dir);
    body.append(...sorted.map((row) => row.tr));
    let found = 0;
    for (const row of sorted) {
      const hit = row.slug !== slug && terms.every((term) => row.text.includes(term));
      row.tr.hidden = !hit;
      row.tr.classList.toggle('u', hit && !terms.length && found >= data.shown);
      if (hit) found += 1;
    }
    const held = terms.length ? 0 : Math.max(0, found - data.shown);
    rest.hidden = !held;
    rest.querySelector('[data-rest]')!.textContent = `${held} more`;
    table.querySelectorAll<HTMLButtonElement>('.dt-sort').forEach((button) => {
      const on = button.dataset.sort === state.sort, header = button.closest('th')!;
      if (on) { button.dataset.dir = state.dir; header.setAttribute('aria-sort', state.dir === 'asc' ? 'ascending' : 'descending'); }
      else { delete button.dataset.dir; header.removeAttribute('aria-sort'); }
    });
    status.textContent = !terms.length ? '' : found ? `${found} of ${rows.length - 1} rivals` : `No rival matches “${input.value.trim()}”`;
    if (terms.length) {
      const clear = document.createElement('button');
      clear.type = 'button';
      clear.className = 'text-button';
      clear.textContent = 'Clear';
      clear.addEventListener('click', () => { input.value = ''; input.dispatchEvent(new Event('input')); input.focus(); });
      status.append(' ', clear);
    }
  };
  const change = (next: Partial<RivalState>) => {
    state = { ...state, ...next };
    if (state.vs === data.base) state.vs = '';
    try { history.replaceState(history.state, '', writeRivals(location.href, state)); } catch { /* history unavailable */ }
    show();
  };

  bindSearchField(input, body, 'tr:not([hidden]) a');
  let frame = 0;
  input.addEventListener('input', () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(show); });
  pick.addEventListener('change', () => change({ vs: pick.value }));
  sortBox.addEventListener('change', () => change({ ...pressSort({ ...state, sort: '' }, sortBox.value) }));
  table.querySelectorAll<HTMLButtonElement>('.dt-sort').forEach((button) => button.addEventListener('click', () => change(pressSort(state, button.dataset.sort!))));
  for (const button of switches) button.addEventListener('click', () => change({ grid: button.dataset.grid! }));
  // A name in the grid chooses that model above. A modified click still opens its address.
  grid.addEventListener('click', (event) => {
    const link = (event.target as Element).closest<HTMLAnchorElement>('[data-vs]');
    if (!link || event.metaKey || event.ctrlKey || event.shiftKey || event.button) return;
    event.preventDefault();
    change({ vs: link.dataset.vs! });
    root.scrollIntoView({ block: 'start' });
    pick.focus({ preventScroll: true });
  });
  // The column under the pointer or the focus names itself, as the row already does.
  const headers = [...grid.tHead!.rows[0].cells];
  const mark = (event: Event) => {
    const cell = (event.target as Element).closest('td');
    headers.forEach((header, index) => header.toggleAttribute('data-on', !!cell && event.type !== 'pointerleave' && index === cell.cellIndex && index > 0));
  };
  for (const type of ['pointerover', 'pointerleave', 'focusin']) grid.addEventListener(type, mark);
  addEventListener('popstate', () => { state = readRivals(new URLSearchParams(location.search), new Set(bySlug.keys())); show(); });
  show();
}
