import { expect, test } from "bun:test";
import {
  atomFeed, changeCounts, changeWindow, formatRevision, groupByDay, modelChanges, ratingChanges, resultChanges, revisionChanges,
  type ChangeNames, type ModelRecord,
} from "./change-log";
import type { SourceHistory } from "./change-history";
import { historyBehind } from "./change-log-load";

const window = { start: "2026-10-01", end: "2026-10-31" };
const model = (id: string, releaseDate: string | null, firstSeen: string | null, extra: Partial<ModelRecord> = {}): ModelRecord => ({
  id, name: `Model ${id}`, provider: "Lab", path: `/models/${id}`, releaseDate, firstSeen, current: true, index: null, price: null, speed: null, ...extra,
});
const names: ChangeNames = {
  benchmark: (slug) => slug === "gpqa_diamond" ? { name: "GPQA Diamond", path: "/benchmarks/gpqa-diamond" } : null,
  model: (key) => key === "a-1_high" ? { name: "A 1 (high)", lab: "Lab" } : null,
  source: (key) => key === "epoch-ai" ? "Epoch AI" : key,
};
const history = (extra: Partial<SourceHistory>): SourceHistory => ({
  source: "epoch-ai", firstFetchedAt: "2026-09-01T00:00:00Z", lastFetchedAt: "2026-10-31T00:00:00Z", revisions: [], newResults: [], ...extra,
});
const gpqa = { benchmarkSlug: "gpqa_diamond", benchmarkName: "gpqa" };

test("the window covers whole UTC days ending today", () => {
  expect(changeWindow(new Date("2026-11-18T13:00:00Z"), 90)).toEqual({ start: "2026-08-21", end: "2026-11-18" });
});

test("a model appears once: on its release date, else on its first observation", () => {
  const changes = modelChanges([
    model("released", "2026-10-05", "2026-10-07T21:00:00Z"),
    model("old-added", "2025-01-01", "2026-10-09T21:00:00Z"),
    model("undated-added", null, "2026-10-10T21:00:00Z"),
    model("baseline", "2025-01-01", "2026-10-02T09:00:00Z"),
    model("outside", "2026-09-01", "2026-09-02T00:00:00Z"),
    model("late", "2026-09-30", "2026-10-03T00:00:00Z"),
    model("replaced", "2026-10-05", "2026-10-07T21:00:00Z", { current: false }),
  ], window, "2026-10-02");
  expect(changes.map((item) => [item.id, item.date]).sort()).toEqual([
    ["model-added:late", "2026-10-03"], ["model-added:old-added", "2026-10-09"], ["model-added:undated-added", "2026-10-10"], ["model-release:released", "2026-10-05"],
  ]);
});

test("effort levels of one model are one row, highest effort first, with price and speed from the best level", () => {
  const seen = "2026-10-05T00:00:00Z";
  const low = model("low", "2026-10-05", seen, { name: "Opus 9 (Low)", index: 50, price: 1, speed: 200 });
  const max = model("max", "2026-10-05", seen, { name: "Opus 9 (Max)", index: 65, price: 8, speed: 100 });
  const [change, ...rest] = modelChanges([low, max], window, null);
  expect(rest).toEqual([]);
  expect(change).toMatchObject({ name: "Opus 9", index: 65, price: 8, speed: 100, path: "/models/max" });
  expect(change.levels.map((level) => [level.name, level.index])).toEqual([["Max", 65], ["Low", 50]]);
  // A level that arrives later joins the row, and the feed id does not move.
  const late = model("aaa", "2026-10-05", "2026-10-20T00:00:00Z", { name: "Opus 9 (High)", index: 70 });
  const [joined] = modelChanges([late, low, max], window, null);
  expect(joined.id).toBe(change.id);
  expect(joined.levels).toHaveLength(3);
});

test("a level that comes out after its model is a new level of it, not a new model", () => {
  const max = model("max", "2026-10-05", "2026-10-05T00:00:00Z", { name: "GPT-6.3 Astra (Max)" });
  const persistent = model("persistent", "2026-10-20", "2026-10-20T00:00:00Z", { name: "GPT-6.3 Astra (Persistent)" });
  const changes = modelChanges([max, persistent, model("other", "2026-10-20", null)], window, null);
  expect(changes.map((item) => [item.name, item.date, item.newLevel]).sort()).toEqual([["GPT-6.3 Astra", "2026-10-05", false], ["GPT-6.3 Astra", "2026-10-20", true], ["Model other", "2026-10-20", false]]);
  expect(changes.find((item) => item.newLevel)!.levels.map((level) => level.name)).toEqual(["Persistent"]);
  expect(changeCounts({ models: changes, results: [], revisions: [], ratings: [] }).models).toBe(2);
  // The model may have come out before the window began.
  const old = { ...max, releaseDate: "2026-06-01", firstSeen: "2026-06-01T00:00:00Z" };
  expect(modelChanges([old, persistent], window, null)).toMatchObject([{ newLevel: true }]);
  // A level released with the others belongs to their row.
  expect(modelChanges([max, { ...persistent, releaseDate: "2026-10-05" }], window, null)).toMatchObject([{ newLevel: false, levels: [{ name: "Max" }, { name: "Persistent" }] }]);
  const xml = atomFeed(groupByDay({ models: changes, results: [], revisions: [], ratings: [] }), { origin: "https://aistats.example.com", pagePath: "/changes", feedPath: "/changes.xml", updated: "2026-10-20T00:00:00Z" });
  expect(xml).toContain("<title>New level: GPT-6.3 Astra Persistent</title>");
});

test("a rating that moves is not a revised score, however far it moves; any other changed score is", () => {
  const change = (benchmarkSlug: string, unit: string | null, metric: string, before: number, after: number) => ({
    benchmarkSlug, benchmarkName: benchmarkSlug, model: "A", detail: null, unit, metric, before, after, beforeFetchedAt: "2026-10-01T10:00:00Z", afterFetchedAt: "2026-10-02T10:00:00Z",
  });
  const histories = [history({ revisions: [
    change("lmarena_text", "elo", "Arena rating", 1500, 1501), change("gobench", "elo", "Elo", 1500, 1900),
    // Epoch AI records WebDev Arena's rating with no unit of its own.
    change("webdev_arena_external", null, "Arena Score", 1600, 1610), change("webdev_arena_external", "native", "Arena Score", 1610, 1612),
    change("hle", "fraction", "Accuracy", 0.5, 0.5001), change("ale_bench", "native", "Performance", 1600, 1610), change("forecastbench", "percent", "Overall score", 61, 65),
  ] })];
  const revisions = revisionChanges(histories, window, names), ratings = ratingChanges(histories, window, names);
  expect(revisions.map((item) => item.benchmark)).toEqual(["ale_bench", "forecastbench", "hle"]);
  expect(ratings.map((item) => item.benchmark)).toEqual(["gobench", "lmarena_text", "WebDev Arena"]);
  expect(changeCounts({ models: [], results: [], revisions, ratings })).toMatchObject({ revisions: 3, ratings: 4 });
  expect(ratings[0].id).toBe("ratings-moved:2026-10-02|epoch-ai|gobench");
});

test("a model with nothing measured keeps every value missing", () => {
  expect(modelChanges([model("x", "2026-10-05", null)], window, null)[0]).toMatchObject({ index: null, price: null, speed: null });
});

test("a revision prints old, new and difference at one precision, with a difference that adds up", () => {
  expect(formatRevision(0.5, 0.55, "fraction")).toEqual({ before: "50.0%", after: "55.0%", change: "+5.0" });
  expect(formatRevision(0.286, 0.285714285714286, "fraction")).toEqual({ before: "28.60%", after: "28.57%", change: "−0.03" });
  expect(formatRevision(1586.2, 1552.4, "elo")).toEqual({ before: "1,586", after: "1,552", change: "−34" });
  // The digits a small score has on its benchmark's page, not one decimal for every score.
  expect(formatRevision(0.284, 0.536, "native")).toEqual({ before: "0.284", after: "0.536", change: "+0.252" });
  expect(formatRevision(40, 42, "native")).toEqual({ before: "40", after: "42", change: "+2" });
  // A real change never prints as no change.
  expect(formatRevision(66.3, 66.301, "native").change).toBe("+0.001");
});

test("a new result has the digits of its benchmark's page, and a level the name gives is not repeated", () => {
  const result = (name: string, score: number, unit: string | null, detail: string | null, rank: number) => ({ model: name, detail, score, unit, rank, of: 9 });
  const [change] = resultChanges([history({ newResults: [{ ...gpqa, fetchedAt: "2026-10-02T10:00:00Z", newBenchmark: false, results: [
    result("Opus 9 (xhigh)", 0.633, "points", "Extra High", 1), result("Opus 9 (high)", 0.612, null, "Codex CLI, high", 2),
    result("Opus 9", 0.6004, "fraction", "max", 3), result("Opus 9 (max)", 1586.2, "elo", "low", 4),
  ] }] })], window, names);
  expect(change.rows.map((row) => [row.score, row.detail])).toEqual([["0.633", null], ["0.612", "Codex CLI, high"], ["60.0%", "max"], ["1,586", "low"]]);
});

test("revisions are grouped per benchmark per day, largest change first", () => {
  const revision = (name: string, before: number, after: number, afterFetchedAt: string) => ({
    ...gpqa, model: name, detail: null, unit: "fraction", metric: "Score", before, after, beforeFetchedAt: "2026-10-01T10:00:00Z", afterFetchedAt,
  });
  const changes = revisionChanges([history({ revisions: [
    revision("B", 0.4, 0.42, "2026-10-02T10:00:00Z"), revision("A", 0.5, 0.55, "2026-10-02T10:00:00Z"), revision("C", 0.1, 0.2, "2026-09-01T00:00:00Z"),
  ] })], window, names);
  expect(changes).toHaveLength(1);
  expect(changes[0]).toMatchObject({ id: "score-revised:2026-10-02|epoch-ai|gpqa_diamond", date: "2026-10-02", benchmark: "GPQA Diamond", path: "/benchmarks/gpqa-diamond", source: "Epoch AI" });
  expect(changes[0].rows.map((row) => [row.name, row.change])).toEqual([["A", "+5.0"], ["B", "+2.0"]]);
});

const results = [history({ newResults: [
  { ...gpqa, fetchedAt: "2026-10-04T01:00:00Z", newBenchmark: false, results: [{ model: "a-1_high", detail: null, score: 0.9, unit: "fraction", rank: 2, of: 40 }, { model: "raw_id", detail: "xhigh", score: 0.1, unit: "fraction", rank: 40, of: 40 }] },
  { benchmarkSlug: "retired", benchmarkName: "Retired", fetchedAt: "2026-10-04T01:00:00Z", newBenchmark: true, results: [{ model: "a-1_high", detail: null, score: 12, unit: "native", rank: 1, of: 1 }] },
] })];

test("new results carry their rank, and a benchmark without a page is not linked", () => {
  const [fresh, gpqaChange] = resultChanges(results, window, names);
  expect(fresh).toMatchObject({ benchmark: "Retired", path: null, newBenchmark: true });
  expect(gpqaChange.rows).toMatchObject([{ name: "A 1 (high)", lab: "Lab", rank: 2, of: 40, score: "90.0%" }, { name: "raw id", lab: null, rank: 40 }]);
});

test("what the build could not read is unknown, never zero; a history with no changes is zero", () => {
  expect(changeCounts({ models: [], results: null, revisions: null, ratings: null })).toEqual({ models: 0, results: null, revisions: null, ratings: null });
  expect(changeCounts({ models: [], results: [], revisions: [], ratings: [] })).toEqual({ models: 0, results: 0, revisions: 0, ratings: 0 });
  expect(changeCounts({ models: [], results: resultChanges(results, window, names), revisions: [], ratings: [] }).results).toBe(3);
});

test("the log says when its history is older than the snapshots beside it", () => {
  expect(historyBehind(["2026-10-01T00:00:00Z", "2026-10-03T00:00:00Z"], "2026-10-05T00:00:00Z")).toBe("2026-10-03");
  expect(historyBehind(["2026-10-05T00:00:00Z"], "2026-10-05T09:00:00Z")).toBeNull();
});

const days = groupByDay({ models: modelChanges([model("a&b", "2026-10-03", null, { name: "A <b> & \"c\"", index: 61.2 })], window, null), results: resultChanges(results, window, names), revisions: null, ratings: null });
const feed = (updated: string) => atomFeed(days, { origin: "https://aistats.example.com", pagePath: "/changes", feedPath: "/changes.xml", updated });

test("days are newest first, and an empty day is left out", () => {
  expect(days.map((group) => [group.date, group.models.length, group.results.length])).toEqual([["2026-10-04", 0, 2], ["2026-10-03", 1, 0]]);
  expect(groupByDay({ models: [], results: [], revisions: [], ratings: [] })).toEqual([]);
});

test("the Atom feed escapes text, uses absolute links and one entry per change", () => {
  const xml = feed("2026-10-04T00:00:00.000Z");
  expect(xml).toContain('<feed xmlns="http://www.w3.org/2005/Atom">');
  expect(xml).toContain("<title>Model released: A &lt;b&gt; &amp; &quot;c&quot;</title>");
  expect(xml).toContain('href="https://aistats.example.com/models/a&amp;b"');
  expect(xml).toContain('href="https://aistats.example.com/changes#day-2026-10-04"');
  expect(xml).toContain("raw id (extra high) 10.0%, ranked 40 of 40");
  expect(xml.match(/<entry>/g)).toHaveLength(3);
});

test("feed ids keep the format readers already hold, and do not change at New Year", () => {
  const ids = (xml: string) => [...xml.matchAll(/<entry>\s*<id>(.*?)<\/id>/g)].map((match) => match[1]);
  const before = ids(feed("2026-12-31T00:00:00.000Z"));
  expect(before).toContain("tag:aistats.example.com,2026:changes/model-release%3Aa%26b");
  expect(before).toContain("tag:aistats.example.com,2026:changes/results-recorded%3A2026-10-04%7Cepoch-ai%7Cgpqa_diamond");
  expect(ids(feed("2027-01-01T00:00:00.000Z"))).toEqual(before);
});
