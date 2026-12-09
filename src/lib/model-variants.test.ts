import { expect, test } from "bun:test";
import { buildModelVariantRows, variantEndpoints } from "./model-variants";

const record = (slug: string, name: string, provider: string, index: number | null) => ({
  slug, name, provider, path: `/models/${slug}`,
  pricing: [{ key: "price_1m_blended_3_to_1", label: "", value: 2, unit: "USD", source: "Artificial Analysis" }],
  speed: [{ key: "median_output_tokens_per_second", label: "", value: 50, unit: "tokens per second", source: "Artificial Analysis" }],
  indexes: [{ key: "aa_intelligence_index", label: "", value: index, unit: "points", source: "Artificial Analysis" }],
}) as Parameters<typeof buildModelVariantRows>[0][number];

test("variants of one family are listed in ascending reasoning effort", () => {
  const rows = buildModelVariantRows([
    record("a-max", "Alpha (Max)", "Lab", 60), record("a-low", "Alpha (Low)", "Lab", 40), record("a-high", "Alpha (High)", "Lab", 55),
  ]);
  expect(rows.get("a-low")?.map((row) => row.slug)).toEqual(["a-low", "a-high", "a-max"]);
  expect(rows.get("a-max")?.[0]).toMatchObject({ reasoning: "low", index: 40, blendedPrice: 2, outputSpeed: 50 });
});

test("a single record and same-named families from other labs are not compared", () => {
  const rows = buildModelVariantRows([
    record("solo", "Solo", "Lab", 30), record("a-low", "Alpha (Low)", "Lab", 40), record("b-low", "Alpha (Low)", "Other", 41),
  ]);
  expect(rows.has("solo")).toBe(false);
  expect(rows.has("a-low")).toBe(false);
  expect(rows.has("b-low")).toBe(false);
});

test("a missing measurement stays missing", () => {
  const rows = buildModelVariantRows([record("a-low", "Alpha (Low)", "Lab", null), record("a-high", "Alpha (High)", "Lab", 50)]);
  expect(rows.get("a-high")?.[0].index).toBeNull();
});

test("cost per task and full evaluation cost come from the cost map by record id", () => {
  const low = { ...record("a-low", "Alpha (Low)", "Lab", 40), id: "id-low" };
  const high = { ...record("a-high", "Alpha (High)", "Lab", 55), id: "id-high" };
  const costs = new Map([
    ["id-low", { taskCost: 0.41, evaluationCost: 120 }],
    ["id-high", { taskCost: 4, evaluationCost: 1200 }],
  ]);
  const rows = buildModelVariantRows([high, low], costs).get("a-low");
  expect(rows?.map((row) => [row.slug, row.taskCost, row.evaluationCost])).toEqual([["a-low", 0.41, 120], ["a-high", 4, 1200]]);
});

test("a zero, missing or unmapped cost stays missing", () => {
  const low = { ...record("a-low", "Alpha (Low)", "Lab", 40), id: "id-low" };
  const high = { ...record("a-high", "Alpha (High)", "Lab", 55), id: "id-high" };
  const costs = new Map([["id-low", { taskCost: 0, evaluationCost: null }]]);
  const rows = buildModelVariantRows([low, high], costs).get("a-low");
  expect(rows?.map((row) => [row.slug, row.taskCost, row.evaluationCost])).toEqual([["a-low", null, null], ["a-high", null, null]]);
  expect(buildModelVariantRows([low, high]).get("a-low")?.every((row) => row.taskCost === null)).toBe(true);
});

test("endpoints are the first and last levels with a value, and need two", () => {
  const mk = (slug: string, name: string, id: string) => ({ ...record(slug, name, "Lab", 40), id });
  const a = mk("a-low", "Alpha (Low)", "1"), b = mk("a-med", "Alpha (Medium)", "2"), c = mk("a-max", "Alpha (Max)", "3");
  const costs = new Map([["1", { taskCost: 0.41, evaluationCost: null }], ["3", { taskCost: 4, evaluationCost: null }]]);
  const rows = buildModelVariantRows([c, b, a], costs).get("a-low")!;
  const ends = variantEndpoints(rows, (row) => row.taskCost);
  expect([ends?.first.slug, ends?.last.slug]).toEqual(["a-low", "a-max"]);
  expect(variantEndpoints(rows, (row) => row.evaluationCost)).toBeNull();
});
