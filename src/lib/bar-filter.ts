/** The filter over one benchmark's bars. It runs inline, right after them, so a filter from the address is on before the first paint. */

/** The page's first board filters by `q`, as the lists do, and a second score group's by `q2`. */
export const barFilterParam = (index: number): string => index ? `q${index + 1}` : 'q';

/** Runs in the page from its own source, so it uses only what it is given. */
function bindBarFilter(frame: HTMLElement, param: string): void {
  const input = frame.querySelector<HTMLInputElement>('.bench-filter input'), more = frame.querySelector<HTMLDetailsElement>('.bench-bars-more'), count = frame.querySelector('.bench-filter span');
  if (!input || !more || !count) return;
  const read = () => Array.from(frame.querySelectorAll<HTMLElement>('.bench-bar-row'), (row) => ({ row, name: row.querySelector('.bench-bar-name')!.textContent!.toLowerCase() }));
  let rows = read(), expanded = more.open;
  const apply = () => {
    const terms = input.value.toLowerCase().split(/\s+/).filter(Boolean);
    if (!frame.hasAttribute('data-filtered')) expanded = more.open;
    frame.toggleAttribute('data-filtered', terms.length > 0);
    more.open = terms.length > 0 || expanded;
    let shown = 0;
    for (const { row, name } of rows) {
      row.hidden = !terms.every((term) => name.includes(term));
      if (!row.hidden) shown += 1;
    }
    count.textContent = !terms.length ? '' : shown ? `${shown} of ${rows.length}` : 'No matches';
  };
  input.addEventListener('input', apply);
  // The Levels menu puts other runs in the list.
  frame.addEventListener('levels-drawn', () => { rows = read(); apply(); });
  const asked = new URLSearchParams(location.search).get(param);
  if (asked && asked.trim() && !input.value) input.value = asked.trim();
  if (input.value) apply();
}
export const barFilterScript = (index: number): string => `(${String(bindBarFilter)})(document.currentScript.previousElementSibling,${JSON.stringify(barFilterParam(index))})`;
