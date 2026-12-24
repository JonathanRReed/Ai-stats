import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { attachAaPages, parseAaPages } from "./aa-pages";

const saved = parseAaPages(JSON.parse(readFileSync("public/data/aa-pages.json", "utf8")))!;

test("the committed snapshot is valid and names its source", () => {
  expect(saved.records.length).toBeGreaterThan(100);
  expect(saved.sourceUrls.every((url) => url.startsWith("https://artificialanalysis.ai/"))).toBe(true);
  expect(parseAaPages({ ...saved, records: [{ ...saved.records[0], secondsPerTask: 0 }] })).toBeNull();
  expect(parseAaPages({ ...saved, records: [saved.records[0], saved.records[0]] })).toBeNull();
  expect(parseAaPages(null)).toBeNull();
});

test("values join by ID only, and a model without a page record gains nothing", () => {
  const row = saved.records.find((item) => item.secondsPerTask !== null)!;
  const [joined, stranger] = attachAaPages([{ id: row.id, name: "Any name" }, { id: "elsewhere", name: row.name }], saved);
  expect(joined).toMatchObject({ aa_task_seconds: row.secondsPerTask, context_window: row.contextWindowTokens, name: "Any name" });
  expect(stranger).toEqual({ id: "elsewhere", name: row.name });
  expect(attachAaPages([{ id: row.id }], null)).toEqual([{ id: row.id }]);
});
