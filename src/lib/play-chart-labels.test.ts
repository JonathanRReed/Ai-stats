import { expect, test } from "bun:test";
import { placeNames, type Dot, type Name, type Spot } from "./play-chart-labels";
import { seeded } from "./budget-strategies.fixture";

const plot = { left: 40, right: 376, top: 2, bottom: 170 };
const gap = (spot: Spot, own: Dot, width: number, other: Dot) => {
  const left = own.x + spot.dx, base = own.y + spot.dy;
  return Math.hypot(Math.max(left - other.x, 0, other.x - left - width), Math.max(base - 9 - other.y, 0, other.y - base - 1)) - other.r;
};
const named = (x: number, y: number, over: Partial<Name> = {}): Name => ({ dot: { x, y, r: 10 }, width: 90, keep: false, rank: 1, ...over });

test("a name shown is nearest its own dot and on no other, wherever the dots fall", () => {
  let shown = 0;
  for (let seed = 0; seed < 60; seed++) {
    const random = seeded(seed);
    const at = (r: number): Dot => ({ x: 40 + random() * 336, y: 10 + random() * 150, r });
    const names = Array.from({ length: 6 }, () => { const dot = at(10); return named(dot.x, dot.y); });
    const gray = Array.from({ length: 60 }, () => at(3));
    placeNames(names, gray, [], plot).forEach((spot, index) => {
      if (spot.hidden) return;
      shown++;
      const { dot, width } = names[index], own = gap(spot, dot, width, dot);
      const others = [...gray, ...names.filter((_, other) => other !== index).map((name) => name.dot)].map((other) => gap(spot, dot, width, other));
      expect(own).toBeGreaterThan(0);
      expect(Math.min(...others)).toBeGreaterThan(own);
    });
  }
  expect(shown).toBeGreaterThan(20);
});

test("with no clean place a helper's name is left out, and one the player must see is kept", () => {
  const crowd = Array.from({ length: 400 }, (_, index) => ({ x: 45 + (index % 25) * 13, y: 8 + Math.floor(index / 25) * 10, r: 3 }));
  expect(placeNames([named(200, 80)], crowd, [], plot)[0].hidden).toBe(true);
  expect(placeNames([named(200, 80, { keep: true })], crowd, [], plot)[0].hidden).toBe(false);
});

test("two names never share a line, and a held name stays put while its place is clean", () => {
  const [a, b] = placeNames([named(100, 80), named(112, 84, { rank: 2 })], [], [], plot);
  expect(a.hidden || b.hidden || Math.abs(80 + a.dy - 84 - b.dy) >= 10 || Math.abs(100 + a.dx - 112 - b.dx) >= 90).toBe(true);
  const last = { dx: -105, dy: 4, hidden: false };
  expect(placeNames([named(200, 80, { last })], [], [], plot)[0]).toEqual(last);
});

test("a kept name covers a gray dot before it sits by another named one", () => {
  // Named dots either side, and gray ones wherever the name could otherwise stand clear.
  const ring = Array.from({ length: 16 }, (_, index) => ({ x: 200 + Math.cos(index / 16 * 6.283) * 26, y: 80 + Math.sin(index / 16 * 6.283) * 20, r: 3 }));
  const names = [named(200, 80, { keep: true, rank: 2, room: 7 }), named(130, 80), named(270, 80)];
  const [spot] = placeNames(names, ring, [], plot);
  const own = gap(spot, names[0].dot, 90, names[0].dot);
  for (const other of names.slice(1)) expect(gap(spot, names[0].dot, 90, other.dot)).toBeGreaterThan(own);
});
