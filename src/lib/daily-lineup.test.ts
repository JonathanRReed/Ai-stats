import { expect, test } from "bun:test";
import { hashString, type BlockMark } from "./daily-game";
import {
  clearlyBefore, currentStreak, DAILY_GAP_DAYS, daysBetween, elapsed, endlessCard, gapAt, gapSentence, isHeadline, isLineupRun, judge, lastOff, lineOf, LINEUP_CARDS, lineupDeal,
  lineupFact, livesLeft, longestStreak, newLineupRun, rightGaps, shareOfSpan, tieSentence, tightestCall, verdict,
} from "./daily-lineup";
import { MONTH_LABS, monthOf, unpackReleases, type Release } from "./daily-month";
import { DAILY_IDS, dailyResultText, isLineupPlay, lineupStatus, todayShareText } from "./daily-set";
import { LINEUP_RELEASES } from "./lineup-releases.fixture";

const pool = unpackReleases(LINEUP_RELEASES.split("\n").map((line) => `${line}|`).join("\n"));
const YEAR = Array.from({ length: 365 }, (_, index) => 53 + index);
const year = YEAR.map((day) => lineupDeal(pool, day));

const card = (name: string, date: string, extra: Partial<Release> = {}): Release => ({ key: name.toLowerCase(), name, lab: "Lab", date, index: null, price: null, speed: null, path: null, ...extra });
const chance = (seed: string) => hashString(seed) / 2 ** 32;
const DAY = 86_400_000;

/* The rule --------------------------------------------------------------- */

test("two releases tie in the same month or within 14 days, and not a day further", () => {
  const order = (a: string, b: string) => [clearlyBefore(card("a", a), card("b", b)), clearlyBefore(card("b", b), card("a", a))];
  expect(order("2025-03-01", "2025-03-31")).toEqual([false, false]);
  expect(order("2025-03-25", "2025-04-08")).toEqual([false, false]);
  expect(order("2025-03-25", "2025-04-09")).toEqual([true, false]);
  expect(order("2025-03-25", "2025-03-25")).toEqual([false, false]);
});

test("a tie is right on either side, and only there", () => {
  const line = [card("a", "2025-01-10"), card("b", "2025-03-25"), card("c", "2025-06-01")];
  const played = card("new", "2025-04-02");
  expect(rightGaps(line, played)).toEqual([1, 2]);
  expect([0, 1, 2, 3].map((gap) => judge(line, played, gap))).toEqual([
    { mark: "near", off: -1, home: 2 }, { mark: "hit", off: 0, home: 2 }, { mark: "hit", off: 0, home: 2 }, { mark: "near", off: 1, home: 2 },
  ]);
  expect(judge(line, card("late", "2026-01-01"), 0)).toMatchObject({ mark: "miss", off: -3 });
});

test("a finished game reopened says how far out its last pick was, and nothing it can no longer back", () => {
  const cards = [card("table", "2025-06-01"), card("old", "2024-01-01"), card("new", "2026-03-01")];
  const known = new Map(cards.map((item) => [item.key, item]));
  const saved = { keys: cards.map((item) => item.key), picks: [0, 0], marks: ["hit", "miss"] as BlockMark[] };
  expect(lastOff(known, saved)).toBe(-2);
  expect(lastOff(known, { ...saved, picks: [0, 2], marks: ["hit", "hit"] })).toBe(0);
  expect(lastOff(known, { ...saved, picks: [], marks: [] })).toBeNull();
  // A date changed since: the saved miss would now be one place out.
  expect(lastOff(new Map(known).set("new", card("new", "2024-09-01")), saved)).toBeNull();
  // A card that has left the data.
  expect(lastOff(new Map([...known].filter(([key]) => key !== "old")), saved)).toBeNull();
});

test("a line can never contradict itself, however many ties it holds", () => {
  for (let run = 0; run < 400; run++) {
    // Dates packed into five months, so ties chain into each other.
    const cards = Array.from({ length: 14 }, (_, index) => card(`c${index}`, new Date(Date.UTC(2025, 0, 1) + Math.floor(chance(`${run}:${index}`) * 150) * DAY).toISOString().slice(0, 10)));
    for (const a of cards) for (const b of cards) for (const c of cards) if (clearlyBefore(a, b) && clearlyBefore(b, c)) expect(clearlyBefore(a, c)).toBe(true);
    let line = [cards[0]];
    for (const next of cards.slice(1)) {
      const [first, last] = rightGaps(line, next);
      // There is always a right answer, the true place is one of them, and every right gap agrees with every card on the line.
      expect(first).toBeLessThanOrEqual(last);
      expect(judge(line, next, judge(line, next, 0).home).mark).toBe("hit");
      for (let gap = 0; gap <= line.length; gap++) {
        const agrees = line.slice(0, gap).every((item) => !clearlyBefore(next, item)) && line.slice(gap).every((item) => !clearlyBefore(item, next));
        expect(judge(line, next, gap).mark === "hit").toBe(agrees);
      }
      line = lineOf([...line, next]);
      expect(line.map((item) => item.date)).toEqual(line.map((item) => item.date).sort());
    }
  }
});

/* The deal --------------------------------------------------------------- */

test("a day deals the same nine cards to everyone, whatever order the pool arrives in", () => {
  expect(year[0]).toHaveLength(LINEUP_CARDS + 1);
  expect(lineupDeal([...pool].reverse(), YEAR[0])).toEqual(year[0]);
  expect(year[1]).not.toEqual(year[0]);
  expect(lineupDeal(pool, -1)).toEqual([]);
  expect(lineupDeal([], 5)).toEqual([]);
});

test("every daily line for a year keeps its cards at least a month apart, with one right gap each", () => {
  for (const dealt of year) {
    expect(dealt).toHaveLength(LINEUP_CARDS + 1);
    const line = lineOf(dealt);
    line.slice(1).forEach((item, index) => {
      expect(daysBetween(line[index].date, item.date)).toBeGreaterThanOrEqual(DAILY_GAP_DAYS);
      expect(clearlyBefore(line[index], item)).toBe(true);
    });
    dealt.slice(1).forEach((item, step) => { const [first, last] = rightGaps(lineOf(dealt.slice(0, step + 1)), item); expect(first).toBe(last); });
  }
});

test("a day is never one lab or one season, opens on names people know and leaves out cut-down models", () => {
  for (const dealt of year) {
    const most = (values: Array<string | number>) => Math.max(...values.map((value) => values.filter((other) => other === value).length));
    expect(most(dealt.map((item) => item.lab))).toBeLessThanOrEqual(2);
    expect(most(dealt.map((item) => Math.floor(monthOf(item.date) / 3)))).toBeLessThanOrEqual(2);
    expect(daysBetween(lineOf(dealt)[0].date, lineOf(dealt).at(-1)!.date)).toBeGreaterThan(540);
    for (const opening of dealt.slice(0, 3)) expect(MONTH_LABS.slice(0, 6)).toContain(opening.lab);
    expect(dealt.every(isHeadline)).toBe(true);
  }
  // A release rests for three days after it has been dealt.
  for (let index = 1; index < year.length; index++) {
    const lately = new Set(year.slice(Math.max(0, index - 3), index).flat().map((item) => item.key));
    expect(year[index].filter((item) => lately.has(item.key)).length).toBeLessThanOrEqual(1);
  }
});

test("a release another of today's games asks about is not dealt", () => {
  const named = year[0].slice(0, 3).map((item) => item.name);
  const dealt = lineupDeal(pool, YEAR[0], named).map((item) => item.name);
  expect(dealt).toHaveLength(LINEUP_CARDS + 1);
  for (const name of named) expect(dealt).not.toContain(name);
});

test("the gaps close as the line grows: two friendly cards first, tense ones last", () => {
  const room = Array.from({ length: LINEUP_CARDS }, (_, step) =>
    year.reduce((sum, dealt) => sum + Math.min(...dealt.slice(0, step + 1).map((item) => Math.abs(daysBetween(item.date, dealt[step + 1].date)))), 0) / year.length / 30.44);
  expect(room[0]).toBeGreaterThan(11);
  expect(room[1]).toBeGreaterThan(8);
  expect(room[6]).toBeLessThan(3.5);
  expect(room[7]).toBeLessThan(2.5);
});

/* Fairness --------------------------------------------------------------- */

type Player = (line: Release[], next: Release, seed: string) => number;
const dayOf = (item: Release) => Date.parse(item.date) / DAY;
const gapFor = (line: Release[], day: number) => line.filter((item) => dayOf(item) < day).length;
/** Knows each date to within about `months`: a normal error of that size. */
const knows = (months: number): Player => (line, next, seed) =>
  gapFor(line, dayOf(next) + Math.sqrt(-2 * Math.log(chance(`${seed}a`) || 1e-9)) * Math.cos(2 * Math.PI * chance(`${seed}b`)) * months * 30.44);
/** Orders by the price on the card. One with no price goes in the middle. */
const byPrice = (cheaperIsNewer: boolean): Player => (line, next) => {
  if (next.price === null) return Math.floor(line.length / 2);
  return line.filter((item) => item.price !== null && (cheaperIsNewer ? item.price > next.price! : item.price < next.price!)).length;
};
const PLAYERS: Record<string, Player> = {
  random: (line, _next, seed) => Math.floor(chance(seed) * (line.length + 1)),
  first: () => 0, last: (line) => line.length, middle: (line) => Math.floor(line.length / 2),
  "cheaper is newer": byPrice(true), "dearer is newer": byPrice(false),
  "within 8 months": knows(8), "within 4 months": knows(4), "within 2 months": knows(2), perfect: (line, next) => gapFor(line, dayOf(next)),
};
/** The share of days on which each card was placed right. */
const hitRates = (player: Player, name: string): number[] => {
  const hits = Array<number>(LINEUP_CARDS).fill(0);
  year.forEach((dealt, day) => dealt.slice(1).forEach((next, step) => {
    const line = lineOf(dealt.slice(0, step + 1));
    if (judge(line, next, player(line, next, `${name}:${day}:${step}`)).mark === "hit") hits[step]++;
  }));
  return hits.map((count) => count / year.length);
};
const rates = Object.fromEntries(Object.entries(PLAYERS).map(([name, player]) => [name, hitRates(player, name)]));
const score = Object.fromEntries(Object.entries(rates).map(([name, list]) => [name, list.reduce((sum, rate) => sum + rate, 0)]));
if (process.env.SCORES) for (const [name, list] of Object.entries(rates)) console.log(name.padEnd(17), score[name].toFixed(2), list.map((rate) => rate.toFixed(2)).join(" "));

test("over a year, knowing the dates beats every way of playing without them", () => {
  expect(score.perfect).toBe(LINEUP_CARDS);
  expect(score["within 4 months"]).toBeGreaterThan(6);
  expect(score["within 2 months"]).toBeGreaterThan(score["within 4 months"]);
  // Even a hazy idea of the dates is worth twice as much as any trick.
  for (const trick of ["random", "first", "last", "middle", "cheaper is newer", "dearer is newer"]) {
    expect(score[trick]).toBeLessThan(2.5);
    expect(score["within 8 months"]).toBeGreaterThan(score[trick] * 1.9);
    expect(score["within 4 months"]).toBeGreaterThan(score[trick] * 2.5);
  }
});

test("the first two cards are friendly to a player with some idea, and the last is close to a toss", () => {
  const some = rates["within 4 months"];
  expect(Math.min(some[0], some[1])).toBeGreaterThan(0.95);
  expect(some[7]).toBeGreaterThan(0.4);
  expect(some[7]).toBeLessThan(0.65);
});

/* Endless ---------------------------------------------------------------- */

const playEndless = (seed: number, player: Player): { marks: BlockMark[]; dealt: Release[] } => {
  const marks: BlockMark[] = [];
  let line = [endlessCard(pool, seed, [])!];
  const dealt = [...line];
  while (livesLeft(marks) > 0 && marks.length < 60) {
    const next = endlessCard(pool, seed, line, dealt.at(-1));
    if (!next) break;
    marks.push(judge(line, next, player(line, next, `endless:${seed}:${marks.length}`)).mark);
    dealt.push(next);
    line = lineOf([...line, next]);
  }
  return { marks, dealt };
};

test("an endless run never repeats a card, rarely deals a tie, and rewards knowing the dates", () => {
  const middle = (name: string) => Array.from({ length: 41 }, (_, seed) => playEndless(seed, PLAYERS[name]).marks.filter((mark) => mark === "hit").length).sort((a, b) => a - b)[20];
  expect(middle("within 4 months")).toBeGreaterThanOrEqual(7);
  expect(middle("within 2 months")).toBeGreaterThan(middle("within 4 months"));
  expect(middle("random")).toBeLessThanOrEqual(3);
  const { dealt } = playEndless(7, PLAYERS.perfect);
  expect(dealt).toHaveLength(61);
  expect(new Set(dealt.map((item) => item.key)).size).toBe(dealt.length);
  const ties = dealt.slice(1, 16).filter((item, index) => tieSentence(dealt.slice(0, index + 1), item));
  expect(ties).toEqual([]);
});

test("three misses end a run; the streak counts from the last one", () => {
  expect(livesLeft([])).toBe(3);
  expect(livesLeft(["hit", "near", "miss"])).toBe(1);
  expect(currentStreak(["hit", "miss", "hit", "hit"])).toBe(2);
  expect(currentStreak(["hit", "hit"])).toBe(2);
  expect(longestStreak(["hit", "hit", "hit", "near", "hit"])).toBe(3);
});

test("a stored run is resumed only when it can be played on", () => {
  const run = newLineupRun(pool, 11)!;
  const known = (key: string) => pool.some((item) => item.key === key);
  expect(isLineupRun(run, known)).toBe(true);
  expect(isLineupRun(JSON.parse(JSON.stringify(run)), known)).toBe(true);
  expect(isLineupRun({ ...run, marks: ["hit"] }, known)).toBe(false);
  expect(isLineupRun({ ...run, keys: [run.keys[0], "gone"] }, known)).toBe(false);
  expect(isLineupRun({ ...run, keys: [run.keys[0], run.keys[0]] }, known)).toBe(false);
  expect(isLineupRun({ seed: 1, keys: pool.slice(0, 5).map((item) => item.key), marks: ["miss", "near", "miss"] }, known)).toBe(false);
  for (const bad of [null, "", 4, {}]) expect(isLineupRun(bad, known)).toBe(false);
});

/* The table and its words ------------------------------------------------- */

test("every point along the line belongs to the nearest gap", () => {
  // Three cards in 400px: four places of 100px.
  expect([-50, 0, 99, 100, 250, 399, 900].map((at) => gapAt(at, 400, 3))).toEqual([0, 0, 0, 1, 2, 3, 3]);
  const span = { first: monthOf("2023-02-01"), last: monthOf("2026-12-01") };
  expect(shareOfSpan("2023-02-01", span)).toBe(0);
  expect(shareOfSpan("2026-12-31", span)).toBeLessThan(1);
  expect(shareOfSpan("2020-01-01", span)).toBe(0);
});

test("the note says how far out, what stands either side, and only numbers both releases have", () => {
  expect([0, -1, 3].map((off) => verdict({ off }))).toEqual(["Right.", "One place too early.", "3 places too late."]);
  expect([0, 1, 13, 35, 200].map(elapsed)).toEqual(["0 days", "1 day", "13 days", "5 weeks", "7 months"]);
  const a = card("Ay", "2025-01-01", { price: 2, index: 30 }), b = card("Bee", "2025-03-01", { price: 4 }), c = card("Cee", "2025-04-05", { price: 1, index: 41 });
  expect(gapSentence([a, b, c], b)).toBe("Bee came out 8 weeks after Ay and 5 weeks before Cee.");
  expect(gapSentence([a, b], a)).toBe("Ay came out 8 weeks before Bee.");
  const format = { index: String, price: (value: number) => `$${value}` };
  expect(lineupFact([a, b, c], a, format)).toBeNull();
  expect(lineupFact([a, b, c], b, format)).toBe("Lab had Ay out 8 weeks before. It lists at $2 per 1M tokens, this one at $4.");
  expect(lineupFact([a, c], c, format)).toBe("Lab had Ay out 3 months before. Its Index is 30, this one’s is 41.");
  expect(lineupFact([a, { ...c, price: null, index: null }], c, format)).toContain("Index");
  expect(lineupFact([{ ...a, price: null, index: null }, c], c, format)).toBe("Lab had Ay out 3 months before.");
});

test("a tie is named on screen, and a clear order is not", () => {
  const a = card("Ay", "2025-03-25"), b = card("Bee", "2025-04-02"), c = card("Cee", "2025-04-30"), d = card("Dee", "2025-08-01");
  expect(tieSentence([a, b], b)).toBe("Bee and Ay came out 8 days apart, so either order is right.");
  expect(tieSentence([b, c], c)).toBe("Cee and Bee came out in the same month, so either order is right.");
  expect(tieSentence([a, card("Eff", a.date)], a)).toBe("Ay and Eff came out the same day, so either order is right.");
  expect(tieSentence([a, b, d], d)).toBeNull();
});

test("the tightest call is the closest card placed right", () => {
  const dealt = [card("a", "2025-01-01"), card("b", "2025-06-01"), card("c", "2025-07-05"), card("d", "2025-02-05")];
  expect(tightestCall(dealt, ["hit", "miss", "hit"])).toMatchObject({ card: { name: "d" }, neighbour: { name: "a" }, days: 35 });
  expect(tightestCall(dealt, ["miss", "miss", "near"])).toBeNull();
});

/* The day's record -------------------------------------------------------- */

test("the result is squares and a count, never a name", () => {
  const play = { keys: year[0].map((item) => item.key), picks: [0, 0, 1, 2, 3, 4, 5, 6], marks: ["hit", "hit", "near", "hit", "miss", "hit", "hit", "hit"] as BlockMark[] };
  expect(lineupStatus(null)).toMatchObject({ state: "new", score: "" });
  expect(lineupStatus({ ...play, picks: [0, 0], marks: ["hit", "near"] })).toMatchObject({ state: "playing", score: "2 of 8" });
  const status = lineupStatus(play);
  expect(status).toMatchObject({ state: "done", score: "6/8" });
  expect(dailyResultText("lineup", 53, status, "u")).toBe("AI Stats daily #54 · Line up · 6/8\n■■▣■□■■■\nu");
  expect(todayShareText(53, { lineup: status }, "u")).toBe("AI Stats #54\n■■▣■□■■■ Line up 6/8\nu");
  expect(DAILY_IDS).toContain("lineup");
});

test("stored progress is validated before it is trusted", () => {
  const keys = year[0].map((item) => item.key);
  expect(isLineupPlay({ keys, picks: [], marks: [] })).toBe(true);
  expect(isLineupPlay({ keys, picks: [1, 2], marks: ["hit", "miss"] })).toBe(true);
  // A gap that did not exist yet, a missing mark, an unknown mark, more answers than cards.
  expect(isLineupPlay({ keys, picks: [2], marks: ["hit"] })).toBe(false);
  expect(isLineupPlay({ keys, picks: [1], marks: [] })).toBe(false);
  expect(isLineupPlay({ keys, picks: [1], marks: ["bull"] })).toBe(false);
  expect(isLineupPlay({ keys: ["a", "b"], picks: [0, 0], marks: ["hit", "hit"] })).toBe(false);
  expect(isLineupPlay({ keys: ["a"], picks: [], marks: [] })).toBe(false);
  expect(isLineupPlay(null)).toBe(false);
});
