/**
 * Sorting, filtering and the two layouts of the Models list. The server sends every row inside its lab, so the
 * page reads and opens without this; here the closed row of each lab follows the sort and the filters.
 */
import { bindSearchField } from '../../lib/search-field';
import { providerIdFromHash } from '../../lib/model-directory-search';
import { closestFamilies } from '../../lib/closest-families';
import { MODEL_COLUMNS, unpackValues, type ModelColumn } from '../../lib/model-columns';
import { DEFAULT_STATE, firstDirection, passes, pressColumn, readState, writeState, keepHeight, type ModelListState } from '../../lib/model-list-state';
import { sortByMeasure } from './model-table-sort';

type Row = { tr: HTMLTableRowElement; values: Record<ModelColumn, number | null>; step: number | null; otherLevel: boolean; text: string; lab: string; model: string };
type Lab = { box: HTMLDetailsElement; name: string; body: HTMLElement; rows: Row[]; rest: HTMLLabelElement; openedBySearch: boolean };

const root = document.getElementById('models-list');
const input = document.getElementById('models-search-input') as HTMLInputElement | null;
const status = document.getElementById('models-search-status');
if (root && input && status) {
  const today = root.dataset.today!;
  const select = (id: string) => document.getElementById(id) as HTMLSelectElement;
  const [sortBox, effortBox, daysBox] = ['models-sort', 'models-effort', 'models-days'].map(select);
  const toggle = document.getElementById('models-toggle') as HTMLButtonElement;
  const labsBox = root.querySelector<HTMLElement>('.ml-labs')!;
  const labsRest = labsBox.querySelector<HTMLLabelElement>(':scope > .show-rest')!;
  const flat = root.querySelector<HTMLElement>('.ml-flat')!;
  const flatBody = flat.querySelector('tbody')!;
  const flatRest = flat.querySelector<HTMLLabelElement>('.show-rest')!;
  const views = [...document.querySelectorAll<HTMLButtonElement>('.list-switch button')];

  const readRow = (tr: HTMLTableRowElement, lab: string): Row => {
    const link = tr.querySelector('a')!;
    const effort = link.querySelector('.fx')?.textContent ?? '';
    const full = link.textContent!.replace(/\s+/g, ' ').trim();
    return {
      tr, lab, values: unpackValues(tr.dataset.v!), step: tr.dataset.e ? Number(tr.dataset.e) : null, otherLevel: 'o' in tr.dataset,
      // The sources write "xhigh", so a search for that finds it too.
      text: `${lab} ${full}${tr.dataset.e === '5' ? ' xhigh' : ''}`.toLowerCase(), model: full.slice(0, full.length - effort.length).trim(),
    };
  };
  const labs: Lab[] = [...labsBox.querySelectorAll<HTMLDetailsElement>('.ml-lab')].map((box) => {
    const name = box.querySelector('[data-lab]')!.textContent!;
    const body = box.querySelector('tbody')!;
    return { box, name, body, rows: [...body.rows].map((tr) => readRow(tr, name)), rest: box.querySelector('.show-rest')!, openedBySearch: false };
  });
  // A row is a model at one effort level. The counts are of models, as on every other page.
  const modelsIn = (rows: Row[]) => new Set(rows.map((row) => `${row.lab}\n${row.model}`)).size;
  const total = modelsIn(labs.flatMap((lab) => lab.rows));
  let flatRows: Row[] = [];
  const buildFlat = () => {
    if (flatRows.length) return;
    flatRows = labs.flatMap((lab) => lab.rows.map((row) => {
      const tr = row.tr.cloneNode(true) as HTMLTableRowElement;
      tr.style.setProperty('--lab', lab.box.style.getPropertyValue('--lab'));
      const from = document.createElement('span');
      from.className = 'ml-from';
      const key = document.createElement('span');
      key.className = 'lab-key';
      from.append(key, lab.name);
      tr.cells[0].prepend(from);
      return { ...row, tr };
    }));
    flatRows = sortByMeasure(flatRows, (row) => row.values.index, 'desc');
  };

  let state: ModelListState = readState(new URLSearchParams(location.search));
  let terms: string[] = [];
  const columnOf = (key: ModelColumn) => MODEL_COLUMNS.find((column) => column.key === key)!;
  const matches = (row: Row) => terms.every((term) => row.text.includes(term)) && passes({ step: row.step, otherLevel: row.otherLevel, released: row.values.released }, state, today);
  const order = (rows: Row[]) => sortByMeasure(rows, (row) => row.values[state.sort], state.dir);

  const offer = (rest: HTMLLabelElement, count: number, what: string) => {
    rest.hidden = !count;
    rest.querySelector('[data-rest]')!.textContent = `${count}${what} with ${columnOf(state.sort).missing}`;
  };
  /** How many to hold back. None in a search, which asked for them, and none when nothing else would be left. */
  const held = (missing: boolean[]) => {
    const count = missing.filter(Boolean).length;
    return terms.length || count === missing.length ? 0 : count;
  };
  /** Rows with nothing in the sorted column wait behind "Show". */
  const hold = (rows: Row[], rest: HTMLLabelElement) => {
    const lacks = (row: Row) => row.values[state.sort] === null;
    const count = held(rows.map(lacks));
    for (const row of rows) row.tr.classList.toggle('u', count > 0 && lacks(row));
    offer(rest, count, '');
  };
  const lead = (lab: Lab, row: Row) => {
    const link = row.tr.querySelector('a')!;
    lab.box.querySelector('.ml-lead')!.replaceChildren(...[...link.childNodes].map((node) => node.cloneNode(true)));
    const cells = lab.box.querySelectorAll<HTMLElement>('summary .dt-n');
    [...row.tr.querySelectorAll('td')].forEach((cell, index) => { cells[index].querySelector('b')!.textContent = cell.textContent; });
    cells[0].style.cssText = row.tr.querySelector<HTMLElement>('td')!.style.cssText;
    if (!cells[0].style.cssText) cells[0].removeAttribute('style');
  };

  const showLabs = () => {
    const shown: { lab: Lab; first: Row }[] = [];
    for (const lab of labs) {
      // Always from the order the page opened in, so a tie never keeps the order of the last sort.
      const rows = order(lab.rows);
      lab.body.append(...rows.map((row) => row.tr));
      const found = rows.filter((row) => { const hit = matches(row); row.tr.hidden = !hit; return hit; });
      lab.box.hidden = !found.length;
      const own = modelsIn(lab.rows), hits = modelsIn(found);
      lab.box.querySelector('[data-count]')!.textContent = hits === own ? String(own) : `${hits} of ${own}`;
      if (!found.length) continue;
      hold(found, lab.rest);
      lead(lab, found[0]);
      shown.push({ lab, first: found[0] });
      if (terms.length && !lab.box.open) { lab.box.open = true; lab.openedBySearch = true; }
      else if (!terms.length && lab.openedBySearch) { lab.box.open = false; lab.openedBySearch = false; }
    }
    const sorted = sortByMeasure(shown, ({ first }) => first.values[state.sort], state.dir);
    const lacks = ({ first }: (typeof sorted)[number]) => first.values[state.sort] === null;
    const count = held(sorted.map(lacks));
    for (const item of sorted) item.lab.box.classList.toggle('u', count > 0 && lacks(item));
    labsBox.append(...sorted.map(({ lab }) => lab.box), labsRest);
    offer(labsRest, count, count === 1 ? ' lab' : ' labs');
    return modelsIn(shown.flatMap(({ lab }) => lab.rows.filter((row) => !row.tr.hidden)));
  };
  const showFlat = () => {
    buildFlat();
    const rows = order(flatRows);
    flatBody.replaceChildren(...rows.map((row) => row.tr));
    const found = rows.filter((row) => { const hit = matches(row); row.tr.hidden = !hit; return hit; });
    hold(found, flatRest);
    return modelsIn(found);
  };

  const suggest = (text: string, press: () => void) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'text-button';
    button.textContent = text;
    button.addEventListener('click', press);
    status.append(button);
  };
  const search = (value: string) => { input.value = value; input.dispatchEvent(new Event('input')); input.focus(); };
  const clearAll = () => { state = { ...state, effort: '', days: '' }; search(''); save(); show(); };
  const report = (found: number) => {
    const filtered = terms.length > 0 || state.effort !== '' || state.days !== '';
    status.textContent = '';
    if (!filtered) return;
    if (found) status.append(`${found} of ${total} models`);
    else if (terms.length) {
      status.append(`No match for “${input.value.trim()}”`);
      const families = labs.flatMap((lab) => lab.rows.map((row) => ({ family: row.model, lab: lab.name, best: row.values.index })));
      const best = new Map<string, (typeof families)[number]>();
      for (const item of families) if ((best.get(item.family)?.best ?? -2) < (item.best ?? -1)) best.set(item.family, item);
      for (const { family } of closestFamilies([...best.values()], input.value)) suggest(family, () => search(family));
    } else status.append('No model fits these filters');
    suggest('Clear', clearAll);
  };

  const show = () => {
    terms = input.value.toLowerCase().split(/\s+/).filter(Boolean);
    root.dataset.view = state.view;
    for (const button of views) button.setAttribute('aria-pressed', String(button.dataset.view === state.view));
    for (const [box, value] of [[sortBox, state.sort], [effortBox, state.effort], [daysBox, state.days]] as const) box.value = value;
    effortBox.toggleAttribute('data-on', state.effort !== '');
    daysBox.toggleAttribute('data-on', state.days !== '');
    root.querySelectorAll<HTMLButtonElement>('.dt-sort').forEach((button) => {
      const on = button.dataset.sort === state.sort;
      if (on) button.dataset.dir = state.dir; else delete button.dataset.dir;
      const header = button.closest('th');
      if (!header) button.setAttribute('aria-pressed', String(on));
      else if (on) header.setAttribute('aria-sort', state.dir === 'asc' ? 'ascending' : 'descending');
      else header.removeAttribute('aria-sort');
    });
    report(state.view === 'table' ? showFlat() : showLabs());
  };
  const save = () => { try { history.replaceState(history.state, '', writeState(location.href, state)); } catch { /* history unavailable */ } };
  const change = (next: Partial<ModelListState>) => { state = { ...state, ...next }; save(); show(); };

  bindSearchField(input, document, '#models-list a[href^="/models/"]');
  let frame = 0;
  input.addEventListener('input', () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(show); });
  root.querySelectorAll<HTMLButtonElement>('.dt-sort').forEach((button) =>
    button.addEventListener('click', () => change(pressColumn(state, button.dataset.sort as ModelColumn))));
  sortBox.addEventListener('change', () => change({ sort: sortBox.value as ModelColumn, dir: firstDirection(sortBox.value as ModelColumn) }));
  effortBox.addEventListener('change', () => change({ effort: effortBox.value as ModelListState['effort'] }));
  daysBox.addEventListener('change', () => change({ days: daysBox.value as ModelListState['days'] }));
  for (const button of views) button.addEventListener('click', () => change({ view: button.dataset.view === 'table' ? 'table' : 'labs' }));
  toggle.addEventListener('click', () => {
    const open = toggle.getAttribute('aria-expanded') !== 'true';
    for (const { box } of labs) box.open = open;
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', open ? 'Close every lab' : 'Open every lab');
  });
  addEventListener('popstate', () => { state = readState(new URLSearchParams(location.search)); show(); });

  /** A link to one lab opens it, even when it sits behind "Show". */
  const openFromHash = () => {
    const id = providerIdFromHash(location.hash);
    const lab = id && labs.find(({ box }) => box.id === id);
    if (!lab) return;
    if (state.view === 'table') change({ view: 'labs' });
    if (lab.box.classList.contains('u')) labsRest.querySelector('input')!.checked = true;
    lab.box.open = true;
    lab.box.scrollIntoView({ block: 'start' });
  };
  addEventListener('hashchange', openFromHash);
  if (input.value || writeState(location.href, state) !== writeState(location.href, DEFAULT_STATE)) show();
  keepHeight(root);
  openFromHash();
}
