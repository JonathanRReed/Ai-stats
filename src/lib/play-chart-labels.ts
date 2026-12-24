/**
 * Where each name on the play chart goes. A name sits nearest its own dot and touches no other dot or name.
 * When it has no such place it is left out, unless it is one the player has to see: the answer, or their own pick.
 */
export type Box = { left: number; right: number; top: number; bottom: number };
export type Dot = { x: number; y: number; r: number };
/** From the dot's middle to the start of the text's baseline, in pixels. */
export type Spot = { dx: number; dy: number; hidden: boolean };
export type Name = {
  dot: Dot;
  width: number;
  /** The least room between the dot and its name: enough to clear a ring drawn round it. */
  room?: number;
  /** Named even with no clean place, in the best one there is. */
  keep: boolean;
  /** Higher chooses first. */
  rank: number;
  /** Where it stood last, so a name that follows a finger does not hop about. */
  last?: Spot;
};

/** Letters above and below the baseline. */
const ABOVE = 9, BELOW = 1;
/** A name stays within this much of its dot. */
const FURTHEST = 13;
/** The nearest other dot has to be at least this much further from the name than its own. */
const CLEARER = 3;
/** Another dot with a name of its own has to be further off still, or the two names read as either's. */
const CLEARER_MARKED = 9;
/** Air around a name that no other lettering may enter. */
const AIR_X = 6, AIR_Y = 12;

const gapTo = (box: Box, dot: Dot) =>
  Math.hypot(Math.max(box.left - dot.x, 0, dot.x - box.right), Math.max(box.top - dot.y, 0, dot.y - box.bottom)) - dot.r;
const meets = (a: Box, b: Box) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

/** `others` are the dots with no name to place; `taken` is any other lettering on the plot. */
export function placeNames(names: Name[], others: Dot[], taken: Box[], plot: Box): Spot[] {
  const written = [...taken];
  const spots: Spot[] = [];
  const turns = names.map((name, index) => ({ name, index })).sort((a, b) => b.name.rank - a.name.rank);
  for (const { name, index } of turns) {
    const { dot, width, last, room: least = 4 } = name;
    const near = (other: Dot) => Math.abs(other.x - dot.x) < width + 40 && Math.abs(other.y - dot.y) < 60;
    const marked = names.filter((other) => other !== name && near(other.dot)).map((other) => other.dot);
    const plain = others.filter(near);
    let best = { cost: Infinity, clean: false, spot: { dx: 0, dy: 0 }, box: null as Box | null };
    const weigh = (dx: number, dy: number) => {
      const left = dot.x + dx, box = { left, right: left + width, top: dot.y + dy - ABOVE, bottom: dot.y + dy + BELOW };
      if (box.left < plot.left || box.right > plot.right || box.top < plot.top || box.bottom > plot.bottom) return;
      const own = gapTo(box, dot);
      if (own < least || own > FURTHEST) return;
      let covered = 0, room = 8, marks = 99;
      for (const other of marked) { const gap = gapTo(box, other); if (gap < 1) covered += 100; marks = Math.min(marks, gap - own); }
      for (const other of plain) { const gap = gapTo(box, other); if (gap < 1) covered += 20; room = Math.min(room, gap - own); }
      for (const other of written) if (meets({ left: box.left - AIR_X, right: box.right + AIR_X, top: box.top - AIR_Y, bottom: box.bottom + AIR_Y }, other)) covered += 100;
      // Beside the dot reads best, then over or under it, with as much room around as there is.
      const beside = box.left > dot.x || box.right < dot.x;
      const shape = beside ? Math.abs(dy - 4) * 0.2 + (box.left > dot.x ? 0 : 1) : 4 + Math.abs(dx + width / 2) * 0.05;
      const clean = !covered && room >= CLEARER && marks >= CLEARER_MARKED;
      const held = last && !last.hidden && last.dx === dx && last.dy === dy ? 30 : 0;
      // A name kept without a clean place would sooner cover a gray dot than read as another name's dot.
      // The charge grows with nearness, so it still tells spots apart when none is clear.
      const cost = covered + (clean ? 0 : 12) + Math.max(0, CLEARER_MARKED - marks) * 8 + own * 0.5 + shape - Math.max(-8, Math.min(room, marks)) * 0.5 - held;
      if (cost < best.cost) best = { cost, clean, spot: { dx, dy }, box };
    };
    const reach = dot.r + FURTHEST;
    for (let dy = -Math.ceil(reach) - BELOW; dy <= reach + ABOVE; dy += 2) {
      for (let dx = -Math.ceil(width + reach); dx <= reach; dx += 3) weigh(dx, dy);
    }
    if (last) weigh(last.dx, last.dy);
    const hidden = !best.box || (!best.clean && !name.keep);
    if (!hidden) written.push(best.box!);
    spots[index] = { ...best.spot, hidden };
  }
  return spots;
}
