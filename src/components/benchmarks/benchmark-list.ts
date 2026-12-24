/** Search, filters and sorting for the Benchmarks list. Every row is in the page already, so it reads without this. */
import { onMaxChange } from '../../lib/max-reasoning-setting';
import { bindSearchField } from '../../lib/search-field';
import { sortByMeasure } from '../models/model-table-sort';
import { drawLevels, levelsReady, levelsWait, version } from './benchmark-levels';

type Key = 'name' | 'released' | 'runs';
type Direction = 'asc' | 'desc';
const FIRST: Record<Key, Direction> = { name: 'asc', released: 'desc', runs: 'desc' };
const isKey = (value: string | null): value is Key => value !== null && Object.hasOwn(FIRST, value);

const input = document.getElementById('bench-search') as HTMLInputElement | null;
const status = document.getElementById('bench-search-status');
if (input && status) {
  const select = (id: string) => document.getElementById(id) as HTMLSelectElement;
  const [subjectBox, labBox, sortBox] = ['bench-subject', 'bench-lab', 'bench-sort'].map(select);
  const groups = [...document.querySelectorAll<HTMLElement>('[data-group]')].map((box) => {
    const body = box.querySelector('tbody')!;
    const rows = [...body.rows].map((tr) => ({
      tr, name: tr.cells[0].querySelector('a')!.textContent!, ...version(tr),
      runs: tr.dataset.n ? Number(tr.dataset.n) : null,
    }));
    return { box, body, count: box.querySelector('[data-group-count]')!, rows, rest: box.querySelector<HTMLLabelElement>('.show-rest'), kept: rows.filter(({ tr }) => !tr.classList.contains('u')).length };
  });
  const total = groups.reduce((sum, group) => sum + group.rows.length, 0);
  let sort: Key = 'runs', dir: Direction = 'desc';
  /** The choices name each leading lab and how often it leads, which the levels can change. */
  const countLabs = () => {
    const counts = new Map<string, number>(), chosen = labBox.value;
    for (const { rows } of groups) for (const { lab } of rows) if (lab) counts.set(lab, (counts.get(lab) ?? 0) + 1);
    labBox.replaceChildren(labBox.options[0], ...[...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([lab, count]) => new Option(`Led by ${lab} (${count})`, lab)));
    labBox.value = chosen;
    if (labBox.selectedIndex < 0) labBox.value = '';
  };

  const read = () => {
    const search = new URLSearchParams(location.search);
    const key = search.get('sort'), way = search.get('dir');
    sort = isKey(key) ? key : 'runs';
    dir = way === 'asc' || way === 'desc' ? way : FIRST[sort];
    subjectBox.value = search.get('subject') ?? '';
    labBox.value = search.get('lab') ?? '';
    // A value the list does not have leaves the box blank, so it falls back to every benchmark.
    for (const box of [subjectBox, labBox]) if (box.selectedIndex < 0) box.value = '';
  };
  const save = () => {
    const url = new URL(location.href);
    for (const [key, value, fallback] of [['sort', sort, 'runs'], ['dir', dir, FIRST[sort]], ['subject', subjectBox.value, ''], ['lab', labBox.value, '']])
      if (value === fallback) url.searchParams.delete(key); else url.searchParams.set(key, value);
    try { history.replaceState(history.state, '', url.pathname + url.search + url.hash); } catch { /* history unavailable */ }
  };

  /** Set while the rows for the visitor's levels are on their way for long, and after they failed. */
  let note = '';
  const textButton = (text: string, press: () => void) => {
    const element = document.createElement('button');
    element.type = 'button';
    element.className = 'text-button';
    element.textContent = text;
    element.addEventListener('click', press);
    return element;
  };

  const show = () => {
    const terms = input.value.toLowerCase().split(/\s+/).filter(Boolean);
    const filtered = terms.length > 0 || subjectBox.value !== '' || labBox.value !== '';
    let found = 0;
    for (const { box, body, count, rows, rest, kept } of groups) {
      // The two studies have no runs to sort by, so they keep their place at the head of the group.
      const studies = rows.filter((row) => row.runs === null), scored = rows.filter((row) => row.runs !== null);
      const sorted = [...studies, ...(sort === 'name'
        ? [...scored].sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }) * (dir === 'asc' ? 1 : -1))
        : sortByMeasure(scored, (row) => row[sort as 'released' | 'runs'], dir))];
      const hits = sorted.filter(({ tr, text, lab }) => {
        const hit = terms.every((term) => text.includes(term)) && (!subjectBox.value || tr.dataset.c === subjectBox.value) && (!labBox.value || lab === labBox.value);
        tr.hidden = !hit;
        return hit;
      });
      body.append(...sorted.map(({ tr }) => tr));
      hits.forEach(({ tr }, index) => tr.classList.toggle('u', !filtered && rest !== null && index >= kept));
      if (rest) rest.hidden = filtered;
      box.hidden = !hits.length;
      count.textContent = filtered ? `${hits.length} of ${rows.length}` : String(rows.length);
      found += hits.length;
    }
    for (const box of [subjectBox, labBox]) box.toggleAttribute('data-on', box.value !== '');
    sortBox.value = sort;
    for (const header of document.querySelectorAll<HTMLElement>('.bl-table th[data-key]')) {
      const on = header.dataset.key === sort, button = header.querySelector('button')!;
      if (on) { header.setAttribute('aria-sort', dir === 'asc' ? 'ascending' : 'descending'); button.dataset.dir = dir; }
      else { header.removeAttribute('aria-sort'); delete button.dataset.dir; }
    }
    status.textContent = !filtered ? '' : found ? `${found} of ${total} benchmarks` : terms.length ? `No match for “${input.value.trim()}”` : 'No benchmark fits these filters';
    // While the rows are on their way the words stand in the first empty row, so nothing moves (levels.css).
    status.classList.toggle('sr-only', note === 'late');
    const first = groups.flatMap(({ rows }) => rows).find(({ tr }) => tr.dataset.n && !tr.hidden)?.tr;
    for (const { rows } of groups) for (const { tr } of rows) tr.toggleAttribute('data-late', note === 'late' && tr === first);
    if (note) {
      const back = textButton('Back to default', () => input.focus());
      back.dataset.levelsDefault = '';
      status.replaceChildren(note === 'late' ? 'Loading the rows for your levels' : 'The rows for your levels could not load.', ...(note === 'failed' ? [textButton('Try again', () => { input.focus(); void follow(); }), back] : []));
      return;
    }
    if (filtered) status.append(textButton('Clear', () => { subjectBox.value = labBox.value = input.value = ''; save(); input.dispatchEvent(new Event('input')); input.focus(); }));
  };

  for (const header of document.querySelectorAll<HTMLElement>('.bl-table th[data-key]')) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'dt-sort';
    button.textContent = header.textContent;
    button.addEventListener('click', () => {
      const key = header.dataset.key as Key;
      dir = key === sort ? (dir === 'asc' ? 'desc' : 'asc') : FIRST[key];
      sort = key;
      save(); show();
    });
    header.replaceChildren(button);
  }
  bindSearchField(input, document, '.bl-table tbody th a');
  let turn = 0;
  /** Reads every row at the visitor's levels. The cells are blank until the page has them (levels.css). */
  const follow = async () => {
    const mine = ++turn;
    note = '';
    if (levelsWait()) {
      const late = setTimeout(() => { if (mine === turn) { note = 'late'; show(); } }, 600);
      try { await levelsReady(); } catch { if (mine === turn) note = 'failed'; }
      clearTimeout(late);
      if (mine !== turn) return;
      if (note === 'late') note = '';
    }
    drawLevels(groups.flatMap(({ rows }) => rows.flatMap(({ tr }) => tr.dataset.n ? [tr] : [])));
    for (const { rows } of groups) for (const row of rows) Object.assign(row, version(row.tr));
    countLabs(); show();
  };
  countLabs();
  read();
  onMaxChange(() => { save(); void follow(); });
  input.addEventListener('input', show);
  for (const box of [subjectBox, labBox]) box.addEventListener('change', () => { save(); show(); });
  sortBox.addEventListener('change', () => { sort = sortBox.value as Key; dir = FIRST[sort]; save(); show(); });
  addEventListener('popstate', () => { read(); show(); });
  show();
  if (levelsWait()) void follow();
}
