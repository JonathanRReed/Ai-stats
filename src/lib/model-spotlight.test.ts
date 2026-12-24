/// <reference types="bun" />

import { expect, test } from "bun:test";
import type { AaModel } from "./supabase";
import { LEVEL_ROWS, levelList, levelPicks, type LevelRow } from "./levels";
import { levelTags, recordLevel, withLevels } from "./max-reasoning";
import {
  isCurrentMeasuredModel,
  selectBenchmarkSnapshotModels,
  snapshotLab,
  snapshotOrder,
} from "./model-spotlight";

const model = (
  id: string,
  provider: string,
  firstSeen: string,
  overrides: Partial<AaModel> = {},
): AaModel => ({
  id,
  name: id,
  slug: id,
  creator_id: null,
  creator_name: provider,
  creator_slug: provider.toLowerCase().replace(/\s+/g, "-"),
  company_name: provider,
  evaluations: null,
  aa_intelligence_index: 70,
  aa_coding_index: 65,
  aa_math_index: null,
  mmlu_pro: null,
  gpqa: 60,
  hle: null,
  livecodebench: null,
  scicode: null,
  math_500: null,
  aime: null,
  pricing: null,
  price_1m_blended_3_to_1: 3,
  price_1m_input_tokens: 2,
  price_1m_output_tokens: 6,
  median_output_tokens_per_second: 80,
  median_time_to_first_token_seconds: 0.2,
  median_time_to_first_answer_token: 0.4,
  first_seen: firstSeen,
  last_seen: new Date().toISOString(),
  ...overrides,
});

test("a recorded benchmark does not require token pricing, speed or provider popularity",()=>{
 expect(isCurrentMeasuredModel(model("new","Small Lab","2026-08-30",{price_1m_blended_3_to_1:null,median_output_tokens_per_second:null,aa_coding_index:null,gpqa:null}))).toBe(true);
 expect(isCurrentMeasuredModel(model("free","OpenAI","2026-08-30",{price_1m_blended_3_to_1:0,median_output_tokens_per_second:0}))).toBe(true);
 expect(isCurrentMeasuredModel(model("zero","Small Lab","2026-08-30",{aa_intelligence_index:0,aa_coding_index:null,gpqa:null}))).toBe(true);
});
test("missing quality evidence and explicitly historical rows remain excluded",()=>{
 expect(isCurrentMeasuredModel(model("missing","OpenAI","2026-08-30",{aa_intelligence_index:null,aa_coding_index:null,gpqa:null}))).toBe(false);
 expect(isCurrentMeasuredModel(model("old","OpenAI","2026-08-30",{current_source_member:false}))).toBe(false);
});

test("isCurrentMeasuredModel requires a recent observation receipt", () => {
  expect(
    isCurrentMeasuredModel(
      model("stale", "OpenAI", "2025-01-01", {
        last_seen: "2025-01-02",
      }),
      Date.parse("2026-09-01T00:00:00Z"),
    ),
  ).toBe(false);
});

test("selectBenchmarkSnapshotModels keeps one evidence-rich measured model per provider", () => {
  const selected = selectBenchmarkSnapshotModels([
    model("openai-old", "OpenAI", "2026-08-20", { aa_intelligence_index: 95 }),
    model("openai-new", "OpenAI", "2026-08-30", { aa_intelligence_index: 80 }),
    model("anthropic-new", "Anthropic", "2026-08-29"),
    model("google-new", "Google", "2026-08-28"),
  ]);

  expect(selected.map((candidate) => candidate.id)).toEqual([
    "openai-old",
    "anthropic-new",
    "google-new",
  ]);
});

test("selectBenchmarkSnapshotModels prioritizes observed intelligence before coverage depth", () => {
  const selected = selectBenchmarkSnapshotModels([
    model("qwen-new-sparse", "Alibaba", "2026-08-30", {
      aa_intelligence_index: 90,
      gpqa: null,
    }),
    model("qwen-covered", "Alibaba", "2026-08-20", {
      aa_intelligence_index: 75,
      gpqa: 60,
    }),
  ]);

  expect(selected.map((candidate) => candidate.id)).toEqual(["qwen-new-sparse"]);
});

test("selectBenchmarkSnapshotModels uses AA intelligence as the quality tie-break", () => {
  const selected = selectBenchmarkSnapshotModels([
    model("qwen-weaker", "Alibaba", "2026-08-30", { aa_intelligence_index: 60 }),
    model("qwen-stronger", "Alibaba", "2026-08-30", { aa_intelligence_index: 85 }),
  ]);

  expect(selected.map((candidate) => candidate.id)).toEqual(["qwen-stronger"]);
});

test("selectBenchmarkSnapshotModels caps the splash at six providers", () => {
  const selected = selectBenchmarkSnapshotModels([
    model("openai", "OpenAI", "2026-08-30"),
    model("anthropic", "Anthropic", "2026-08-29"),
    model("google", "Google", "2026-08-28"),
    model("deepseek", "DeepSeek", "2026-08-27"),
    model("xai", "xAI", "2026-08-26"),
    model("mistral", "Mistral", "2026-08-25"),
    model("amazon", "Amazon", "2026-08-24"),
  ]);

  expect(selected).toHaveLength(6);
});

test("a new top-scoring model is not replaced by an older model with more telemetry",()=>{
 const selected=selectBenchmarkSnapshotModels([
 model("new","Anthropic","2026-09-23",{aa_intelligence_index:57.6,aa_coding_index:null,gpqa:null,median_output_tokens_per_second:null}),
 model("old","Anthropic","2026-09-02",{aa_intelligence_index:53.4}),
 ]);expect(selected.map(row=>row.id)).toEqual(["new"]);
});

test("the intelligence-ranked leading strip excludes records without an Intelligence Index",()=>{
 const codingOnly=model("coding-only","Lab","2026-08-30",{aa_intelligence_index:null});expect(isCurrentMeasuredModel(codingOnly)).toBe(true);expect(selectBenchmarkSnapshotModels([codingOnly])).toEqual([]);
});

test("each lab's row settles a tied score among the levels still on, for every choice of levels", () => {
  const seen = new Date().toISOString();
  const names = ["Non-reasoning", "Low", "Medium", "High", "Xhigh", "Max", "Persistent"];
  const models = ["OpenAI", "Anthropic", "Google", "Kimi"].flatMap((lab, at) => names.filter((_, level) => (level * 3 + at) % 4).map((level, index) =>
    model(`${lab}-${level}`, lab, "2026-10-01T00:00:00Z", { name: `${lab} One (${level})`, last_seen: seen, aa_intelligence_index: 50 + (index + at) % 2,
      source_metadata: { index_cost: { cost_per_task: { total_cost: 9 - index } } } } as Partial<AaModel>)));
  const read = recordLevel<AaModel>(() => true), tags = levelTags(models, read), tag = (row: AaModel) => tags.get(row)!;
  const picks = levelPicks(snapshotOrder(models), tag, snapshotLab, 3);
  for (let bits = 0; bits < 2 ** LEVEL_ROWS.length; bits++) {
    const off = new Set<LevelRow>(LEVEL_ROWS.filter((_, index) => bits & (1 << index)));
    expect(levelList(picks, tag, snapshotLab, 3, off).map(({ id }) => id)).toEqual(selectBenchmarkSnapshotModels(withLevels(models, read, off), 3).map(({ id }) => id));
  }
});
