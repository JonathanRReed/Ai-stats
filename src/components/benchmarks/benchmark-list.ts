/** Search, filters and sorting for the Benchmarks list. Every row is in the page already, so it reads without this. */
import { maxShown, onMaxChange } from '../../lib/max-reasoning-setting';
import { bindSearchField } from '../../lib/search-field';
import { sortByMeasure } from '../models/model-table-sort';

type Key = 'name' | 'released' | 'runs';
type Direction = 'asc' | 'desc';
const FIRST: Record<Key, Direction> = { name: 'asc', released: 'desc', runs: 'desc' };
const isKey = (value: string | null): value is Key => value !== null && Object.hasOwn(FIRST, value);

/** A row whose leader differs with Max on holds both versions. This reads one of them. */
const version = (tr: HTMLTableRowElement, withMax: boolean) => {
  const own = withMax && tr.dataset.lm !== undefined, lab = own ? tr.dataset.lm! : tr.dataset.l ?? '', day = own ? tr.dataset.dm : tr.dataset.d;
  const words = [...tr.cells].filter((cell) => !cell.classList.contains(withMax ? 'without-max' : 'with-max')).map((cell) => cell.textContent);
  return { lab, released: day ? Number(day) : null, text: `${words.join(' ')} ${tr.dataset.s}`.toLowerCase().replace(/\s+/g, ' ') };
};

const input = document.getElementById('bench-search') as HTMLInputElement | null;
const status = document.getElementById('bench-search-status');
if (input && status) {
  const select = (id: string) => document.getElementById(id) as HTMLSelectElement;
  const [subjectBox, labBox, sortBox] = ['bench-subject', 'bench-lab', 'bench-sort'].map(select);
  const groups = [...document.querySelectorAll<HTMLElement>('[data-group]')].map((box) => {
    const body = box.querySelector('tbody')!;
    const rows = [...body.rows].map((tr) => ({
      tr, name: tr.cells[0].querySelector('a')!.textContent!, ...version(tr, maxShown()),
      runs: tr.dataset.n ? Number(tr.dataset.n) : null,
    }));
    return { box, body, count: box.querySelector('[data-group-count]')!, rows, rest: box.querySelector<HTMLLabelElement>('.show-rest'), kept: rows.filter(({ tr }) => !tr.classList.contains('u')).length };
  });
  const total = groups.reduce((sum, group) => sum + group.rows.length, 0);
  let sort: Key = 'runs', dir: Direction = 'desc';
  /** The choices name each leading lab and how often it leads, which Max can change. */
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
    if (!filtered) return;
    const clear = document.createElement('button');
    clear.type = 'button';
    clear.className = 'text-button';
    clear.textContent = 'Clear';
    clear.addEventListener('click', () => { subjectBox.value = labBox.value = input.value = ''; save(); input.dispatchEvent(new Event('input')); input.focus(); });
    status.append(clear);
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
  if (maxShown()) countLabs();
  read();
  onMaxChange(() => {
    for (const { rows } of groups) for (const row of rows) Object.assign(row, version(row.tr, maxShown()));
    countLabs(); save(); show();
  });
  input.addEventListener('input', show);
  for (const box of [subjectBox, labBox]) box.addEventListener('change', () => { save(); show(); });
  sortBox.addEventListener('change', () => { sort = sortBox.value as Key; dir = FIRST[sort]; save(); show(); });
  addEventListener('popstate', () => { read(); show(); });
  show();
}
