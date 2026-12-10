import { expect, test } from "bun:test";
import type { GameCandidate } from "./daily-game";
import { HINTS_MAX, earlierFromLab, hintsEarned, nameShortlist, pairHint } from "./play-hints";

const candidate = (key: string, overrides: Partial<GameCandidate> = {}): GameCandidate => ({
  key, family: key, name: key, provider: "Lab", index: 40, cost: 1, blendedPrice: 2, speed: 100,
  release: "2026-06-15", reasoningLevels: 1, path: null, pointId: key, ...overrides,
});

test("a good run refills the hint wallet, up to the cap", () => {
  expect(hintsEarned(0, 5)).toBe(1);
  expect(hintsEarned(2, 4)).toBe(2);
  expect(hintsEarned(HINTS_MAX, 10)).toBe(HINTS_MAX);
  expect(hintsEarned(1, 0)).toBe(1);
});

test("a pair hint gives the lab's range and the release gap, never the hidden value", () => {
  const shown = candidate("shown", { provider: "Other", release: "2026-06-01" });
  const hidden = candidate("hidden", { index: 51, cost: 7.77, release: "2026-09-01" });
  const pool = [shown, hidden, candidate("a", { index: 30, cost: 0.5 }), candidate("b", { index: 62, cost: 12 })];
  expect(pairHint(pool, shown, hidden, "index")).toEqual(["Other Lab models here score 30 to 62.", "It came out 3 months after shown."]);
  expect(pairHint(pool, shown, hidden, "cost")[0]).toBe("Other Lab models here cost $0.50 to $12.00 a task.");
  expect(pairHint(pool, shown, hidden, "index").join(" ")).not.toContain("51");
  expect(pairHint([shown, hidden, pool[2]], shown, hidden, "index")[0]).toBe("a, also from Lab, scores 30.");
});

test("a pair hint leaves out what is not recorded", () => {
  const shown = candidate("shown", { provider: "Other", release: null });
  const hidden = candidate("hidden", { release: "2026-09-01" });
  expect(pairHint([shown, hidden], shown, hidden, "index")).toEqual([]);
});

test("name hints go from the lab's models to three names that include the answer", () => {
  const mystery = candidate("m", { provider: "A", index: 40, cost: 1 });
  const pool = [mystery, candidate("a2", { provider: "A" }), candidate("a1", { provider: "A" }), candidate("a3", { provider: "A" }),
    candidate("near", { provider: "B", index: 41 }), candidate("far", { provider: "C", index: 10, cost: 20 })];
  expect(nameShortlist(pool, mystery, 0, "s")).toEqual([]);
  expect(nameShortlist(pool, mystery, 1, "s").map((item) => item.key)).toEqual(["a1", "a2", "a3", "m"]);
  expect(nameShortlist(pool, mystery, 1, "s", ["a2"]).map((item) => item.key)).toEqual(["a1", "a3", "m"]);
  const three = nameShortlist(pool, mystery, 2, "s");
  expect(three).toHaveLength(3);
  expect(three).toContain(mystery);
  expect(three.every((item) => item.provider === "A")).toBe(true);
});

test("a lab with no other models is topped up with the nearest dots", () => {
  const mystery = candidate("m", { provider: "Solo" });
  const pool = [mystery, candidate("far", { index: 5, cost: 30 }), candidate("near", { index: 41 }), candidate("mid", { index: 46 })];
  expect(nameShortlist(pool, mystery, 2, "s").map((item) => item.key).sort()).toEqual(["m", "mid", "near"]);
});

test("the placement hint lists only the lab's earlier releases, strongest first", () => {
  const target = candidate("t", { release: "2026-06-01" });
  const pool = [target, candidate("old-weak", { index: 20, release: "2026-01-01" }), candidate("old-strong", { index: 33, release: "2026-03-01" }),
    candidate("newer", { release: "2026-07-01" }), candidate("other", { provider: "B", release: "2026-01-01" }), candidate("undated", { release: null })];
  expect(earlierFromLab(pool, target).map((item) => item.key)).toEqual(["old-strong", "old-weak"]);
});
