import { expect, test } from "bun:test";
import type { GameCandidate } from "./daily-game";
import { choiceSet, dotDistance, practiceTarget } from "./practice-game";

const candidate = (key: string, index: number, cost: number): GameCandidate => ({
  key, family: key, name: key, provider: "Lab", index, cost, blendedPrice: 2, speed: 100,
  release: "2026-06-15", reasoningLevels: 1, path: null, pointId: key,
});
const pool = Array.from({ length: 40 }, (_, index) => candidate(`m${index}`, 18 + index, 0.1 * 1.12 ** ((index * 13) % 40)));

test("a practice target is seeded and skips the avoided answers", () => {
  expect(practiceTarget(pool, 4)).toBe(practiceTarget(pool, 4));
  for (let seed = 0; seed < 100; seed++) expect(["m1", "m2"]).not.toContain(practiceTarget(pool, seed, ["m1", "m2"])!.key);
  expect(practiceTarget([pool[0]], 1, ["m0"])?.key).toBe("m0");
  expect(practiceTarget([], 1)).toBeNull();
});

test("four choices include the target once, with dots that sit apart", () => {
  const positions = new Set<number>();
  for (let seed = 0; seed < 100; seed++) {
    const target = pool[seed % pool.length];
    const choices = choiceSet(pool, target, seed);
    expect(choices).toHaveLength(4);
    expect(new Set(choices.map((choice) => choice.key)).size).toBe(4);
    expect(choices).toContain(target);
    for (const a of choices) for (const b of choices) if (a !== b) expect(dotDistance(a, b)).toBeGreaterThanOrEqual(1);
    positions.add(choices.indexOf(target));
  }
  // The answer is not parked in one slot.
  expect(positions.size).toBe(4);
});

test("a crowded or tiny pool still yields as many choices as it can", () => {
  const crowded = Array.from({ length: 5 }, (_, index) => candidate(`c${index}`, 40, 1));
  expect(choiceSet(crowded, crowded[0], 1)).toHaveLength(4);
  expect(choiceSet(crowded.slice(0, 2), crowded[0], 1)).toHaveLength(2);
});
