/** What the Market scatter names: the labs in its key, the models no other beats, and each lab's best score. Pure. */
import { labFamilyColor } from './family-color';
import { hits, type Box, type LineLabel } from './line-labels';

/** `ttft` runs from sooner to later, so its line holds the fastest model at each wait. `usage` has no better end. */
export type MarketKind = 'latency' | 'usage';
/** `id` is the slug of the model's page. `model` is set on the one record that stands for its model, and is the name without the setting. */
export type MarketPoint = { id: string; label: string; provider: string; x: number; y: number; index: number | null; model?: string };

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

/** One record for each model with a current AA Index: its best-scoring setting. A tie goes to the faster one. */
export function bestSettings<T extends { family: string; provider: string; index: number | null; speed: number }>(points: readonly T[]): Set<T> {
  const best = new Map<string, T>();
  for (const point of points) {
    if (point.index === null) continue;
    const key = `${point.provider}|${point.family}`, held = best.get(key);
    if (!held || point.index > held.index! || (point.index === held.index && point.speed > held.speed)) best.set(key, point);
  }
  return new Set(best.values());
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

/**
 * Names beside their points, first come first served, on a plot box of the given size. A name keeps well clear of every
 * other named point, where it would look like that point's own, and covers as few of `all` as it can. One with no room is left out, and so is every one after the first `most`.
 */
export function placeLabels(marks: readonly { id: string; label: string; fx: number; fy: number }[], width: number, height: number, all: readonly { fx: number; fy: number }[] = [], most = Infinity): PlacedLabel[] {
  const at = marks.map(({ id, label, fx, fy }) => ({ id, label, cx: fx * width, cy: fy * height }));
  const crowd = all.map(({ fx, fy }) => box(fx * width, fy * height, 4, 4));
  const names: Box[] = [];
  return at.flatMap(({ id, label, cx, cy }) => {
    if (names.length >= most) return [];
    const others = [...names, ...at.filter((mark) => mark.id !== id).map((mark) => box(mark.cx, mark.cy, 12, 9))];
    for (const lines of shapes(label)) {
      const size = Math.max(...lines.map((line) => line.length)) * CHAR, extra = (lines.length - 1) * LABEL_LINE;
      let best: { covered: number; own: Box; placed: PlacedLabel } | null = null;
      for (const [dx, down, anchor] of SPOTS) {
        const beside = down === 4;
        // A name above or below its point may slide left to stay in the frame.
        const x = anchor === 'start' && !beside ? Math.min(cx + dx, width + EDGE - 2 - size) : cx + dx;
        const dy = down - (beside ? extra / 2 : down < 0 ? extra : 0);
        const x1 = anchor === 'start' ? x : x - size;
        const own = { x1, x2: x1 + size, y1: cy + dy - 11, y2: cy + dy + 3 + extra };
        if (own.x1 < 0 || own.x2 > width + EDGE - 2 || others.some((other) => hits(own, other))) continue;
        const covered = crowd.filter((point) => hits(own, point)).length;
        if (!best || covered < best.covered) best = { covered, own, placed: { id, lines, dx: Math.round(x - cx), dy: Math.round(dy), anchor } };
      }
      if (!best) continue;
      names.push(best.own);
      return [best.placed];
    }
    return [];
  });
}
