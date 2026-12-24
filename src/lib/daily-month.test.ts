import { expect, test } from "bun:test";
import type { ExplorerModel } from "./compare-series";
import {
  MONTH_LABS, MONTH_ROUNDS, buildReleases, middleMonth, missingLabs, monthContext, monthName, monthOf, monthScore, monthTargets, packReleases, releaseName, timelineFor, unpackReleases,
} from "./daily-month";
import { dailyResultText, isMonthPlay, monthStatus, todayShareText } from "./daily-set";
import { REAL_RELEASES } from "./play-releases.fixture";

const real = unpackReleases(REAL_RELEASES.split("\n").map((line) => `${line}||||`).join("\n"));
const days = Array.from({ length: 90 }, (_, index) => 39 + index);

test("a name keeps nothing that would print its date", () => {
  expect(releaseName("GPT-4o (May '24)")).toBe("GPT-4o");
  expect(releaseName("GPT-3.5 Turbo (0613)")).toBe("GPT-3.5 Turbo");
  expect(releaseName("DeepSeek V4.1 Flash 1017")).toBe("DeepSeek V4.1 Flash");
  expect(releaseName("Qwen3 235B A22B 2507 Instruct")).toBe("Qwen3 235B A22B");
  expect(releaseName("Gemini 2.5 Pro Preview (Mar' 25)")).toBe("Gemini 2.5 Pro");
  expect(releaseName("GPT-4o Realtime (Dec '24)")).toBeNull();
  for (const item of real) expect(item.name).not.toMatch(/\b20\d\d\b|['’]\d\d|\b(?:0[1-9]|1[0-2])[0-3]\d\b|\b2[3-6](?:0\d|1[0-2])\b/);
});

const record = (id: string, family: string, overrides: Partial<ExplorerModel> = {}): ExplorerModel => ({
  id, name: family, family, provider: "Meta", reasoning: "unknown", source: "aa", sourceModelId: id, current: true,
  intelligence: null, priceBlended: 1, priceInput: 1, priceOutput: 1, outputSpeed: 50, indexVersion: "5", observedAt: "2026-12-01T00:00:00Z", ...overrides,
});

test("the sizes and variants of one release become one, dated to its first record", () => {
  const records = [
    record("a", "Llama 3.1 Instruct 405B"), record("b", "Llama 3.1 Instruct 8B"), record("c", "Qwen4 35B A3B", { provider: "Alibaba" }),
    record("old", "Codestral", { provider: "Mistral", current: false, intelligence: 20.1 }), record("who", "Somebody 1", { provider: "Unknown Lab" }),
  ];
  const dates = new Map([["a", "2024-07-23"], ["b", "2024-07-23"], ["c", "2026-12-04"], ["old", "2024-05-29"], ["who", "2025-01-01"]]);
  const pool = buildReleases(records, dates, new Map([["a", "/models/llama"]]), "5");
  expect(pool.map((item) => item.name)).toEqual(["Codestral", "Llama 3.1", "Qwen4 35B A3B"]);
  // An Index from an older scale is not shown.
  expect(pool[0].index).toBeNull();
  expect(unpackReleases(packReleases(pool))).toEqual(pool);
});

test("full marks within a month, then a published fall-off", () => {
  expect([0, 1, 2, 3, 6, 12].map(monthScore)).toEqual([1000, 1000, 846, 717, 435, 160]);
});

test("the day deals five releases, the same for everyone, spread along the timeline", () => {
  for (const day of days) {
    const five = monthTargets(real, day);
    expect(five).toHaveLength(MONTH_ROUNDS);
    expect(new Set(five.map((item) => item.key)).size).toBe(MONTH_ROUNDS);
    const months = five.map((item) => monthOf(item.date));
    expect(Math.max(...months) - Math.min(...months)).toBeGreaterThanOrEqual(12);
  }
  expect(monthTargets([...real].reverse(), 39)).toEqual(monthTargets(real, 39));
  expect(monthTargets(real, 40)).not.toEqual(monthTargets(real, 39));
  expect(monthTargets(real, -1)).toEqual([]);
});

test("a release another game dates for the player is not asked", () => {
  const first = monthTargets(real, 39)[0];
  expect(monthTargets(real, 39, [first.name]).map((item) => item.key)).not.toContain(first.key);
});

test("a player who reasons about the date beats one who always picks the middle", () => {
  const span = timelineFor(real);
  const average = (guess: (month: number, index: number) => number) => {
    const scores = days.flatMap((day) => monthTargets(real, day).map((item, index) => {
      const month = monthOf(item.date);
      return monthScore(Math.abs(Math.min(span.last, Math.max(span.first, guess(month, index))) - month));
    }));
    return scores.reduce((sum, score) => sum + score, 0) / scores.length;
  };
  const middle = average(() => middleMonth(span));
  expect(middle).toBeGreaterThan(280);
  expect(middle).toBeLessThan(420);
  // Four months out, in either direction.
  expect(average((month, index) => month + (index % 2 ? 4 : -4))).toBeGreaterThan(middle + 200);
});

test("the reveal places the release in its lab's line and its month", () => {
  const opus = real.find((item) => item.name === "Claude 3 Opus")!;
  const context = monthContext(real, opus);
  expect(context.before).toBe("Claude 2.1 came 4 months before");
  expect(context.after).toBe("Claude 3.5 Sonnet came 3 months after");
  expect(context.same.length).toBeGreaterThan(0);
  expect(context.same.every((item) => item.lab !== "Anthropic" && monthOf(item.date) === monthOf(opus.date))).toBe(true);
  expect(monthName(monthOf(opus.date))).toBe("March 2024");
});

test("the result is shapes and a total, never a name", () => {
  const status = monthStatus({ keys: ["a", "b", "c", "d", "e"], picks: [1, 2, 3, 4, 5], scores: [1000, 846, 435, 160, 1000] });
  expect(status).toMatchObject({ state: "done", score: "3,441", marks: ["bull", "hit", "near", "miss", "bull"] });
  expect(dailyResultText("month", 39, status, "u")).toBe("AI Stats daily #40 · Guess the month · 3,441/5,000\n◆■▣□◆\nu");
  expect(todayShareText(39, { month: status }, "u")).toBe("AI Stats #40\n◆■▣□◆ Guess the month 3,441/5,000\nu");
});

test("stored progress is validated before it is trusted", () => {
  expect(isMonthPlay({ keys: ["a"], picks: [], scores: [] })).toBe(true);
  expect(isMonthPlay({ keys: ["a"], picks: [24300], scores: [] })).toBe(false);
  expect(isMonthPlay({ keys: [], picks: [], scores: [] })).toBe(false);
  expect(isMonthPlay(null)).toBe(false);
});

const poolOf = (rows: Array<[string, string, string]>, elsewhere: Array<{ name: string; date: string }> = []) =>
  buildReleases(rows.map(([name, provider], index) => record(String(index), name, { provider })), new Map(rows.map(([, , date], index) => [String(index), date])), new Map(), "5", elsewhere)
    .map((item) => `${item.name} ${item.date}`);

test("a preview and a final version from different months are no fair question", () => {
  expect(poolOf([["o1-preview", "OpenAI", "2024-09-12"], ["o1", "OpenAI", "2024-12-05"]])).toEqual([]);
  // The same month either way: it can be asked.
  expect(poolOf([["Mistral Large 4 Preview", "Mistral", "2026-10-06"], ["Mistral Large 4", "Mistral", "2026-10-29"]])).toEqual(["Mistral Large 4 2026-10-29"]);
  // Only a preview was ever recorded, and the name says so.
  expect(poolOf([["Gemini 3 Flash Preview", "Google", "2025-12-17"]])).toEqual(["Gemini 3 Flash Preview 2025-12-17"]);
  expect(poolOf([["Gemini 2.0 Pro Experimental (Feb '25)", "Google", "2025-02-05"]])).toEqual(["Gemini 2.0 Pro Experimental 2025-02-05"]);
  expect(poolOf([["Grok 3 Reasoning Beta", "SpaceXAI", "2025-02-19"]])).toEqual(["Grok 3 Beta 2025-02-19"]);
});

test("a release another publisher dates well before is left out; a few days across a month end is not a dispute", () => {
  expect(poolOf([["Grok 4.20 0309", "SpaceXAI", "2026-03-10"]], [{ name: "Grok 4.20", date: "2026-02-17" }])).toEqual([]);
  expect(poolOf([["Claude 3 Opus", "Anthropic", "2024-03-04"]], [{ name: "Claude 3 Opus", date: "2024-02-29" }])).toEqual(["Claude 3 Opus 2024-03-04"]);
  expect(poolOf([["Grok 2 (Dec '24)", "SpaceXAI", "2024-12-12"]])).toEqual([]);
});

test("a lab keeps its models when the source respells its name, and a lab with none is reported", () => {
  expect(poolOf([["GLM-5", "Z AI", "2026-02-11"]])).toHaveLength(1);
  expect(poolOf([["GLM-5", "Z.ai", "2026-02-11"]])).toHaveLength(1);
  expect(missingLabs(real)).toEqual([]);
  expect(missingLabs(real.filter((item) => item.lab !== "Kimi"))).toEqual(["Kimi"]);
  expect(MONTH_LABS).toContain("Z.ai");
});
