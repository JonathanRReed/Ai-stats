import { expect, test } from "bun:test";
import {
  FIRST_COST_ROUND, correctAnswer, firstRound, gapBand, gapBetween, nextRound, parseBest, questionFor, shownCost,
  shownValue, streakResultText, tierFor, challengeLink, challengeSeed, challengeTarget, type PairModel, type Round,
} from "./higher-lower";

/** A spread like the real pool: 60 families, Index 17 to 65 with repeats, cost from cents to dollars. */
const pool: PairModel[] = Array.from({ length: 60 }, (_, index) => ({
  key: `m${index}`,
  index: 17 + Math.floor((index * 48) / 59),
  cost: Number((0.05 * 1.11 ** ((index * 37) % 60)).toFixed(4)),
}));
const byKey = new Map(pool.map((model) => [model.key, model]));

function run(seed: number, length: number): Round[] {
  const rounds = [firstRound(pool, seed)!];
  while (rounds.length < length) rounds.push(nextRound(pool, rounds.at(-1)!, seed)!);
  return rounds;
}
const gap = (round: Round) => gapBetween(byKey.get(round.left)!, byKey.get(round.right)!, round.question);

test("a run is fully decided by its seed, whatever order the pool arrives in", () => {
  expect(run(7, 25)).toEqual(run(7, 25));
  expect(firstRound([...pool].reverse(), 7)).toEqual(firstRound(pool, 7));
  expect(run(7, 10)).not.toEqual(run(8, 10));
});

test("no pair is ever a tie, and the revealed model moves to the left", () => {
  for (let seed = 0; seed < 100; seed++) {
    const rounds = run(seed, 40);
    rounds.forEach((round, index) => {
      expect(round.number).toBe(index + 1);
      expect(round.left).not.toBe(round.right);
      expect(shownValue(byKey.get(round.left)!, round.question)).not.toBe(shownValue(byKey.get(round.right)!, round.question));
      if (index) expect(round.left).toBe(rounds[index - 1].right);
    });
  }
});

test("a model does not come back for a third of the pool", () => {
  const rounds = run(3, 60);
  const rights = rounds.map((round) => round.right);
  for (let index = 1; index < rights.length; index++) {
    expect(rights.slice(Math.max(0, index - 15), index)).not.toContain(rights[index]);
  }
});

test("early pairs are far apart and later pairs close in", () => {
  const average = (from: number, to: number) => {
    const gaps: number[] = [];
    for (let seed = 0; seed < 100; seed++) for (const round of run(seed, to).slice(from - 1)) if (round.question === "index") gaps.push(gap(round));
    return gaps.reduce((sum, value) => sum + value, 0) / gaps.length;
  };
  expect(average(1, 3)).toBeGreaterThanOrEqual(14);
  expect(average(7, 10)).toBeLessThan(11);
  expect(average(18, 24)).toBeLessThan(4);
  expect(tierFor(1)).toBe(0);
  expect(tierFor(4)).toBe(1);
  expect(tierFor(99)).toBe(4);
  expect(gapBand("index", 20)).toEqual([2, 3]);
});

test("the first three rounds ask about the Index, round four asks about cost, and cost never repeats back to back", () => {
  let costRounds = 0;
  for (let seed = 0; seed < 50; seed++) {
    const questions = Array.from({ length: 30 }, (_, index) => questionFor(seed, index + 1));
    expect(questions.slice(0, FIRST_COST_ROUND - 1)).toEqual(["index", "index", "index"]);
    expect(questions[FIRST_COST_ROUND - 1]).toBe("cost");
    questions.forEach((question, index) => { if (index && question === "cost") expect(questions[index - 1]).toBe("index"); });
    costRounds += questions.slice(FIRST_COST_ROUND).filter((question) => question === "cost").length;
  }
  const share = costRounds / (50 * 26);
  expect(share).toBeGreaterThan(0.2);
  expect(share).toBeLessThan(0.45);
});

test("neither answer is the safe call", () => {
  let higher = 0, total = 0;
  for (let seed = 0; seed < 200; seed++) {
    for (const round of run(seed, 12)) {
      if (correctAnswer(byKey.get(round.left)!, byKey.get(round.right)!, round.question) === "higher") higher++;
      total++;
    }
  }
  expect(higher / total).toBeGreaterThan(0.4);
  expect(higher / total).toBeLessThan(0.6);
});

test("costs that print the same are a tie, and a pool with no pair gives no round", () => {
  expect(shownValue({ key: "a", index: 1, cost: 1.001 }, "cost")).toBe(shownValue({ key: "b", index: 1, cost: 1.004 }, "cost"));
  expect(shownCost(0.0562)).toBe("$0.056");
  const flat = [{ key: "a", index: 40, cost: 1 }, { key: "b", index: 40, cost: 2 }];
  expect(firstRound(flat, 1)).toBeNull();
  expect(firstRound([], 1)).toBeNull();
});

test("a tiny pool still plays on", () => {
  const tiny: PairModel[] = [{ key: "a", index: 10, cost: 1 }, { key: "b", index: 20, cost: 2 }];
  let round = firstRound(tiny, 5)!;
  for (let step = 0; step < 6; step++) round = nextRound(tiny, round, 5)!;
  expect(round.number).toBe(7);
});

test("share text shows the streak and never a model name", () => {
  expect(streakResultText(3, "u")).toBe("AI Stats higher or lower · 3 in a row\n■■■□\nu");
  expect(streakResultText(0, "u").split("\n")[1]).toBe("□");
  expect(streakResultText(7, "u", 2).split("\n")[0]).toEndWith("7 in a row · 2 hints");
  expect(streakResultText(25, "u").split("\n")[1]).toBe("■".repeat(20) + "+");
});

test("a stored best streak is read defensively", () => {
  expect(parseBest('{"best":9}')).toBe(9);
  expect(parseBest(null)).toBe(0);
  expect(parseBest("{nope")).toBe(0);
  expect(parseBest('{"best":-2}')).toBe(0);
});

test("a challenge link carries the seed and the run to beat", () => {
  const link = challengeLink("https://example.test/play", 12345);
  expect(link).toBe("https://example.test/play#endless-12345");
  expect(challengeSeed(new URL(link).hash)).toBe(12345);
  expect(run(challengeSeed(new URL(link).hash)!, 8)).toEqual(run(12345, 8));
  for (const bad of ["", "#endless", "#endless-", "#endless-abc", "#endless-99999999999", "#endless-5-", "#endless-5-x", "#name"]) expect(challengeSeed(bad)).toBeNull();
  const scored = new URL(challengeLink("https://example.test/play", 12345, 7)).hash;
  expect(scored).toBe("#endless-12345-7");
  expect(challengeSeed(scored)).toBe(12345);
  expect(challengeTarget(scored)).toBe(7);
  // Links made without a score still deal the same run.
  expect(challengeTarget("#endless-12345")).toBe(0);
});
