/** What the Market scatter names: the labs in its key, the models no other beats, and each lab's best score. Pure. */
import { labFamilyColor } from './family-color';
import { levelOut } from './levels';
import { hits, type Box, type LineLabel } from './line-labels';
import { levelTags } from './max-reasoning';
import { standsFirst, type Level } from './standing-level';

/** `latency` runs from sooner to later, so its line holds the fastest model at each wait. `usage` has no better end. */
export type MarketKind = 'latency' | 'usage';
/**
 * `id` is the slug of the record's page. `model` is the name without the level, set on the records that can stand for
 * their model, and `level` is then the tag `levelOut` reads. Those of one model come best first.
 */
export type MarketPoint = { id: string; label: string; provider: string; x: number; y: number; index: number | null; model?: string; level?: string };

export type KeyLab = { lab: string; count: number; color: string };

/** The biggest labs, one per hue. Every other lab shares the plain mark, so a colour never stands for two labs. */
export function labKey(points: readonly Pick<MarketPoint, 'provider'>[], fewest = 10): { labs: KeyLab[]; others: { lab: string; count: number }[] } {
  const counts = new Map<string, number>();
  for (const { provider } of points) counts.set(provider, (counts.get(provider) ?? 0) + 1);
  const ranked = [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'en'));
  const labs: KeyLab[] = [], used = new Set<string>();
  for (const [lab, count] of ranked) {
    const color = labFamilyColor('', lab);
    if (count < fewest || used.has(color)) continue;
    used.add(color);
    labs.push({ lab, count, color });
  }
  const named = new Set(labs.map(({ lab }) => lab));
  return { labs, others: ranked.filter(([lab]) => !named.has(lab)).map(([lab, count]) => ({ lab, count })) };
}

/** Models that no other model beats on both: each is the fastest among all that answer as soon. */
export function fastestAtEachWait<T extends Pick<MarketPoint, 'x' | 'y'>>(points: readonly T[]): T[] {
  let best = -Infinity;
  return [...points].sort((a, b) => a.x - b.x || b.y - a.y).filter((point) => point.y > best && ((best = point.y), true));
}

/** The highest recorded AA Index of each lab, best first. A tie goes to the faster model. */
export function bestScores<T extends Pick<MarketPoint, 'provider' | 'index' | 'y'>>(points: readonly T[], labs: readonly string[]): T[] {
  return labs.flatMap((lab) => {
    const own = points.filter((point) => point.provider === lab && point.index !== null);
    return own.length ? [own.reduce((best, point) => (point.index! > best.index! || (point.index === best.index && point.y > best.y) ? point : best))] : [];
  }).sort((a, b) => b.index! - a.index!);
}

const NO_TOP = ['max', 'persistent'];
/**
 * The records that can stand for each model with an AA Index, best first, each with its tag. That is the level Home
 * shows by default, and the Max or Persistent ones "Max reasoning" puts in its place. A tied level goes to the faster one.
 */
export function standingLevels<T>(rows: readonly T[], read: (row: T) => Level & { model: string; speed?: number }): Map<T, string> {
  const scored = rows.map((row) => ({ row, own: read(row) })).filter(({ own }) => own.score !== null)
    .sort((a, b) => standsFirst(a.own, b.own) || (b.own.speed ?? 0) - (a.own.speed ?? 0));
  const tags = levelTags(scored, ({ own }) => ({ model: own.model, level: own.level })), settled = new Set<string>(), standing = new Map<T, string>();
  for (const item of scored) {
    const { model } = item.own, tag = tags.get(item)!;
    if (settled.has(model)) continue;
    standing.set(item.row, tag);
    if (!levelOut(tag, NO_TOP)) settled.add(model);
  }
  return standing;
}
/** The one record that stands for each model while these levels are off. */
export function standing<T extends Pick<MarketPoint, 'provider' | 'model' | 'level'>>(records: readonly T[], off: readonly string[]): T[] {
  const seen = new Set<string>();
  return records.filter(({ provider, model, level }) => {
    const key = `${provider}|${model}`;
    return model && !seen.has(key) && !levelOut(level ?? '', off) && seen.add(key);
  });
}

/** A name's place as an offset from its point, so it holds while the plot changes size. A long name may take two lines. */
export type PlacedLabel = { id: string; lines: string[]; dx: number; dy: number; anchor: LineLabel['anchor'] };

/** Beside the point first, then above and below it. */
const SPOTS = [[12, 4, 'start'], [-12, 4, 'end'], [8, -12, 'start'], [-8, -12, 'end'], [8, 20, 'start'], [-8, 20, 'end']] as const;
const CHAR = 6.5;
export const LABEL_LINE = 14;
/** The frame keeps this much clear to the right of the plot. */
const EDGE = 20;

const box = (cx: number, cy: number, x: number, y: number): Box => ({ x1: cx - x, x2: cx + x, y1: cy - y, y2: cy + y });

/** The name on one line, then broken at the space nearest its middle. */
function shapes(name: string): string[][] {
  const spaces = [...name.matchAll(/ /g)].map(({ index }) => index);
  if (!spaces.length) return [[name]];
  const middle = spaces.reduce((best, at) => Math.abs(at - name.length / 2) < Math.abs(best - name.length / 2) ? at : best);
  return [[name], [name.slice(0, middle), name.slice(middle + 1)]];
}

/** Every plot size from one width to another, close enough together that no dot slips under a name in between. */
export const plotSizes = (from: number, to: number, height: number): [number, number][] =>
  Array.from({ length: Math.ceil((to - from) / 16) + 1 }, (_, i) => [Math.min(to, from + i * 16), height]);

type Spot = { fx: number; fy: number };
/** A drawn point or line, with room for the ground under a name. */
const DOT = 7, LINE = 3;
/** How much nearer a name must be to its own point than to the next one, so the eye never has to choose. */
const CLEARER = 3;
/** How far a point is from the nearest edge of a name. */
const gap = (name: Box, x: number, y: number) => Math.hypot(Math.max(name.x1 - x, 0, x - name.x2), Math.max(name.y1 - y, 0, y - name.y2));

/**
 * Names beside their points, first come first served. A name must be nearer its own point than any other, clear of every
 * point, name and stretch of `line`, and inside the frame, at every one of `sizes`. One with no such place is left out,
 * and so is every one after the first `most`.
 */
export function placeLabels(marks: readonly ({ id: string; label: string } & Spot)[], sizes: readonly (readonly [number, number])[],
  { all = [], line = [], most = Infinity }: { all?: readonly Spot[]; line?: readonly Spot[]; most?: number } = {}): PlacedLabel[] {
  const narrowest = Math.min(...sizes.map(([width]) => width));
  const plots = sizes.map(([width, height]) => {
    const at = ({ fx, fy }: Spot) => ({ x: fx * width, y: fy * height });
    const steps = line.map(at);
    return { width, at, names: [] as Box[], dots: [...all, ...marks].map(at),
      line: steps.slice(1).map((to, i): Box => ({ x1: Math.min(to.x, steps[i].x) - LINE, x2: Math.max(to.x, steps[i].x) + LINE, y1: Math.min(to.y, steps[i].y) - LINE, y2: Math.max(to.y, steps[i].y) + LINE })) };
  });
  let placed = 0;
  return marks.flatMap((mark) => {
    if (placed >= most) return [];
    for (const lines of shapes(mark.label)) {
      const size = Math.max(...lines.map((text) => text.length)) * CHAR, extra = (lines.length - 1) * LABEL_LINE;
      for (const [right, down, anchor] of SPOTS) {
        const beside = down === 4;
        // A name above or below its point may slide left to stay in the frame.
        const dx = Math.round(anchor === 'start' && !beside ? Math.min(right, narrowest * (1 - mark.fx) + EDGE - 2 - size) : right);
        const dy = Math.round(down - (beside ? extra / 2 : down < 0 ? extra : 0));
        const boxes = plots.map((plot): Box | null => {
          const own = plot.at(mark), x1 = own.x + dx - (anchor === 'end' ? size : 0);
          const name = { x1, x2: x1 + size, y1: own.y + dy - 11, y2: own.y + dy + 3 + extra };
          const reach = gap(name, own.x, own.y);
          const clean = name.x1 >= 0 && name.x2 <= plot.width + EDGE - 2 && ![...plot.names, ...plot.line].some((other) => hits(name, other)) &&
            plot.dots.every(({ x, y }) => (x === own.x && y === own.y) || (gap(name, x, y) > reach + CLEARER && !hits(name, box(x, y, DOT, DOT))));
          return clean ? name : null;
        });
        if (boxes.some((name) => !name)) continue;
        plots.forEach((plot, i) => plot.names.push(boxes[i]!));
        placed++;
        return [{ id: mark.id, lines, dx, dy, anchor }];
      }
    }
    return [];
  });
}

export type MarketView = { lab: string | null; every: boolean };
/**
 * The address after a press took one chart from `was` to `next`. The page's charts share it, so a press writes only what
 * it changed: a lab picked out in the other chart stays.
 */
export function marketSearch(search: string, was: MarketView, next: MarketView): string {
  const params = new URLSearchParams(search);
  if (next.lab !== was.lab) {
    if (next.lab) params.set('lab', next.lab); else if (params.get('lab') === was.lab) params.delete('lab');
  }
  // A lab with no current model opens on every record by itself, so the next lab needs it said.
  if (next.every) params.set('records', 'all'); else if (was.every) params.delete('records');
  return params.toString();
}
