/**
 * Who leads a benchmark at a visitor's reasoning levels, worked out in the page from the few rows that any choice can
 * need (benchmark-level-leads.ts packs them). The scores come printed, so the page and the build show the same text.
 *
 * The head of a benchmark's page runs gapText, leadAt and leadMarkup from their own source, before the first paint.
 * So each of them uses only what it is given.
 */
type LeadModel = [name: string, qualifiers: string, lab: string, color: string, released: string, identity: number, path?: string];
type LeadLevel = [tag: string, effort: string, step: number | null];
export type LeadRow = [model: number, level: number, value: number, score: string];
export type LeadNames = { models: LeadModel[]; levels: LeadLevel[] };
/** One benchmark in the list's file: whether it is a percent, its rows, and the places of every model's score on a strip from `low` to `high`, by level tag. */
export type ListRow = [percent: 0 | 1, rows: LeadRow[], strip: [tag: string, places: number[]][], low: number, high: number];
export type ListLevels = { names: LeadNames; rows: Record<string, ListRow> };

/** "+1.2 points", "+36", "Tie", or "<0.1 points" when the two differ but print the same score. */
export function gapText(leader: number, second: number, percent: boolean, scores: [leader: string, second: string]): string {
  // Nine digits, as the page's own data has them, so a gap that ends in a half rounds the same in both places.
  leader = Number(leader.toPrecision(9)); second = Number(second.toPrecision(9));
  if (leader === second) return 'Tie';
  // The gap is printed no finer than the scores it comes from, and no coarser than it takes to show it.
  const places = Math.max(...scores.map((score) => score.replace(/%$/, '').split('.')[1]?.length ?? 0)), text = Math.abs(leader - second).toFixed(places);
  const shown = scores[0] === scores[1] || Number(text) === 0 ? `<${(10 ** -places).toFixed(places)}`
    : `+${new Intl.NumberFormat('en-US', { maximumFractionDigits: places }).format(Number(text))}`;
  return percent ? `${shown} point${shown === '+1' ? '' : 's'}` : shown;
}

/** The first row still on, and the first one of another model as second place. */
export function leadAt(rows: LeadRow[], names: LeadNames, percent: boolean, hidden: (tag: string) => boolean, gapOf: typeof gapText) {
  const left = rows.filter((row) => !hidden(names.levels[row[1]][0])), first = left[0];
  if (!first) return null;
  const [name, qualifiers, lab, color, released, identity, path] = names.models[first[0]], [, effort, step] = names.levels[first[1]];
  const second = left.find((row) => names.models[row[0]][5] !== identity), rival = second && names.models[second[0]];
  // The number stands apart, with its unit in the words after it: "+1.2", "points over GPT-6.3 Astra".
  const [gap, unit] = (second ? gapOf(first[2], second[2], percent, [first[3], second[3]]) : '').split(' ');
  return { name, qualifiers, lab, color, released, path, effort, step, value: first[2], score: first[3], gap,
    over: rival ? `${unit ? `${unit} ` : ''}${gap === 'Tie' ? 'with' : 'over'} ${rival[0]}${rival[1] ? ` ${rival[1]}` : ''}` : '' };
}
export type Lead = NonNullable<ReturnType<typeof leadAt>>;

/** What LabKey.astro and ModelLabel.astro print for the leader. */
export function leadMarkup(lead: Lead): { key: HTMLElement; label: HTMLElement } {
  const part = (tag: string, className: string, text: string) => { const element = document.createElement(tag); element.className = className; element.textContent = text; return element; };
  const key = part('span', 'lab-key', ''), label = document.createElement(lead.path ? 'a' : 'span');
  key.style.setProperty('--lab', lead.color);
  key.setAttribute('aria-hidden', 'true');
  if (lead.path) label.setAttribute('href', lead.path);
  label.append(lead.name);
  if (lead.qualifiers) label.append(part('span', 'fq', ` ${lead.qualifiers}`));
  if (lead.effort) label.append(' ', part('i', lead.step === null ? 'fx' : `fx f${lead.step}`, lead.effort));
  return { key, label };
}

/** The strip at these levels. Percents share a 0 to 100 scale; any other unit runs from the lowest score shown to the highest. */
export function stripAt([percent, , strip, low, high]: ListRow, value: number, hidden: (tag: string) => boolean): { ticks: string; leader: number } | null {
  const shown = strip.flatMap(([tag, places]) => hidden(tag) ? [] : places);
  const from = percent ? 0 : Math.min(...shown), to = percent ? 100 : Math.max(...shown);
  if (!shown.length || to <= from) return null;
  const at = (place: number) => Math.round(Math.min(100, Math.max(0, (place - from) / (to - from) * 100)));
  return { ticks: [...new Set(shown.map(at))].sort((a, b) => a - b).map((x) => `M${x} 0v8`).join(''), leader: at((value - low) / (high - low) * 100) };
}
