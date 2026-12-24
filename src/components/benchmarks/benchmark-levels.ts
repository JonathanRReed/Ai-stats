/**
 * The Benchmarks list at any choice of reasoning levels. The page holds the default and "Max reasoning", and CSS picks
 * one. For any other choice, which <html data-off> marks, this writes a third set of cells from the page's file.
 */
import { gapText, leadAt, leadMarkup, stripAt, type ListLevels } from '../../lib/level-lead';
import { levelOut } from '../../lib/levels';
import { levelsOff, maxShown } from '../../lib/max-reasoning-setting';

/** Null until a choice has needed it. */
let file: ListLevels | null = null;
const own = () => document.documentElement.dataset.off === undefined;

/** Resolves when the list can be read at the visitor's levels: at once, unless the file is still to come. */
export async function levelsReady(): Promise<void> {
  if (!own()) file ??= JSON.parse(await (window as unknown as { levelFile: () => Promise<string> }).levelFile()) as ListLevels;
}
export const levelsWait = (): boolean => !own() && !file;

/** As `formatIsoDay` prints it. That one lives with the server's code. */
const printDay = (day: string) => new Intl.DateTimeFormat('en-US', { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' }).format(new Date(day));
const CELLS = ['bl-who', 'n bl-score', 'bl-field', 'bl-gap', 'n bl-day'];
export function drawLevels(rows: Iterable<HTMLTableRowElement>): void {
  if (own() || !file) return;
  const off = [...levelsOff()], hidden = (tag: string) => levelOut(tag, off);
  for (const tr of rows) {
    const row = file.rows[tr.cells[0].querySelector('a')!.getAttribute('href')!];
    let cells = [...tr.querySelectorAll<HTMLElement>('.at-levels')];
    if (!cells.length) {
      cells = CELLS.map((name) => { const cell = document.createElement('td'); cell.className = `${name} at-levels`; return cell; });
      tr.querySelector('.bl-runs')!.before(...cells);
    }
    const [who, score, field, gap, day] = cells, lead = row && leadAt(row[1], file.names, row[0] === 1, hidden, gapText), strip = lead && stripAt(row, lead.value, hidden);
    tr.dataset.drawn = '';
    tr.dataset.lo = lead?.lab ?? '';
    tr.dataset.do = lead?.released.replaceAll('-', '') ?? '';
    if (lead) { const { key, label } = leadMarkup(lead); who.replaceChildren(key, label); } else who.textContent = row ? 'No result at these levels' : '';
    score.textContent = lead?.score ?? '';
    day.textContent = lead?.released ? printDay(lead.released) : '';
    gap.replaceChildren();
    if (lead?.gap) {
      const by = document.createElement('b'), over = document.createElement('span');
      by.textContent = lead.gap;
      over.textContent = lead.over;
      gap.append(by, ' ', over);
    }
    field.innerHTML = strip ? `<span><svg viewBox="0 0 100 8" preserveAspectRatio="none" aria-hidden="true"><path d="${strip.ticks}" /></svg></span>` : '';
    if (strip) { field.style.setProperty('--x', String(strip.leader)); field.style.setProperty('--lab', lead!.color); }
  }
}

/** What a row says at the visitor's levels. */
export function version(tr: HTMLTableRowElement): { lab: string; released: number | null; text: string } {
  const { l, d, lm, dm, lo, do: drawnDay } = tr.dataset, max = maxShown();
  const [lab, day] = !own() ? [lo, drawnDay] : max && lm !== undefined ? [lm, dm] : [l, d];
  const other = !own() && tr.dataset.drawn !== undefined ? 'td:not(.bl-runs,.at-levels)' : max ? '.without-max,.at-levels' : '.with-max,.at-levels';
  const words = [...tr.cells].filter((cell) => !cell.matches(other)).map((cell) => cell.textContent);
  return { lab: lab ?? '', released: day ? Number(day) : null, text: `${words.join(' ')} ${tr.dataset.s}`.toLowerCase().replace(/\s+/g, ' ') };
}
