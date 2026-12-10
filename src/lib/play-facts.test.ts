import { expect, test } from "bun:test";
import type { GameCandidate } from "./daily-game";
import { factFor } from "./play-facts";

const model = (family: string, over: Partial<GameCandidate>): GameCandidate => ({
  key: family, family, name: family, provider: "Lab", index: 40, cost: 1, blendedPrice: 2, speed: 100, release: null, reasoningLevels: 1, path: null, pointId: family, ...over,
});

test("the fact is the most striking comparison the pool supports", () => {
  const top = model("Top", { index: 60, cost: 10 });
  const value = model("Value", { index: 50, cost: 0.5 });
  const pricey = model("Pricey", { index: 45, cost: 3 });
  const floor = model("Floor", { index: 20, cost: 0.1 });
  const pool = [top, value, pricey, floor];
  expect(factFor(pool, top, "task-cost")).toBe("Top has the highest Index of the 4 models here.");
  expect(factFor(pool, pricey, "task-cost")).toBe("Value scores as high as Pricey and costs 6 times less a task.");
  expect(factFor(pool, value, "task-cost")).toBe("Nothing here scores as high as Value for less a task.");
  expect(factFor(pool, floor, "blended-price")).toBe("Nothing here scores as high as Floor for less per 1M tokens.");
});

test("with no cheaper rival to name, speed, then lab, then rank", () => {
  const field = Array.from({ length: 10 }, (_, index) => model(`M${index}`, { index: 50, cost: 1, speed: 100 + index, provider: "Other" }));
  const quick = model("Quick", { index: 40, cost: 1.2, speed: 900 });
  expect(factFor([...field, quick], quick, "task-cost")).toBe("Quick writes 900 tokens a second, faster than 100% of the models here.");
  const lead = model("Lead", { index: 40, cost: 1.2, speed: null, provider: "Acme" });
  const mate = model("Mate", { index: 30, cost: 1, speed: null, provider: "Acme" });
  expect(factFor([...field, lead, mate], lead, "task-cost")).toBe("Lead is Acme’s highest scoring model here, 11th overall.");
  expect(factFor([...field, lead], lead, "task-cost")).toBe("Lead ranks 11th of 11 here on the AA Index.");
});
