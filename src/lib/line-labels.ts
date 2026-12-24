/** Direct labels at the end of each line on a chart, moved off each other and off every point. Pure. */
export type LabelLine = { id?: string; name: string; end: { cx: number; cy: number } };
export type LineLabel = { id?: string; name: string; x: number; y: number; anchor: 'start' | 'end' };
type Box = { x1: number; x2: number; y1: number; y2: number };
const hits = (a: Box, b: Box) => a.x1 < b.x2 && a.x2 > b.x1 && a.y1 < b.y2 && a.y2 > b.y1;

type Spot = readonly [dx: number, dy: number, anchor: 'start' | 'end'];
const LINE_SPOTS: readonly Spot[] = [[10, 4, 'start'], [6, -10, 'start'], [6, 18, 'start'], [-8, -10, 'end'], [-8, 18, 'end']];

/**
 * A line whose label fits nowhere gets none and belongs in the key. Of the spots that fit, the one over the
 * fewest `crowd` points wins, and the earlier spot when two are equal.
 */
export function lineLabels(lines: LabelLine[], points: { cx: number; cy: number }[], width: number, charWidth = 6.8, spots = LINE_SPOTS, crowd: { cx: number; cy: number }[] = []): LineLabel[] {
  const taken: Box[] = points.map(({ cx, cy }) => ({ x1: cx - 5, x2: cx + 5, y1: cy - 5, y2: cy + 5 }));
  return lines.flatMap(({ id, name, end }) => {
    const size = name.length * charWidth;
    let best: { covered: number; box: Box; label: LineLabel } | null = null;
    for (const [dx, dy, anchor] of spots) {
      const x = end.cx + dx, y = end.cy + dy;
      const box = { x1: anchor === 'start' ? x : x - size, x2: anchor === 'start' ? x + size : x, y1: y - 11, y2: y + 3 };
      if (box.x1 < 0 || box.x2 > width - 2 || taken.some((other) => hits(box, other))) continue;
      const covered = crowd.filter(({ cx, cy }) => cx + 4 > box.x1 && cx - 4 < box.x2 && cy + 4 > box.y1 && cy - 4 < box.y2).length;
      if (!best || covered < best.covered) best = { covered, box, label: { id, name, x, y, anchor } };
    }
    if (!best) return [];
    taken.push(best.box);
    return [best.label];
  });
}
