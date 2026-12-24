import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { attachAaPages, parseAaPages } from "./aa-pages";

const saved = parseAaPages(JSON.parse(readFileSync("public/data/aa-pages.json", "utf8")))!;

test("the committed snapshot is valid and names its source", () => {
  expect(saved.records.length).toBeGreaterThan(40);
  expect(saved.sourceUrls.every((url) => url.startsWith("https://artificialanalysis.ai/"))).toBe(true);
  expect(parseAaPages({ ...saved, records: [{ ...saved.records[0], secondsPerTask: 0 }] })).toBeNull();
  expect(parseAaPages({ ...saved, records: [saved.records[0], saved.records[0]] })).toBeNull();
  expect(parseAaPages(null)).toBeNull();
});

test("values join by ID only, and a model without a page record gains nothing", () => {
  const row = saved.records.find((item) => item.secondsPerTask !== null)!;
  const [joined, stranger] = attachAaPages([{ id: row.id, name: "Any name" }, { id: "elsewhere", name: row.name }], saved);
  expect(joined).toMatchObject({ aa_task_seconds: row.secondsPerTask, name: "Any name" });
  expect(stranger).toEqual({ id: "elsewhere", name: row.name });
  expect(attachAaPages([{ id: row.id }], null)).toEqual([{ id: row.id }]);
});

test("the context window joins under its own name, and a snapshot from before it was read still works", () => {
  const { contextWindowTokens, ...older } = saved.records.find((item) => item.contextWindowTokens)!;
  expect(attachAaPages([{ id: older.id }], saved)[0].aa_context_window).toBe(contextWindowTokens!);
  const before = parseAaPages({ schemaVersion: 1, ...saved, records: [older] });
  expect(before?.records).toHaveLength(1);
  expect(attachAaPages([{ id: older.id }], before)[0].aa_context_window).toBeNull();
  expect(parseAaPages({ schemaVersion: 1, ...saved, records: [{ ...older, contextWindowTokens: -1 }] })).toBeNull();
});
