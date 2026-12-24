/** Lets each side of a pair page be read at another effort level. The server draws both at their highest Index. */
import { benchmarkMeasure, DUEL_MEASURES, duelRow, leadOf, measureValues, ratioScale, tradeOff } from '../../lib/compare-measures';

export type DuelLevel = { key: string; id: string; values: (number | null)[]; catalog: string | null };
export type DuelData = { names: { a: string; b: string }; benchmarks: { key: string; label: string; scale: 'points' | 'percent' }[]; a: DuelLevel[]; b: DuelLevel[]; top: { a: string; b: string } };

const raw = document.getElementById('duel-data')?.textContent;
if (raw) {
  const data = JSON.parse(raw) as DuelData;
  const measures = [...DUEL_MEASURES, ...data.benchmarks.map(({ key, label, scale }) => benchmarkMeasure(key, label, scale))];
  const sides = ['a', 'b'] as const;
  const boxes = Object.fromEntries(sides.map((side) => [side, document.querySelector<HTMLSelectElement>(`select[data-level="${side}"]`)]));
  const trade = document.getElementById('trade')!;
  const levelOf = (side: 'a' | 'b') => data[side].find((level) => level.key === (boxes[side]?.value ?? data.top[side]))!;

  const draw = () => {
    const a = levelOf('a'), b = levelOf('b');
    const leads = measures.map((measure, index) => leadOf(measure, a.values[index], b.values[index]));
    const largest = ratioScale(leads.flatMap((lead, index) => (lead && measures[index].kind === 'ratio' ? [lead.amount] : [])));
    measures.forEach((measure, index) => {
      const tr = document.querySelector<HTMLTableRowElement>(`tr[data-row="${measure.key}"]`);
      if (!tr) return;
      const mixed = measure.key === 'context' && a.values[index] !== null && b.values[index] !== null && a.catalog !== b.catalog;
      const row = duelRow(measure, a.values[index], b.values[index], largest);
      const lead = tr.querySelector<HTMLElement>('.duel-lead')!, side = mixed ? null : row.side;
      tr.hidden = row.a === null && row.b === null;
      for (const which of sides) {
        const cell = tr.querySelector<HTMLElement>(`.duel-v[data-side="${which}"]`)!;
        cell.textContent = row[which];
        cell.toggleAttribute('data-behind', side !== null && side !== which);
      }
      if (side) lead.dataset.side = side; else delete lead.dataset.side;
      lead.querySelector('.duel-text')!.textContent = mixed ? 'different catalogs' : row.text;
      lead.querySelector('i')!.style.setProperty('--w', mixed ? '0' : row.share.toFixed(3));
    });
    const values = (level: DuelLevel) => measureValues({ intelligence: level.values[0], aaTaskCost: level.values[1], aaTaskSeconds: level.values[2] });
    trade.replaceChildren(...tradeOff(values(a), values(b)).flatMap((part) => {
      const text = document.createElement('span');
      if (part.side) {
        const name = document.createElement('b');
        name.dataset.side = part.side;
        name.textContent = data.names[part.side];
        text.append(name, ' ');
      }
      text.append(part.text);
      return [text, ' '];
    }));
    document.querySelectorAll<SVGElement>('.h2h-plot [data-id]').forEach((point) => point.toggleAttribute('data-on', point.dataset.id === a.id || point.dataset.id === b.id));
    document.querySelectorAll<HTMLElement>('.levels tr[data-id]').forEach((tr) => tr.toggleAttribute('data-on', tr.dataset.id === a.id || tr.dataset.id === b.id));
  };
  const read = () => {
    const search = new URLSearchParams(location.search);
    for (const side of sides) {
      const box = boxes[side], asked = search.get(side);
      if (box) box.value = data[side].some((level) => level.key === asked) ? asked! : data.top[side];
    }
  };
  for (const side of sides) boxes[side]?.addEventListener('change', () => {
    const url = new URL(location.href), value = boxes[side]!.value;
    if (value === data.top[side]) url.searchParams.delete(side); else url.searchParams.set(side, value);
    try { history.replaceState(history.state, '', url.pathname + url.search + url.hash); } catch { /* history unavailable */ }
    draw();
  });
  read();
  if (sides.some((side) => boxes[side] && boxes[side]!.value !== data.top[side])) draw();
}
