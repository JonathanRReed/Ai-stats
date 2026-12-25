import { expect, test } from "bun:test";
import type { GameCandidate, GameData, GamePoint } from "./daily-game";
import { factFor } from "./play-facts";

const model = (family: string, over: Partial<GameCandidate> = {}): GameCandidate => ({
  key: family, family, name: family, provider: "Lab", index: 40, cost: 1, blendedPrice: 2, speed: 100, release: null, reasoningLevels: 1, path: null, pointId: family, ...over,
});
const point = (family: string, x: number, y: number, effort?: string): GamePoint => ({ id: `${family}-${effort}`, family, x, y, release: null, effort });
/** Every candidate is a plotted point too, as on the page. */
const game = (candidates: GameCandidate[], extra: GamePoint[] = [], over: Partial<GameData> = {}) => ({
  axis: "task-cost" as const, candidates, points: [...candidates.map((item) => ({ id: item.pointId, family: item.key, x: item.cost, y: item.index, release: null })), ...extra], ...over,
});

const top = model("Top", { index: 60, cost: 10 });
const value = model("Value", { index: 50, cost: 0.5 });
const pricey = model("Pricey", { index: 45, cost: 3 });
const floor = model("Floor", { index: 20, cost: 0.1 });

test("the fact is the most striking comparison the numbers support", () => {
  const data = game([top, value, pricey, floor]);
  expect(factFor(data, top)).toBe("Top has the highest Index of the 4 models here.");
  expect(factFor(data, pricey)).toBe("Value scores 50 for $0.50 per task. Pricey costs 6 times as much and scores 45.");
  expect(factFor(data, value)).toBe("Nothing here scores as high as Value for less.");
  expect(factFor({ ...data, axis: "blended-price" }, pricey)).toBe("Value scores 50 for $0.50 per 1M tokens. Pricey costs 6 times as much and scores 45.");
});

test("a cheaper record at a lower effort level counts, so 'nothing for less' is never said over it", () => {
  // Each family is represented by its strongest record; Top also has a cheap low-effort one.
  const data = game([top, value, floor], [point("Top", 0.2, 52, "low")]);
  expect(factFor(data, value)).toBe("Top scores 52 at low reasoning for $0.20 per task. Value costs 2.5 times as much and scores 50.");
  // Its own cheaper record counts as well.
  expect(factFor(game([top, pricey], [point("Pricey", 1, 45, "none")]), pricey)).toBe("Pricey scores 45 without reasoning for $1.00 per task. Its best run costs 3 times as much for the same score.");
});

test("a cheaper record from a family with no name here stops the claim without being named", () => {
  const fact = factFor(game([top, value], [point("unlisted", 0.1, 55)]), value);
  expect(fact).not.toContain("Nothing here");
  expect(fact).not.toContain("unlisted");
});

test("a tie at the top is shared, and a tied rank is joint", () => {
  const twin = model("Twin", { index: 60, cost: 20 });
  expect(factFor(game([top, twin, value]), top)).toBe("Top shares the highest Index here with Twin.");
  const a = model("A", { index: 45, cost: 1.2, speed: null }), b = model("B", { index: 45, cost: 1, speed: null });
  expect(factFor(game([top, a, b]), a)).toBe("A ranks joint 2nd of 3 here on the AA Index.");
});

test("with no much cheaper rival to name, speed, then lab, then rank", () => {
  const field = Array.from({ length: 10 }, (_, index) => model(`M${index}`, { index: 50, cost: 1, speed: 100 + index, provider: "Other" }));
  const quick = model("Quick", { index: 40, cost: 1.2, speed: 900 });
  expect(factFor(game([...field, quick]), quick)).toBe("Quick writes 900 tokens a second, faster than every other model here.");
  const lead = model("Lead", { index: 40, cost: 1.2, speed: null, provider: "Acme" });
  const mate = model("Mate", { index: 30, cost: 1, speed: null, provider: "Acme" });
  expect(factFor(game([...field, lead, mate]), lead)).toBe("Lead is Acme’s highest scoring model here, 11th overall.");
  expect(factFor(game([...field, lead]), lead)).toBe("Lead ranks 11th of 11 here on the AA Index.");
});
