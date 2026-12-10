import { expect, test } from "bun:test";
import { dailyPick, placementScore as placementScoreAt, utcDayIndex, type GameCandidate } from "./daily-game";
import { correctAnswer, gapBetween } from "./higher-lower";
import { realCandidates } from "./play-pool.fixture";
import {
  ARCHIVE_DAYS, PAIR_COUNT, PLACE_ROUNDS, archiveDays, dailyPairs, dailyResultText, isPairsPlay, isPlacePlay, nameStatus,
  pairsStatus, placeStatus, placeTargets, todayShareText, type PairsPlay,
  dotMoment, easiestFirst, emptyPairsStats, emptyPlaceStats, fromSingleShot, totalMoment, placementMoment, recordPairsDay, recordPlaceDay,
} from "./daily-set";

const candidate = (index: number): GameCandidate => ({
  key: `m${index}`, family: `Model ${index}`, name: `Model ${index}`, provider: "Lab", index: 17 + Math.floor((index * 48) / 59),
  cost: Number((0.05 * 1.11 ** ((index * 37) % 60)).toFixed(4)), blendedPrice: 2, speed: 100, release: "2026-06-15", reasoningLevels: 3, path: null, pointId: `p${index}`,
});
const pool = Array.from({ length: 60 }, (_, index) => candidate(index));
const byKey = new Map(pool.map((model) => [model.key, model]));
const days = Array.from({ length: 200 }, (_, day) => day);

test("a day deals the same ten pairs to everyone, whatever order the pool arrives in", () => {
  expect(dailyPairs(pool, 38)).toHaveLength(PAIR_COUNT);
  expect(dailyPairs([...pool].reverse(), 38)).toEqual(dailyPairs(pool, 38));
  expect(dailyPairs(pool, 39)).not.toEqual(dailyPairs(pool, 38));
  expect(dailyPairs(pool, -1)).toEqual([]);
  expect(dailyPairs([], 3)).toEqual([]);
});

test("the ten pairs ramp: far apart first, close at the end, and no model twice", () => {
  const gaps = Array.from({ length: PAIR_COUNT }, () => [] as number[]);
  for (const day of days) {
    const pairs = dailyPairs(pool, day);
    expect(pairs).toHaveLength(PAIR_COUNT);
    expect(new Set(pairs.flatMap((pair) => [pair.left, pair.right])).size).toBe(PAIR_COUNT * 2);
    pairs.forEach((pair, index) => {
      const left = byKey.get(pair.left)!, right = byKey.get(pair.right)!;
      expect(gapBetween(left, right, pair.question)).toBeGreaterThan(pair.question === "index" ? 0 : 1);
      if (pair.question === "index") gaps[index].push(gapBetween(left, right, "index"));
    });
  }
  const average = (index: number) => gaps[index].reduce((sum, gap) => sum + gap, 0) / gaps[index].length;
  expect(average(0)).toBeGreaterThanOrEqual(14);
  expect(average(5)).toBeLessThan(average(1));
  expect(average(9)).toBeLessThan(4);
});

test("neither answer is the safe call across the daily pairs", () => {
  const answers = days.flatMap((day) => dailyPairs(pool, day).map((pair) => correctAnswer(byKey.get(pair.left)!, byKey.get(pair.right)!, pair.question)));
  const higher = answers.filter((answer) => answer === "higher").length / answers.length;
  expect(higher).toBeGreaterThan(0.4);
  expect(higher).toBeLessThan(0.6);
});

test("a model that is an answer elsewhere today never shows its values in the pairs", () => {
  for (const day of days.slice(0, 40)) {
    const name = dailyPick(pool, day, "guess")!.key;
    const places = placeTargets(pool, day, [name]).map((item) => item.key);
    const shown = dailyPairs(pool, day, [name, ...places]).flatMap((pair) => [pair.left, pair.right]);
    for (const key of [name, ...places]) expect(shown).not.toContain(key);
  }
});

test("five releases a day, the first matching the old single pick, never the Name the dot answer", () => {
  let repeats = 0;
  for (const day of days) {
    const name = dailyPick(pool, day, "guess")!.key;
    const keys = placeTargets(pool, day, [name]).map((item) => item.key);
    expect(keys).toHaveLength(PLACE_ROUNDS);
    expect(new Set(keys).size).toBe(PLACE_ROUNDS);
    expect(keys).not.toContain(name);
    const old = dailyPick(pool, day, "place")!.key;
    if (old !== name) expect(keys[0]).toBe(old);
    if (day) repeats += keys.slice(1).filter((key) => placeTargets(pool, day - 1).some((item) => item.key === key)).length;
  }
  // The four extra releases rest for three days, bar the odd overlap with the first slot.
  expect(repeats / days.length).toBeLessThan(0.6);
  expect(placeTargets([], 3)).toEqual([]);
  expect(placeTargets(pool.slice(0, 3), 3)).toHaveLength(3);
});

test("the archive is the last fourteen days, never before the first puzzle", () => {
  expect(archiveDays(38)).toHaveLength(ARCHIVE_DAYS);
  expect(archiveDays(38)[0]).toBe(37);
  expect(archiveDays(38).at(-1)).toBe(24);
  expect(archiveDays(2)).toEqual([1, 0]);
  expect(archiveDays(0)).toEqual([]);
  expect(utcDayIndex(new Date("2026-12-09T10:00:00Z"))).toBe(38);
});

const pairs = dailyPairs(pool, 38);
const played = (marks: PairsPlay["marks"]): PairsPlay => ({ pairs, marks, picks: marks.map(() => "higher") });

test("each daily reports new, playing or done with a square per step", () => {
  expect(pairsStatus(null)).toMatchObject({ state: "new", score: "" });
  expect(pairsStatus(null).marks).toHaveLength(10);
  expect(pairsStatus(played(["hit", "miss"]))).toMatchObject({ state: "playing", score: "2 of 10" });
  expect(pairsStatus(played(["hit", "miss", "hit", "hit", "hit", "hit", "miss", "hit", "hit", "miss"]))).toMatchObject({ state: "done", score: "7/10" });
  expect(nameStatus(["miss", "near", "hit"], 6)).toMatchObject({ state: "done", score: "3/6" });
  expect(nameStatus(Array(6).fill("miss"), 6).score).toBe("X/6");
  expect(nameStatus(["miss"], 6)).toMatchObject({ state: "playing", score: "1 of 6" });
  const place = { keys: ["a", "b", "c", "d", "e"], picks: [1, 2, 3, 4, 5], scores: [1000, 850, 600, 100, 1000], hinted: [1] };
  expect(placeStatus(place)).toMatchObject({ state: "done", score: "3,550", marks: ["bull", "hit", "near", "miss", "bull"], hints: 1 });
  expect(placeStatus({ ...place, picks: [1], scores: [900] })).toMatchObject({ state: "playing", score: "1 of 5" });
});

test("the share text covers what is finished today and names no model", () => {
  const statuses = {
    pairs: pairsStatus(played(["hit", "miss", "hit", "hit", "hit", "hit", "miss", "hit", "hit", "miss"])),
    name: nameStatus(["miss"], 6),
    place: placeStatus({ keys: ["a", "b", "c", "d", "e"], picks: [1, 2, 3, 4, 5], scores: [1000, 850, 600, 100, 1000], hinted: [1] }),
  };
  expect(todayShareText(38, statuses, "u")).toBe("AI Stats #39\n■□■■■■□■■□ Higher or lower 7/10\n◆■▣□◆ Place the release 3,550/5,000 (1 hint)\nu");
  expect(todayShareText(38, { name: statuses.name }, "u")).toBeNull();
  expect(todayShareText(38, statuses, "u")).not.toContain("Model");
  expect(dailyResultText("pairs", 38, statuses.pairs, "u")).toBe("AI Stats daily #39 · Higher or lower · 7/10\n■□■■■■□■■□\nu");
});

test("stored progress is validated before it is trusted", () => {
  expect(isPairsPlay(played(["hit"]))).toBe(true);
  expect(isPairsPlay({ pairs: [], marks: [], picks: [] })).toBe(false);
  expect(isPairsPlay({ pairs, marks: ["hit"], picks: [] })).toBe(false);
  expect(isPairsPlay(null)).toBe(false);
  expect(isPlacePlay({ keys: ["a"], picks: [4], scores: [10], hinted: [] })).toBe(true);
  expect(isPlacePlay({ keys: ["a"], picks: [4, 5], scores: [10, 20], hinted: [] })).toBe(false);
  expect(isPlacePlay(12.5)).toBe(false);
});

test("a single-shot pick made today becomes round one of five", () => {
  const play = fromSingleShot(["a", "b", "c", "d", "e"], "c", 42, 40, true);
  expect(play).toEqual({ keys: ["c", "a", "b", "d", "e"], picks: [42], scores: [placementScoreAt(2)], hinted: [0] });
  expect(fromSingleShot(["a", "b", "c", "d", "e"], "z", 40, 40, false).keys).toEqual(["z", "a", "b", "c", "d"]);
  expect(isPlacePlay(play)).toBe(true);
});

test("old Place the release numbers carry on, and a day is added once", () => {
  const old = { played: 4, totalError: 20, best: 2, lastDay: 30 };
  const next = recordPlaceDay(old, 38, [1, 3, 0.5, 8, 4], 3900);
  expect(next).toEqual({ played: 9, totalError: 36.5, best: 0.5, lastDay: 38, fullDay: 38, days: 1, bestTotal: 3900 });
  expect(recordPlaceDay(next, 38, [1, 1, 1, 1, 1], 5000)).toBe(next);
  expect(recordPlaceDay(next, 37, [0], 1000)).toBe(next);
  // The single shot already counted today is not counted again.
  const mixed = recordPlaceDay({ played: 5, totalError: 22, best: 2, lastDay: 38 }, 38, [2, 3, 3, 3, 3], 4000);
  expect(mixed).toMatchObject({ played: 9, totalError: 34, best: 2, bestTotal: 4000 });
  expect(recordPlaceDay(emptyPlaceStats(), 1, [3, 4], 1500)).toMatchObject({ played: 2, best: 3 });
});

test("daily pair stats add each day once", () => {
  const first = recordPairsDay(emptyPairsStats(), 38, 7);
  expect(first).toEqual({ played: 1, right: 7, best: 7, lastDay: 38 });
  expect(recordPairsDay(first, 38, 10)).toBe(first);
  expect(recordPairsDay(first, 39, 5)).toEqual({ played: 2, right: 12, best: 7, lastDay: 39 });
});

test("bigger moments get bigger answers", () => {
  expect([1000, 900, 500, 100].map(placementMoment)).toEqual(["large", "medium", "small", "miss"]);
  expect([totalMoment(10, 10), totalMoment(8, 10), totalMoment(3, 10)]).toEqual(["large", "medium", "small"]);
  expect([dotMoment(true, 1), dotMoment(true, 4), dotMoment(false, 6)]).toEqual(["large", "medium", "miss"]);
});

test("the day opens on the release with the most to go on", () => {
  const model = (key: string, provider: string, release: string) => ({ key, provider, release });
  const all = [model("a1", "A", "2026-01-01"), model("a2", "A", "2026-02-01"), model("a3", "A", "2026-03-01"), model("b1", "B", "2026-01-01"), model("b2", "B", "2026-04-01")];
  expect(easiestFirst([all[3], all[4], all[2]], all).map((item) => item.key)).toEqual(["a3", "b2", "b1"]);
});

test("on the real pool no pair is a gap too large to be a decision", () => {
  const byName = new Map(realCandidates.map((model) => [model.key, model]));
  let wide = 0, total = 0;
  for (let day = 0; day < 200; day++) {
    const dealt = dailyPairs(realCandidates, day);
    expect(dealt).toHaveLength(PAIR_COUNT);
    for (const pair of dealt) {
      const gap = gapBetween(byName.get(pair.left)!, byName.get(pair.right)!, pair.question);
      total++;
      if (gap > (pair.question === "index" ? 24 : 40)) wide++;
    }
    // The first pair is an easy one, so a new player learns by playing it.
    expect(gapBetween(byName.get(dealt[0].left)!, byName.get(dealt[0].right)!, dealt[0].question)).toBeGreaterThanOrEqual(12);
  }
  // Only when no closer model is left to ask about.
  expect(wide / total).toBeLessThan(0.01);
});
