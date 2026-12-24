/**
 * Who leads a benchmark with any choice of reasoning levels. The page carries the few runs that can lead or come
 * second (levelPicks), so a visitor's choice is right from the first paint and a press needs no download.
 *
 * The functions named in LEADS_SCRIPT run in the page from their own source. Each one uses only what it is given.
 */
import type { BenchmarkCohort, BenchmarkRun, LeaderRow, StepPoint } from './benchmark-pages';
import { formatScore } from './benchmark-pages';
import { gapText, leadingLab, modelIdentity } from './benchmark-leaders';
import { labFamilyColor } from './family-color';
import { formatPoints } from './format-utils';
import { DEFAULT_OFF, levelCounts, levelOut, levelPicks, type LevelCount, type LevelsOff } from './levels';
import { levelTags, runResult, withLevels } from './max-reasoning';
import { runNameParts } from './model-name-parts';

/** The levels each entry of a leaderboard shows, as tags for `levelOut`. */
export const boardTags = <T extends Pick<LeaderRow, 'modelName' | 'conditions'>>(rows: readonly T[]): Map<T, string> => levelTags(rows, runResult);
/** The leaderboard with a visitor's levels. */
export const boardAtLevels = <T extends Pick<BenchmarkCohort, 'leaderboard'>>(cohort: T, off: LevelsOff = DEFAULT_OFF): T =>
  ({ ...cohort, leaderboard: withLevels(cohort.leaderboard, runResult, off) });
export const boardLevelCounts = (rows: readonly Pick<LeaderRow, 'modelName' | 'conditions'>[]): LevelCount[] => levelCounts(rows.map((row) => runResult(row).level));

type LeadModel = [name: string, qualifiers: string, lab: string, color: string, released: string, identity: number, path?: string];
type LeadLevel = [tag: string, effort: string, step: number | null];
export type LeadRow = [model: number, level: number, value: number];
export type LeadNames = { models: LeadModel[]; levels: LeadLevel[] };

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
      const model: LeadModel = [parts.model, parts.qualifiers.join(' '), lab ?? '', labFamilyColor(parts.model, lab ?? row.lab), released, identities.get(who)!];
      if (withPaths && row.modelPath) model.push(row.modelPath);
      return [place(names.models, model), place(names.levels, [tags.get(row)!, parts.effort ?? '', parts.effortStep]), Number(row.value.toPrecision(9))];
    });
  };
  return { names, rows };
}

/** The first run still on, and the first one of another model. */
export function leadOf(rows: LeadRow[], names: LeadNames, hidden: (tag: string) => boolean): [LeadRow | undefined, LeadRow | undefined] {
  const left = rows.filter((row) => !hidden(names.levels[row[1]][0])), first = left[0];
  return [first, first && left.find((row) => names.models[row[0]][5] !== names.models[first[0]][5])];
}
/** What the page prints for a leader: its name with the level beside it, the score, and the gap to second place. */
function leadWords(rows: LeadRow[], names: LeadNames, unit: BenchmarkRun['unit'], hidden: (tag: string) => boolean, tools: LeadTools) {
  const [first, second] = tools.leadOf(rows, names, hidden);
  if (!first) return null;
  const [name, qualifiers, lab, color, released, , path] = names.models[first[0]], [, effort, step] = names.levels[first[1]];
  const print = (value: number) => unit === 'points' ? tools.formatPoints(value) : tools.formatScore(value, unit);
  const label = document.createElement(path ? 'a' : 'span');
  if (path) label.setAttribute('href', path);
  label.append(name);
  const part = (tag: string, className: string, text: string) => { const element = document.createElement(tag); element.className = className; element.textContent = text; return element; };
  if (qualifiers) label.append(part('span', 'fq', ` ${qualifiers}`));
  if (effort) label.append(' ', part('i', step === null ? 'fx' : `fx f${step}`, effort));
  const key = part('span', 'lab-key', '');
  key.style.setProperty('--lab', color);
  key.setAttribute('aria-hidden', 'true');
  const rival = second && names.models[second[0]], gap = second ? tools.gapText(first[2], second[2], unit, print) : '';
  return { key, label, lab, color, released, value: first[2], score: print(first[2]), gap, over: rival ? `${gap === 'Tie' ? 'with' : 'over'} ${rival[0]}${rival[1] ? ` ${rival[1]}` : ''}` : '' };
}
type LeadTools = { leadOf: typeof leadOf; gapText: typeof gapText; formatScore: typeof formatScore; formatPoints: typeof formatPoints };

/** Draws every row of the Benchmarks list that is on the page so far. Each one keeps the choice it was drawn for. */
function drawList(names: LeadNames, words: typeof leadWords, tools: LeadTools): void {
  const levels = window as unknown as { levelsOff: () => string[]; levelOut: (tag: string, off: string[]) => boolean };
  const off = levels.levelsOff(), choice = off.join(' '), hidden = (tag: string) => levels.levelOut(tag, off);
  document.querySelectorAll<HTMLTableRowElement>('.bl-table tr[data-k]').forEach((tr) => {
    if ((tr.dataset.drawn ?? 'max persistent') === choice) return;
    tr.dataset.drawn = choice;
    const unit = tr.dataset.u as BenchmarkRun['unit'], lead = words(JSON.parse(tr.dataset.k!), names, unit, hidden, tools);
    const cell = (name: string) => tr.querySelector<HTMLElement>(`.bl-${name}`)!;
    const who = cell('who'), field = cell('field').querySelector<HTMLElement>('span'), gap = cell('gap');
    tr.dataset.l = lead?.lab ?? '';
    tr.dataset.d = lead?.released.replace(/-/g, '') ?? '';
    if (lead) who.replaceChildren(lead.key, lead.label);
    else who.textContent = 'No result at these levels';
    cell('score').textContent = lead?.score ?? '';
    cell('day').textContent = lead?.released ? new Intl.DateTimeFormat('en-US', { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' }).format(new Date(lead.released)) : '';
    gap.replaceChildren();
    if (lead?.gap) {
      const by = document.createElement('b'), over = document.createElement('span');
      by.textContent = lead.gap;
      over.textContent = lead.over;
      gap.append(by, ' ', over);
    }
    if (!field) return;
    // The strip keeps every level's ticks. A percent strip always runs from 0 to 100, any other one from the lowest score shown to the highest.
    const svg = field.querySelector('svg')!, at: number[] = [];
    svg.querySelectorAll('path').forEach((path) => {
      const out = hidden(path.dataset.l!);
      path.classList.toggle('out', out);
      if (!out) (path.getAttribute('d')!.match(/\d+(?= )/g) ?? []).forEach((x) => at.push(Number(x)));
    });
    const low = unit === 'percent' ? 0 : Math.min(...at), high = unit === 'percent' ? 100 : Math.max(...at);
    field.style.display = lead && high > low ? '' : 'none';
    if (!lead || high <= low) return;
    svg.setAttribute('viewBox', `${low} 0 ${high - low} 8`);
    const from = Number(svg.dataset.low), to = Number(svg.dataset.high);
    cell('field').style.setProperty('--x', String(Math.max(0, Math.min(100, ((lead.value - from) / (to - from) * 100 - low) / (high - low) * 100))));
    cell('field').style.setProperty('--lab', lead.color);
  });
}

/** The strip: each model's best score at a level as a tick on 0 to 100, one path for each level tag. */
export function scoreStrip(cohort: Pick<BenchmarkCohort, 'leaderboard' | 'unit'>, off: LevelsOff = DEFAULT_OFF) {
  const percent = cohort.unit === 'percent', values = cohort.leaderboard.map((row) => row.value);
  const low = percent ? 0 : Math.min(...values), high = percent ? 100 : Math.max(...values);
  if (!values.length || high <= low) return null;
  const at = (value: number) => Math.round(Math.min(100, Math.max(0, (value - low) / (high - low) * 100)));
  const tags = boardTags(cohort.leaderboard), list = [...off], marks = new Map<string, Set<number>>();
  for (const row of cohort.leaderboard) marks.set(tags.get(row)!, (marks.get(tags.get(row)!) ?? new Set()).add(at(row.value)));
  const shown = cohort.leaderboard.filter((row) => !levelOut(tags.get(row)!, list)).map((row) => at(row.value));
  const from = percent ? 0 : Math.min(...shown), to = percent ? 100 : Math.max(...shown), drawn = shown.length > 0 && to > from;
  return {
    low, high, view: drawn ? `${from} 0 ${to - from} 8` : null, leader: drawn ? (shown[0] - from) / (to - from) * 100 : 0,
    paths: [...marks].map(([tag, places]) => ({ tag, out: levelOut(tag, list), d: [...places].sort((a, b) => a - b).map((x) => `M${x} 0v8`).join('') })),
  };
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

const TOOLS = `{leadOf:${String(leadOf)},gapText:${String(gapText)},formatScore:${String(formatScore)},formatPoints:${String(formatPoints)}}`;
const short = (source: string) => source.replace(/\s*\n\s*/g, '\n');
/** Runs before the first row of the list is parsed. Each group's table then sends LEVELS_DRAWN. */
export const listScript = (names: LeadNames, events: readonly string[]): string =>
  short(`(function(){var names=${JSON.stringify(names).replace(/</g, '\\u003c')},tools=${TOOLS},words=${String(leadWords)},draw=${String(drawList)};
${JSON.stringify(events)}.forEach(function(name){addEventListener(name,function(){draw(names,words,tools)})})})()`);

/** The readouts at the head of one benchmark's page. */
function drawHead(names: LeadNames, words: typeof leadWords, tools: LeadTools): void {
  const levels = window as unknown as { levelsOff: () => string[]; levelOut: (tag: string, off: string[]) => boolean };
  const head = document.querySelector<HTMLElement>('.bench-lead[data-k]'), off = levels.levelsOff(), choice = off.join(' ');
  if (!head || (head.dataset.drawn ?? 'max persistent') === choice) return;
  head.dataset.drawn = choice;
  const lead = words(JSON.parse(head.dataset.k!), names, head.dataset.u as BenchmarkRun['unit'], (tag) => levels.levelOut(tag, off), tools);
  const cell = (name: string) => head.querySelector<HTMLElement>(`[data-${name}] dd`)!;
  // Without a page to link to, the name stands in the cell itself, as the build prints it.
  if (lead) cell('leader').replaceChildren(lead.key, ...(lead.label.matches('a') ? [lead.label] : Array.from(lead.label.childNodes)));
  else cell('leader').textContent = 'None at these levels';
  cell('score').textContent = lead?.score ?? '';
  const over = document.createElement('span');
  over.textContent = lead?.over ?? '';
  cell('gap').replaceChildren(lead?.gap ?? '', ' ', over);
  cell('score').parentElement!.hidden = !lead;
  cell('gap').parentElement!.hidden = !lead?.gap;
}
export const headScript = (names: LeadNames, events: readonly string[]): string =>
  short(`(function(){var names=${JSON.stringify(names).replace(/</g, '\\u003c')},tools=${TOOLS},words=${String(leadWords)},draw=${String(drawHead)};
${JSON.stringify(events)}.forEach(function(name){addEventListener(name,function(){draw(names,words,tools)})})})()`);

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
    more.querySelector('summary')!.textContent = `Show the other ${left.length - size}`;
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
      if (last) {
        const end = at(last, 'cx') > right - 160;
        label.setAttribute('x', String(end ? right : at(last, 'cx'))); label.setAttribute('y', String(at(last, 'cy') - 14)); label.setAttribute('text-anchor', end ? 'end' : 'start');
      }
      svg.dispatchEvent(new Event('marks-changed'));
    });
    figure.querySelectorAll<HTMLElement>('tbody tr').forEach((row) => { row.hidden = !records.has(row.dataset.i!); });
    figure.querySelector('.bench-records summary')!.textContent = `${records.size} record-setting run${records.size === 1 ? '' : 's'}, as a table`;
  });
}
export const boardsScript = (events: readonly string[]): string => short(`(function(){var draw=${String(drawBoards)};${JSON.stringify(events)}.forEach(function(name){addEventListener(name,draw)})})()`);
