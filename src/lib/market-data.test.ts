import { expect, test } from "bun:test";
import {
  axisScale, buildLatencySpeed, buildRoutePrices, buildUsageScore, logAxis, recentUsage, usageTotals, type MarketRecord,
} from "./market-data";
import { otherListPrice } from "../components/market/route-gap";
import type { UsageSnapshot } from "./openrouter-usage";

const record = (id: string, name: string, options: { index?: number | null; openRouterId?: string | null; answer?: number | null; firstToken?: number | null; speed?: number | null } = {}): MarketRecord => ({
  id, name, provider: "Lab", path: `/models/${id}`, aaSlug: id, lastSeen: "2026-11-18T13:00:00Z",
  aaEvidenceNote: "AA Index v5. Speed and latency use the AA API default, 10,000 input tokens.",
  indexes: [{ key: "aa_intelligence_index", label: "", value: options.index ?? null, unit: "points", source: "Artificial Analysis" }],
  speed: [
    { key: "median_output_tokens_per_second", label: "", value: options.speed ?? null, unit: "tokens per second", source: "Artificial Analysis" },
    { key: "median_time_to_first_token_seconds", label: "", value: options.firstToken ?? null, unit: "seconds", source: "Artificial Analysis" },
    { key: "median_time_to_first_answer_token", label: "", value: options.answer ?? null, unit: "seconds", source: "Artificial Analysis" },
  ],
  catalog: { openRouterId: options.openRouterId ?? null },
});

const snapshot = (rows: [string, string, string][]): UsageSnapshot => ({
  schemaVersion: 1, asOf: "2026-10-30T13:39:39Z", startDate: "2026-10-28", endDate: "2026-10-29", period: "day", filters: {}, estimated: false,
  rows: rows.map(([date, modelPermaslug, totalTokens]) => ({ date, modelPermaslug, totalTokens })), missingDays: [],
  sourceUrl: "https://openrouter.ai/rankings", licenseUrl: "https://creativecommons.org/licenses/by/4.0/",
});

test("usage totals sum each model's daily buckets and ignore the aggregate bucket", () => {
  const totals = usageTotals(snapshot([["2026-10-28", "a/x-2026", "100"], ["2026-10-29", "a/x-2026", "50"], ["2026-10-29", "other", "999"]]));
  expect(totals.get("a/x-2026")).toEqual({ permaslug: "a/x-2026", tokens: 150, daysListed: 2 });
  expect(totals.has("other")).toBe(false);
});

test("usage joins only through the reviewed OpenRouter id and that model's own permaslug", () => {
  const records = [
    record("bound", "Bound Model", { index: 50, openRouterId: "a/bound" }),
    record("direct", "Direct Model", { index: 40, openRouterId: "a/direct" }),
    // Same name as a usage key, but no reviewed binding: never matched by name.
    record("unbound", "x-2026", { index: 45 }),
    record("quiet", "Quiet Model", { index: 30, openRouterId: "a/quiet" }),
    record("unscored", "Unscored", { openRouterId: "a/bound" }),
  ];
  const usage = snapshot([["2026-10-28", "a/bound-20260101", "100"], ["2026-10-28", "a/direct", "10"], ["2026-10-28", "a/x-2026", "5"]]);
  const result = buildUsageScore(records, usage, [{ openrouter_id: "a/bound", canonical_slug: "a/bound-20260101" }, { openrouter_id: "a/quiet", canonical_slug: "a/quiet-2026" }]);
  expect(result.points.map((point) => [point.id, point.permaslug, point.tokens])).toEqual([["bound", "a/bound-20260101", 100], ["direct", "a/direct", 10]]);
  expect(result.scoredModels).toBe(4);
  expect(result.excluded).toEqual({ "no-openrouter-binding": 1, "not-in-usage-dataset": 1 });
  expect(result.window).toEqual({ startDate: "2026-10-28", endDate: "2026-10-29", asOf: "2026-10-30T13:39:39Z", missingDays: 0 });
});

test("a model has one point at its best level below Max, joined through the reviewed list, with its free route added", () => {
  const records = [
    record("opus-low", "Opus 9 (Low)", { index: 40 }), record("opus-max", "Opus 9 (Max, Default Fallback)", { index: 60 }),
    record("opus-mini", "Opus 9 Mini", { index: 20 }),
  ];
  const usage = snapshot([["2026-10-28", "a/opus-9-2026", "100"], ["2026-10-29", "a/opus-9-2026:free", "7"], ["2026-10-28", "a/opus-9-mini", "5"]]);
  const result = buildUsageScore(records, usage, [{ openrouter_id: "a/opus-9", canonical_slug: "a/opus-9-2026" }], { "Opus 9": "a/opus-9" });
  expect(result.points.map((point) => [point.id, point.name, point.intelligenceIndex, point.tokens])).toEqual([["opus-low", "Opus 9", 40, 107]]);
  expect(result.points[0].levels.map((level) => [level.path, level.index, level.level])).toEqual([["/models/opus-max", 60, "max s"], ["/models/opus-low", 40, "low"]]);
  expect(result.excluded["no-openrouter-binding"]).toBe(1);
});

test("two levels with the same Index place the model at the cheaper one, or the lower one when no cost is recorded", () => {
  const records = [record("astra-persistent", "Astra 9 (Persistent)", { index: 61 }), record("astra", "Astra 9 (Max)", { index: 61 })];
  const result = buildUsageScore(records, snapshot([["2026-10-28", "a/astra-9", "5"]]), [], { "Astra 9": "a/astra-9" });
  expect(result.points.map((point) => point.id)).toEqual(["astra"]);
  const priced = buildUsageScore(records, snapshot([["2026-10-28", "a/astra-9", "5"]]), [], { "Astra 9": "a/astra-9" }, new Map([["astra-persistent", 5], ["astra", 9]]));
  expect(priced.points.map((point) => point.id)).toEqual(["astra-persistent"]);
});

test("recent usage keeps whole days, the last one included", () => {
  const usage = { ...snapshot([["2026-10-20", "a/x", "1"], ["2026-10-23", "a/x", "2"], ["2026-10-29", "a/x", "4"]]), startDate: "2026-10-01", missingDays: ["2026-10-02", "2026-10-25"] };
  const week = recentUsage(usage, 7);
  expect([week.startDate, week.rows.map((row) => row.date), week.missingDays]).toEqual(["2026-10-23", ["2026-10-23", "2026-10-29"], ["2026-10-25"]]);
  expect(recentUsage(usage, 90)).toBe(usage);
});

test("with no usage snapshot every bound model is left out and nothing is invented", () => {
  const result = buildUsageScore([record("bound", "Bound", { index: 50, openRouterId: "a/bound" })], null, []);
  expect(result.points).toEqual([]);
  expect(result.window).toBeNull();
  expect(result.excluded["not-in-usage-dataset"]).toBe(1);
});

test("route rows compare the lab's own route with the cheapest one, biggest saving first", () => {
  const route = (provider: string, input: number, output: number) => ({ provider, quantization: null, input, output });
  const lab = route("Lab", 10, 20);
  const catalog = ["small", "big", "alone", "resold"].map((id) => ({ openrouter_id: `a/${id}`, name: `Lab: ${id}` }));
  const summaries = [
    { openrouter_id: "a/alone", own_route: lab, cheapest_route: lab },
    { openrouter_id: "a/small", own_route: lab, cheapest_route: route("Host", 9, 21), provider_count: 2, fetched_at: "2026-11-18T00:00:00Z" },
    { openrouter_id: "a/big", own_route: lab, cheapest_route: route("Host", 5, 5) },
    { openrouter_id: "a/resold", own_route: null, cheapest_route: route("Host", 1, 1) },
    { openrouter_id: "a/not-in-catalog", own_route: lab, cheapest_route: lab },
  ];
  const result = buildRoutePrices(catalog, summaries, [{ path: "/models/big", catalog: { openRouterId: "a/big" }, lastSeen: "2026-11-18T00:00:00Z",
    pricing: [{ key: "price_1m_input_tokens", value: 15 }, { key: "price_1m_output_tokens", value: 0 }] as never }]);
  expect(result.rows.map((row) => row.openRouterId)).toEqual(["a/big", "a/small", "a/alone"]);
  expect(result.withoutLabRoute).toBe(2);
  expect(result.rows[0]).toMatchObject({ path: "/models/big", provider: "Host", output: { lab: 20, cheapest: 5, gap: 0.75 } });
  // The list price stays beside the lab's price on OpenRouter and never replaces it. A listed zero is no price.
  expect(result.rows[0]).toMatchObject({ input: { lab: 10 }, list: { input: 15, output: null, seenAt: "2026-11-18T00:00:00Z" } });
  expect(result.rows[1].list).toEqual({ input: null, output: null, seenAt: null });
  expect([otherListPrice(15, 10), otherListPrice(0.1, 0.09999999999999999), otherListPrice(null, 10)]).toEqual(["$15.00", null, null]);
  // A route can cost less overall and still ask more for output; that stays visible.
  expect(result.rows[1]).toMatchObject({ path: null, output: { gap: -0.05 }, routeFetchedAt: "2026-11-18T00:00:00Z" });
  expect(result.rows[2].saving).toBe(0);
});

test("the shared log axis gives no position to zero or missing prices", () => {
  const axis = logAxis([0, null, 0.5, 20]);
  expect(axis?.min).toBe(0.1);
  expect(axis?.max).toBe(100);
  expect(axis?.position(0)).toBeNull();
  expect(axis?.position(null)).toBeNull();
  expect(axis?.position(1)).toBeCloseTo(100 / 3);
  expect(logAxis([0, null])).toBeNull();
});

test("latency and speed need both medians; missing values are counted, not zeroed", () => {
  const result = buildLatencySpeed([
    record("slow", "Slow", { answer: 4, firstToken: 0.1, speed: 40 }), record("fast", "Fast", { answer: 0.4, firstToken: 0.4, speed: 200 }),
    record("half", "Half", { answer: 0.5 }), record("thinking", "Thinking", { firstToken: 0.2, speed: 90 }), record("none", "None"),
  ]);
  expect(result.points.map((point) => point.id)).toEqual(["fast", "slow"]);
  expect(result.points.map((point) => point.answerSeconds)).toEqual([0.4, 4]);
  // "Thinking" has only a first token, which may be its reasoning, so it has no wait to plot.
  expect(result.missing).toBe(3);
  expect(result.notes).toHaveLength(1);
});

test("log axis scale places only positive values and ticks at 1-2-5 steps over short spans", () => {
  const scale = axisScale([0.3, 40], true);
  expect(scale.domain).toEqual([0.2, 50]);
  expect(scale.fraction(0.2)).toBeCloseTo(0);
  expect(scale.fraction(50)).toBeCloseTo(1);
  expect(scale.fraction(0)).toBeNull();
  expect(scale.ticks.map((tick) => tick.value)).toEqual([0.2, 0.5, 1, 2, 5, 10, 20, 50]);
  expect(axisScale([0.001, 1000], true).ticks.map((tick) => tick.value)).toEqual([0.001, 0.01, 0.1, 1, 10, 100, 1000]);
});
