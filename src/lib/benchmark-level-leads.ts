/**
 * Packs who leads a benchmark at any choice of reasoning levels: the few runs that can lead or come second
 * (levelPicks), which level-lead.ts reads in the page. A benchmark's own page carries them, with the scripts below, so
 * a visitor's choice is right from the first paint. The Benchmarks list has a file for them.
 *
 * drawHead and drawBoards run in the page from their own source. Each one uses only what it is given.
 */
import type { BenchmarkCohort, BenchmarkPage, LeaderRow, StepPoint } from './benchmark-pages';
import { formatResult, leadingLab, modelIdentity } from './benchmark-leaders';
import { labFamilyColor } from './family-color';
import { gapText, leadAt, leadMarkup, type LeadNames, type LeadRow, type ListLevels } from './level-lead';
import { DEFAULT_OFF, levelCounts, levelOut, levelPicks, type LevelCount, type LevelsOff } from './levels';
import { levelTags, runResult, withLevels } from './max-reasoning';
import { runNameParts } from './model-name-parts';

/** The levels each entry of a leaderboard shows, as tags for `levelOut`. */
export const boardTags = <T extends Pick<LeaderRow, 'modelName' | 'conditions'>>(rows: readonly T[]): Map<T, string> => levelTags(rows, runResult);
/** The leaderboard with a visitor's levels. */
export const boardAtLevels = <T extends Pick<BenchmarkCohort, 'leaderboard'>>(cohort: T, off: LevelsOff = DEFAULT_OFF): T =>
  ({ ...cohort, leaderboard: withLevels(cohort.leaderboard, runResult, off) });
export const boardLevelCounts = (rows: readonly Pick<LeaderRow, 'modelName' | 'conditions'>[]): LevelCount[] => levelCounts(rows.map((row) => runResult(row).level));

/** Collects the names once for a page and gives each benchmark its short rows. */
export function leadPacker(withPaths = false) {
  const names: LeadNames = { models: [], levels: [] }, at = new Map<string, number>(), identities = new Map<string, number>();
  const place = <T>(list: T[], value: T) => {
    const key = `${list === (names.levels as unknown) ? 'level' : 'model'}${JSON.stringify(value)}`;
    if (!at.has(key)) at.set(key, list.push(value) - 1);
    return at.get(key)!;
  };
  const rows = (cohort: Pick<BenchmarkCohort, 'leaderboard'> | undefined): LeadRow[] => {
    if (!cohort) return [];
    const tags = boardTags(cohort.leaderboard);
    return levelPicks(cohort.leaderboard, (row) => tags.get(row)!, (row) => modelIdentity(row.modelName), 2).map((row) => {
      const parts = runNameParts(row), lab = leadingLab(row.lab, row.modelName), who = modelIdentity(row.modelName);
      if (!identities.has(who)) identities.set(who, identities.size);
      const released = row.releaseDate && Number.isFinite(Date.parse(row.releaseDate)) ? row.releaseDate.slice(0, 10) : '';
      const model: LeadNames['models'][number] = [parts.model, parts.qualifiers.join(' '), lab ?? '', labFamilyColor(parts.model, lab ?? row.lab), released, identities.get(who)!];
      if (withPaths && row.modelPath) model.push(row.modelPath);
      return [place(names.models, model), place(names.levels, [tags.get(row)!, parts.effort ?? '', parts.effortStep]), Number(row.value.toPrecision(9)), formatResult(row.value, row.unit)];
    });
  };
  return { names, rows };
}

/** What the Benchmarks list needs for any other choice than its two own. It goes in a file of its own (benchmark-level-rows.json.ts). */
export function listLevels(pages: readonly Pick<BenchmarkPage, 'path' | 'cohorts'>[]): ListLevels {
  const packer = leadPacker(), rows: ListLevels['rows'] = {};
  for (const { path, cohorts: [cohort] } of pages) if (cohort?.leaderboard.length) {
    const percent = cohort.unit === 'percent', values = cohort.leaderboard.map((row) => row.value);
    const low = percent ? 0 : Math.min(...values), high = percent ? 100 : Math.max(...values), tags = boardTags(cohort.leaderboard), strip = new Map<string, Set<number>>();
    if (high > low) for (const row of cohort.leaderboard) {
      const places = strip.get(tags.get(row)!) ?? new Set();
      strip.set(tags.get(row)!, places.add(Number(((row.value - low) / (high - low) * 100).toFixed(percent ? 0 : 2))));
    }
    rows[path] = [percent ? 1 : 0, packer.rows(cohort), [...strip].map(([tag, places]) => [tag, [...places]]), low, high];
  }
  return { names: packer.names, rows };
}

/** The record-setting runs at some levels, and every run that is a record at any choice of them: one that beats all earlier runs with its own tag. */
export function recordSets(dated: readonly StepPoint[], tags: ReadonlyMap<string, string>, higherIsBetter: boolean, off: LevelsOff = DEFAULT_OFF): { records: StepPoint[]; any: StepPoint[] } {
  const best = new Map<string, number>(), beats = (key: string, value: number) => {
    const current = best.get(key);
    if (current !== undefined && (higherIsBetter ? value <= current : value >= current)) return false;
    best.set(key, value);
    return true;
  };
  const tag = (point: StepPoint) => tags.get(point.runId) ?? '';
  return {
    any: dated.filter((point) => beats(`tag ${tag(point)}`, point.value)),
    records: dated.filter((point) => !levelOut(tag(point), [...off]) && beats('shown', point.value)),
  };
}

/** The line through the records and where it ends. No record is left when every dated run is at a level that is off. */
export function stepLine(records: readonly StepPoint[], x: (point: StepPoint) => number, y: (point: StepPoint) => number, right: number): { path: string; end: { point: StepPoint; x: number; y: number } | null } {
  const marks = records.map((point) => ({ point, x: x(point), y: y(point) }));
  const path = marks.map((mark, index) => index === 0 ? `M${mark.x.toFixed(1)},${mark.y.toFixed(1)}` : `H${mark.x.toFixed(1)}V${mark.y.toFixed(1)}`).join('');
  return { path: path && `${path}H${right.toFixed(1)}`, end: marks.at(-1) ?? null };
}

/** The readouts at the head of one benchmark's page. */
function drawHead(names: LeadNames, tools: { leadAt: typeof leadAt; gapText: typeof gapText; leadMarkup: typeof leadMarkup }): void {
  const levels = window as unknown as { levelsOff: () => string[]; levelOut: (tag: string, off: string[]) => boolean };
  const head = document.querySelector<HTMLElement>('.bench-lead[data-k]'), off = levels.levelsOff(), choice = off.join(' ');
  if (!head || (head.dataset.drawn ?? 'max persistent') === choice) return;
  head.dataset.drawn = choice;
  const lead = tools.leadAt(JSON.parse(head.dataset.k!), names, head.dataset.u === 'percent', (tag) => levels.levelOut(tag, off), tools.gapText);
  const cell = (name: string) => head.querySelector<HTMLElement>(`[data-${name}] dd`)!, print = lead && tools.leadMarkup(lead);
  // Without a page to link to, the name stands in the cell itself, as the build prints it.
  if (lead && print) cell('leader').replaceChildren(print.key, ...(lead.path ? [print.label] : Array.from(print.label.childNodes)));
  else cell('leader').textContent = 'None at these levels';
  cell('score').textContent = lead?.score ?? '';
  const over = document.createElement('span');
  over.textContent = lead?.over ?? '';
  cell('gap').replaceChildren(lead?.gap ?? '', ' ', over);
  cell('score').parentElement!.hidden = !lead;
  cell('gap').parentElement!.hidden = !lead?.gap;
}
const short = (source: string) => source.replace(/\s*\n\s*/g, '\n');
export const headScript = (names: LeadNames, events: readonly string[]): string =>
  short(`(function(){var names=${JSON.stringify(names).replace(/</g, '\\u003c')},tools={leadAt:${String(leadAt)},gapText:${String(gapText)},leadMarkup:${String(leadMarkup)}},draw=${String(drawHead)};
${JSON.stringify(events)}.forEach(function(name){addEventListener(name,function(){draw(names,tools)})})})()`);

/** "Best runs" and "Best score over time" on one benchmark's page: every run is in the page, and this picks. */
function drawBoards(): void {
  const levels = window as unknown as { levelsOff: () => string[]; levelOut: (tag: string, off: string[]) => boolean };
  const off = levels.levelsOff(), choice = off.join(' '), hidden = (tag: string) => levels.levelOut(tag, off);
  document.querySelectorAll<HTMLElement>('.bench-bars-frame[data-visible]').forEach((frame) => {
    if ((frame.dataset.drawn ?? 'max persistent') === choice) return;
    const template = frame.querySelector('template')!, [head, rest] = Array.from(frame.querySelectorAll<HTMLElement>('ol')), size = Number(frame.dataset.visible);
    const place = (row: HTMLElement) => Number(row.dataset.i);
    const rows = [...frame.querySelectorAll<HTMLElement>('.bench-bar-row'), ...Array.from(template.content.querySelectorAll<HTMLElement>('.bench-bar-row'))].sort((a, b) => place(a) - place(b));
    const left = rows.filter((row) => !hidden(row.dataset.l!));
    left.forEach((row, index) => { row.querySelector('.bench-bar-rank')!.textContent = String(index + 1); });
    template.content.replaceChildren(...rows.filter((row) => hidden(row.dataset.l!)));
    head.replaceChildren(...left.slice(0, size));
    rest.replaceChildren(...left.slice(size));
    const more = rest.closest('details')!, none = frame.querySelector<HTMLElement>('.levels-empty')!;
    more.hidden = left.length <= size;
    more.querySelector('summary')!.textContent = `Show the other ${Math.max(0, left.length - size)}`;
    none.hidden = left.length > 0;
    frame.dataset.drawn = choice;
    frame.dispatchEvent(new Event('levels-drawn'));
  });
  document.querySelectorAll<HTMLElement>('.bench-figure[data-higher]').forEach((figure) => {
    if ((figure.dataset.drawn ?? 'max persistent') === choice) return;
    figure.dataset.drawn = choice;
    const higher = figure.dataset.higher === '1';
    const records = new Set<string>();
    figure.querySelectorAll('svg').forEach((svg) => {
      const at = (mark: Element, name: string) => Number(mark.getAttribute(name)), marks: Element[] = [];
      svg.querySelectorAll('.bench-step-record').forEach((ring) => ring.remove());
      const line = svg.querySelector('.bench-step-line')!, label = svg.querySelector('.bench-step-callout')!, right = Number(svg.dataset.right);
      let path = '', best: Element | null = null;
      svg.querySelectorAll('.bench-step-run').forEach((mark) => {
        const out = hidden((mark as SVGElement).dataset.l!);
        mark.classList.toggle('out', out);
        if (out) return;
        const record = !best || (higher ? at(mark, 'cy') < at(best, 'cy') : at(mark, 'cy') > at(best, 'cy')), reading = (mark as SVGElement).dataset;
        reading.reading = reading.reading!.replace(/ · Record$/, '') + (record ? ' · Record' : '');
        if (!record) return;
        path += best ? `H${at(mark, 'cx')}V${at(mark, 'cy')}` : `M${at(mark, 'cx')},${at(mark, 'cy')}`;
        best = mark;
        marks.push(mark);
        records.add(reading.i!);
      });
      line.setAttribute('d', best ? `${path}H${right}` : '');
      for (const mark of marks) {
        const ring = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
        ring.setAttribute('class', 'bench-step-record');
        ring.setAttribute('cx', mark.getAttribute('cx')!); ring.setAttribute('cy', mark.getAttribute('cy')!); ring.setAttribute('r', '4');
        label.before(ring);
      }
      const last = marks[marks.length - 1] as SVGElement | undefined;
      label.textContent = last?.dataset.name ?? '';
      svg.querySelector('.bench-step-none')!.classList.toggle('out', marks.length > 0);
      if (last) {
        const end = at(last, 'cx') > right - 160;
        label.setAttribute('x', String(end ? right : at(last, 'cx'))); label.setAttribute('y', String(at(last, 'cy') - 14)); label.setAttribute('text-anchor', end ? 'end' : 'start');
      }
      svg.dispatchEvent(new Event('marks-changed'));
    });
    figure.querySelectorAll<HTMLElement>('tbody tr').forEach((row) => { row.hidden = !records.has(row.dataset.i!); });
    const table = figure.querySelector<HTMLElement>('.bench-records')!;
    table.hidden = !records.size;
    table.querySelector('summary')!.textContent = `${records.size} record-setting run${records.size === 1 ? '' : 's'}, as a table`;
  });
}
export const boardsScript = (events: readonly string[]): string => short(`(function(){var draw=${String(drawBoards)};${JSON.stringify(events)}.forEach(function(name){addEventListener(name,draw)})})()`);
