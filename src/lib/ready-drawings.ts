/**
 * Build only. Home holds a ready drawing for each axis and scale (first-press.ts). A whole one is 70 to 90 kB, and
 * nearly all of it is the same in every one, so the page holds what changes from one drawing to the next. Both come
 * from the chart's own markup, and the build stops when the changes do not lead to exactly that markup.
 */
import { applyChanges, basisOf, lightLevel, type Change, type ReadyDrawings } from './first-press';

const VOID = new Set(['br', 'hr', 'img', 'input']);
const plain = (value: string) => value.replace(/&(lt|gt|quot|#x27|amp);/g, (_, name: string) => ({ lt: '<', gt: '>', quot: '"', '#x27': "'", amp: '&' })[name]!);
const escaped = (value: string) => value.replace(/[&<>"]/g, (sign) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[sign]!);

/** As much of an element as applyChanges uses, read from the markup React writes. Comments are left out, and a <style> is read as it stands, as browsers do. */
export class Drawn {
  attributes = new Map<string, string>();
  nodes: Array<Drawn | string> = [];
  constructor(readonly tag: string) {}
  static from(html: string): Drawn { const root = new Drawn('#'); root.innerHTML = html; return root.children[0]; }
  get children(): Drawn[] { return this.nodes.filter((node) => node instanceof Drawn); }
  get text(): string { return this.nodes.map((node) => typeof node === 'string' ? node : node.text).join(''); }
  querySelectorAll(tag = '*'): Drawn[] { return this.children.flatMap((child) => [...(tag === '*' || tag === child.tag ? [child] : []), ...child.querySelectorAll(tag)]); }
  getAttribute(name: string): string | null { return this.attributes.get(name) ?? null; }
  setAttribute(name: string, value: string): void { this.attributes.set(name, value); }
  removeAttribute(name: string): void { this.attributes.delete(name); }
  replaceChildren(...nodes: Drawn[]): void { this.nodes = nodes; }
  cloneNode(): Drawn { return new Drawn(this.tag); }
  get innerHTML(): string { return this.nodes.map((node) => typeof node !== 'string' ? node.outerHTML : this.tag === 'style' ? node : escaped(node)).join(''); }
  set innerHTML(html: string) {
    const open: Drawn[] = [this];
    this.nodes = [];
    for (const [text, closed, tag, attributes, alone] of html.matchAll(/(?<=<style[^>]*>)[^]+?(?=<\/style>)|<!--[^]*?-->|<\/([\w-]+)>|<([\w-]+)((?:\s+[^\s=>/]+(?:="[^"]*")?)*)\s*(\/?)>|[^<]+/g)) {
      const parent = open.at(-1)!;
      if (closed) open.pop();
      else if (tag) {
        const element = new Drawn(tag);
        for (const [, name, value = ''] of attributes.matchAll(/([^\s=]+)(?:="([^"]*)")?/g)) element.setAttribute(name, plain(value));
        parent.nodes.push(element);
        if (!alone && !VOID.has(tag)) open.push(element);
      } else if (!text.startsWith('<!--')) parent.nodes.push(parent.tag === 'style' ? text : plain(text));
    }
  }
  get outerHTML(): string {
    const attributes = [...this.attributes].sort(([a], [b]) => a < b ? -1 : 1).map(([name, value]) => ` ${name}="${escaped(value)}"`).join('');
    return `<${this.tag}${attributes}>${VOID.has(this.tag) ? '' : `${this.innerHTML}</${this.tag}>`}`;
  }
}

const firstClass = (element: Drawn) => `${element.tag} ${element.getAttribute('class')?.split(' ')[0] ?? ''}`;
/** What an element is about, so a drawing with one model more still finds the others. */
const subject = (element: Drawn): string => element.getAttribute('data-point')
  ?? (element.tag === 'tr' || element.tag === 'details' ? element.children[0]?.text.split(/, \d/)[0] : element.tag === 'g' ? element.getAttribute('aria-label') : null) ?? '';
/** An attribute's new value, or the part in the middle that differs: how much stays before it and after it. */
function changed(before: string | null, after: string | null): string | null | [number, number, string, number] {
  if (before === null || after === null) return after;
  let start = 0, end = 0;
  while (start < before.length && before[start] === after[start]) start += 1;
  while (end < Math.min(before.length, after.length) - start && before.at(-1 - end) === after.at(-1 - end)) end += 1;
  const part: [number, number, string, number] = [start, end, after.slice(start, after.length - end), before.length];
  return JSON.stringify(part).length < after.length ? part : after;
}

/** What turns one drawing into another. `at` is an element's place in the drawing, in the order of the markup. */
function changesBetween(before: Drawn, after: Drawn, at = 0, changes: Change[] = []): Change[] {
  const names = [...new Set([...before.attributes.keys(), ...after.attributes.keys()])].filter((name) => before.getAttribute(name) !== after.getAttribute(name));
  if (names.length) changes.push([at, Object.fromEntries(names.map((name) => [name, changed(before.getAttribute(name), after.getAttribute(name))]))]);
  if ([before, after].some(({ nodes }) => !nodes.length || nodes.some((node) => typeof node === 'string'))) {
    if (before.innerHTML !== after.innerHTML) changes.push([at, after.innerHTML]);
    return changes;
  }
  const old = before.children, left = new Set(old), places: number[] = [];
  let next = at + 1;
  for (const child of old) { places.push(next); next += 1 + child.querySelectorAll().length; }
  const take = (fits: (child: Drawn) => boolean) => { const found = [...left].find(fits); if (found) left.delete(found); return found; };
  const same = after.children.map((child) => take((other) => firstClass(other) === firstClass(child) && subject(other) === subject(child)));
  const kept = after.children.map((child, index) => same[index] ?? take((other) => firstClass(other) === firstClass(child)));
  if (kept.length !== old.length || kept.some((child, index) => child !== old[index])) {
    changes.push([at, kept.map((child, index) => child ? old.indexOf(child) : after.children[index].outerHTML)]);
  }
  kept.forEach((child, index) => { if (child) changesBetween(child, after.children[index], places[old.indexOf(child)], changes); });
  return changes;
}

type Drawings = Omit<ReadyDrawings, 'cards' | 'letters'>;
/** Characters of changes a view may bring. One takes 9,000 to 15,000 now, and a whole drawing of its own would push Home over its limit. */
const MOST = 40_000;
/**
 * `draw` gives the chart's markup for a view by its name. The first name is the view the chart opens on. New data comes
 * in every six hours, so a view that does not work out is left out, with the reason in `left`, and never stops the
 * build here. The page then waits for the chart, and scripts/validate-build.mjs names it.
 */
export function readyDrawings(names: readonly string[], draw: (name: string) => string): Drawings {
  const [opened, ...others] = names, html = new Map<string, string>(), changes: ReadyDrawings['changes'] = {}, left: Record<string, string> = {};
  const drawing = (name: string) => { if (!html.has(name)) html.set(name, draw(name)); return Drawn.from(html.get(name)!); };
  let size = 0;
  for (const name of others) {
    try {
      size ||= drawing(opened).querySelectorAll().length;
      const basis = basisOf(name, opened);
      if (basis !== opened && !changes[basis]) throw new Error(`it starts from "${basis}", which is left out`);
      const before = drawing(basis), after = drawing(name), steps = changesBetween(before, after), length = JSON.stringify(steps).length;
      applyChanges(before as unknown as Element, steps);
      if (before.outerHTML !== after.outerHTML) throw new Error('its changes do not lead to what the chart draws');
      if (length > MOST) throw new Error(`its changes take ${length} characters, limit ${MOST}`);
      changes[name] = steps;
    } catch (error) { left[name] = error instanceof Error ? error.message : String(error); }
  }
  return { opened, size, changes, ...(Object.keys(left).length ? { left } : {}) };
}

/**
 * Adds the card of every model on each axis, taken from the chart's own drawing with a point of it chosen. A point
 * whose card would not come out as the chart draws it is left out, and a tap on it then waits for the chart.
 */
export function withCards(drawings: Drawings, draw: (name: string, point?: string) => string): ReadyDrawings {
  const cards: ReadyDrawings['cards'] = {}, letters = new Set<string>(), left = { ...drawings.left };
  for (const name of [drawings.opened, ...Object.keys(drawings.changes)]) for (const mark of Drawn.from(draw(name)).querySelectorAll('g')) {
    const point = mark.getAttribute('data-point'), says = mark.getAttribute('aria-label')!, models = cards[name.split(' ')[0]] ??= [];
    if (!point) continue;
    try {
      const whole = Drawn.from(draw(name, point));
      for (const letter of whole.text) if (letter > '~') letters.add(letter);
      const dock = whole.querySelectorAll('div').find((element) => element.getAttribute('class') === 'point-dock')!, drawn = dock.outerHTML;
      const rows = dock.querySelectorAll('tr').slice(1), row = rows.findIndex((level) => level.getAttribute('data-on') !== null);
      dock.removeAttribute('aria-label');
      rows[row].removeAttribute('data-on');
      const html = dock.outerHTML;
      let card = models.find(([points]) => points.includes(point)) ?? models.find((model) => model[1] === html);
      if (!card) models.push(card = [rows.map(() => null), html]);
      card[0][row] ??= point;
      const made = Drawn.from(card[1]);
      lightLevel(made as unknown as Element, card[0].indexOf(point), says);
      if (made.outerHTML !== drawn) { card[0] = card[0].map((id) => id === point ? null : id); throw new Error('its card is not what the chart draws'); }
    } catch (error) { left[`${name} ${point}`] = error instanceof Error ? error.message : String(error); }
  }
  return { ...drawings, cards, letters: [...letters].sort().join(''), ...(Object.keys(left).length ? { left } : {}) };
}
