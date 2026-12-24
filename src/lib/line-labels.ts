/** Direct labels for the lines on a chart, moved off each other, off every point and off every line. Pure. */
export type Spot = { cx: number; cy: number };
/** `path` is the whole line, first point to last. With it, a label can also stand at the line's start or beside a middle point. */
export type LabelLine = { name: string; /** What the label says, when that is shorter than the name. */ shown?: string; end: Spot; path?: Spot[] };
export type LineLabel = { name: string; shown?: string; x: number; y: number; anchor: 'start' | 'middle' | 'end';
  /** From the line's end to a label that found no room beside it. */
  leader?: { x: number; y: number } };
export type Box = { x1: number; x2: number; y1: number; y2: number };
export const hits = (a: Box, b: Box) => a.x1 < b.x2 && a.x2 > b.x1 && a.y1 < b.y2 && a.y2 > b.y1;

type Offset = readonly [dx: number, dy: number, anchor: LineLabel['anchor']];
const SPOTS: Offset[] = [[10, 4, 'start'], [6, -10, 'start'], [6, 18, 'start'], [-8, -10, 'end'], [-8, 18, 'end']];
const START_SPOTS: Offset[] = [[-10, 4, 'end'], [-6, -10, 'end'], [-6, 18, 'end']];
const MIDDLE_SPOTS: Offset[] = [[0, -11, 'middle'], [0, 19, 'middle']];
/** Places further from the end, nearest first, for a label tied to its line by a leader. The leader crosses a point only when nothing else is left. */
const FAR_SPOTS: Offset[] = [16, 28, 44, 64, 90, 120].flatMap((dx) => [-20, 24, -34, 38, -50, 54, -70, 74, -94, 98, -122, 126]
  .flatMap((dy) => [[dx, dy, 'start'], [-dx, dy, 'end']] as Offset[]))
  .sort((a, b) => Math.hypot(a[0], a[1]) - Math.hypot(b[0], b[1]));

/** Small boxes along a line, so a label can tell when it would sit on one. */
const along = (path: Spot[]): Box[] => path.slice(1).flatMap((to, index) => {
  const from = path[index], steps = Math.max(1, Math.ceil(Math.hypot(to.cx - from.cx, to.cy - from.cy) / 4));
  return Array.from({ length: steps + 1 }, (_, step) => {
    const x = from.cx + (to.cx - from.cx) * step / steps, y = from.cy + (to.cy - from.cy) * step / steps;
    return { x1: x - 1.5, x2: x + 1.5, y1: y - 1.5, y2: y + 1.5 };
  });
});

/**
 * A line whose label fits nowhere gets none and belongs in the key. `height` turns leaders on and keeps every label
 * inside the plot. `others` are lines with no label of their own to stay clear of.
 */
export function lineLabels(lines: LabelLine[], points: Spot[], width: number, charWidth = 6.8, height?: number, others: Spot[][] = []): LineLabel[] {
  const taken: Box[] = [...points.map(({ cx, cy }) => ({ x1: cx - 5, x2: cx + 5, y1: cy - 5, y2: cy + 5 })), ...[...others, ...lines.map(({ path }) => path ?? [])].flatMap(along)];
  return lines.flatMap(({ name, shown, end, path = [] }) => {
    const size = (shown ?? name).length * charWidth;
    const place = (from: Spot, offsets: Offset[], leader = false, cross = false): LineLabel | null => {
      for (const [dx, dy, anchor] of offsets) {
        const x = from.cx + dx, y = from.cy + dy, x1 = anchor === 'start' ? x : anchor === 'end' ? x - size : x - size / 2;
        const box = { x1, x2: x1 + size, y1: y - 11, y2: y + 3 };
        if (box.x1 < 0 || box.x2 > width - 2 || (height !== undefined && (box.y1 < 0 || box.y2 > height))) continue;
        const tie = leader ? along([from, { cx: x + (anchor === 'start' ? -3 : 3), cy: y - 4 }]).slice(3) : [];
        if (taken.some((other) => hits(box, other) || (leader && !cross && tie.some((step) => other.x2 - other.x1 > 3 && hits(step, other))))) continue;
        taken.push(box, ...tie);
        return { name, ...(shown === undefined ? {} : { shown }), x, y, anchor, ...(leader ? { leader: { x: from.cx, y: from.cy } } : {}) };
      }
      return null;
    };
    const label = place(end, SPOTS) ?? (path.length > 1 ? place(path[0], START_SPOTS) : null)
      ?? path.slice(1, -1).reduce<LineLabel | null>((found, spot) => found ?? place(spot, MIDDLE_SPOTS), null)
      ?? (height === undefined ? null : place(end, FAR_SPOTS, true) ?? place(end, FAR_SPOTS, true, true));
    return label ? [label] : [];
  });
}
