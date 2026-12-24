/** What the Market scatter names: the labs in its key, the models no other beats, and each lab's best score. Pure. */
import { labFamilyColor } from './family-color';
import { lineLabels, type LineLabel } from './line-labels';

/** `ttft` runs from sooner to later, so its line holds the fastest model at each wait. `usage` has no better end. */
export type MarketKind = 'latency' | 'usage';
/** `id` is the slug of the model's page. */
export type MarketPoint = { id: string; label: string; provider: string; x: number; y: number; index: number | null };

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

/** A name's place as an offset from its point, so it holds while the plot changes size. */
export type PlacedLabel = { id: string; name: string; dx: number; dy: number; anchor: LineLabel['anchor'] };

/** A lone point has no line to its left, so its name can sit there too, clear of the ring around it. */
const POINT_SPOTS = [[12, 4, 'start'], [-12, 4, 'end'], [8, -12, 'start'], [-8, -12, 'end'], [8, 20, 'start'], [-8, 20, 'end']] as const;

/** The frame keeps this much clear to the right of the plot. */
const EDGE = 20;

/** Names beside their points, first come first served, on a plot box of the given size, over as few of `all` as they can be. */
export function placeLabels(marks: readonly { id: string; label: string; fx: number; fy: number }[], width: number, height: number, all: readonly { fx: number; fy: number }[] = []): PlacedLabel[] {
  const ends = new Map(marks.map(({ id, fx, fy }) => [id, { cx: fx * width, cy: fy * height }]));
  return lineLabels(marks.map(({ id, label }) => ({ id, name: label, end: ends.get(id)! })), [...ends.values()], width + EDGE, 6.5, POINT_SPOTS, all.map(({ fx, fy }) => ({ cx: fx * width, cy: fy * height }))).map(({ id, name, x, y, anchor }) => {
    const end = ends.get(id!)!;
    return { id: id!, name, dx: Math.round(x - end.cx), dy: Math.round(y - end.cy), anchor };
  });
}
