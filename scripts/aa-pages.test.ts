import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { acceptAaPages, modelsInStream, normalizeAaPages, pageStream, readIsDue } from "./aa-pages.mjs";

const uuid = (index: number) => `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`;
/** A page the way the publisher serves one: escaped data split over several script chunks. */
const html = (models: unknown[]) => {
  const stream = `58:["$",{"initialModels":${JSON.stringify(models)}}]\n`, cut = Math.floor(stream.length / 2);
  return `<html>${[stream.slice(0, cut), stream.slice(cut)].map((part) => `<script>self.__next_f.push([1,${JSON.stringify(part)}])</script>`).join("")}</html>`;
};
const board = (count = 120, over: Record<string, unknown> = {}) => Array.from({ length: count }, (_, index) => ({
  id: uuid(index), name: `Model ${index} {"x"} (High)`, contextWindowTokens: 1000, intelligenceIndexTimePerTask: 60 + index, ...over,
}));
const detail = [{ id: uuid(3), intelligenceIndexInputTokensPerTask: 900, intelligenceIndexOutputTokensPerTask: { reasoning: 70, answer: 30, output: 100 } }];
const read = (leaderboard: unknown[], models: unknown[] = detail) => normalizeAaPages({ leaderboard: html(leaderboard), models: html(models), fetchedAt: "2026-12-24T00:00:00Z" });

test("models are read out of the page's data stream by ID, braces and quotes in names included", () => {
  const snapshot = read(board());
  expect(snapshot.records).toHaveLength(120);
  expect(snapshot.records[3]).toEqual({
    id: uuid(3), name: 'Model 3 {"x"} (High)', contextWindowTokens: 1000,
    secondsPerTask: 63, inputTokensPerTask: 900, outputTokensPerTask: 100, reasoningTokensPerTask: 70,
  });
  // Nothing is filled in for a model the second page leaves out.
  expect(snapshot.records[4]).toMatchObject({ outputTokensPerTask: null, inputTokensPerTask: null });
  expect(modelsInStream(pageStream("<html></html>")).size).toBe(0);
});

test("a zero, a reference or a missing number is missing", () => {
  const rows = board(); Object.assign(rows[0], { intelligenceIndexTimePerTask: 0, contextWindowTokens: 0 }); Object.assign(rows[3], { intelligenceIndexTimePerTask: "$undefined" });
  const records = read(rows).records;
  // With nothing to show, a model is not kept; with tokens but no time, the time stays missing.
  expect(records.some((item: { id: string }) => item.id === uuid(0))).toBe(false);
  expect(records.find((item: { id: string }) => item.id === uuid(3))).toMatchObject({ secondsPerTask: null, outputTokensPerTask: 100 });
});

test("a page that changed shape is refused, not half read", () => {
  expect(() => read(board(20))).toThrow("held only 20");
  expect(() => read(board(120, { intelligenceIndexTimePerTask: null }))).toThrow("time per task");
  expect(() => read(board(), [])).toThrow("tokens per task");
  expect(() => read(board(120, { contextWindowTokens: null }))).toThrow("context windows");
  expect(() => read(board(), [{ id: uuid(3), intelligenceIndexOutputTokensPerTask: { reasoning: 200, output: 100 } }])).toThrow("exceed");
});

test("the pages are asked for at most once in 20 hours, and a collapse keeps the last snapshot", () => {
  const last = read(board());
  expect(readIsDue(null, 0)).toBe(true);
  expect(readIsDue(last, Date.parse("2026-12-24T12:00:00Z"))).toBe(false);
  expect(readIsDue(last, Date.parse("2026-12-24T20:00:00Z"))).toBe(true);
  expect(() => acceptAaPages({ ...last, records: Array(300).fill(last.records[0]) }, last)).toThrow("fell from 300 to 120");
  expect(acceptAaPages(null, last)).toBe(last);
});

/** Six models cut whole from a saved copy of the publisher's page, among enough others for the page to be accepted. */
const saved = readFileSync(new URL("./fixtures/aa-leaderboard.html", import.meta.url), "utf8");
const context = (page: string) => new Map(normalizeAaPages({ leaderboard: page + html(board()), models: html(detail), fetchedAt: "2026-12-24T00:00:00Z" })
  .records.map((item: { name: string; contextWindowTokens: number | null }) => [item.name, item.contextWindowTokens]));

test("the context window is read from the publisher's page as it is", () => {
  const read = context(saved);
  expect(["Claude Opus 5.6 (Max, Default Fallback)", "Command A+", "Ling 3.2 Flash", "Qwen4 35B A3B (Xhigh)"].map((name) => read.get(name))).toEqual([1000000, 192000, 1048576, 983616]);
});

test("a model the page gives no context window keeps its other values and gains none", () => {
  const read = context(saved.replace('\\"contextWindowTokens\\":192000,', ""));
  expect(read.has("Command A+")).toBe(true);
  expect(read.get("Command A+")).toBeNull();
  expect(read.get("Ling 3.2 Flash")).toBe(1048576);
});
