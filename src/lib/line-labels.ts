/** Direct labels at the end of each line on a chart, moved off each other and off every point. Pure. */
export type LabelLine = { name: string; end: { cx: number; cy: number } };
export type LineLabel = { name: string; x: number; y: number; anchor: 'start' | 'end' };
export type Box = { x1: number; x2: number; y1: number; y2: number };
export const hits = (a: Box, b: Box) => a.x1 < b.x2 && a.x2 > b.x1 && a.y1 < b.y2 && a.y2 > b.y1;

const SPOTS = [[10, 4, 'start'], [6, -10, 'start'], [6, 18, 'start'], [-8, -10, 'end'], [-8, 18, 'end']] as const;

/** A line whose label fits nowhere gets none and belongs in the key. */
export function lineLabels(lines: LabelLine[], points: { cx: number; cy: number }[], width: number, charWidth = 6.8): LineLabel[] {
  const taken: Box[] = points.map(({ cx, cy }) => ({ x1: cx - 5, x2: cx + 5, y1: cy - 5, y2: cy + 5 }));
  return lines.flatMap(({ name, end }) => {
    const size = name.length * charWidth;
    for (const [dx, dy, anchor] of SPOTS) {
      const x = end.cx + dx, y = end.cy + dy;
      const box = { x1: anchor === 'start' ? x : x - size, x2: anchor === 'start' ? x + size : x, y1: y - 11, y2: y + 3 };
      if (box.x1 < 0 || box.x2 > width - 2 || taken.some((other) => hits(box, other))) continue;
      taken.push(box);
      return [{ name, x, y, anchor }];
    }
    return [];
  });
}
