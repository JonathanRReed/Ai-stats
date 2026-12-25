import { expect, test } from "bun:test";
import {
  assembleBenchmarkPage,
  assertUniqueBenchmarkPaths,
  bestRunPerModel,
  bestScoreSteps,
  buildCohorts,
  conditionLabel,
  formatStderr,
  makeRun,
  type BenchmarkRun,
} from "./benchmark-pages";
import { withRecordedLevel } from "./epoch-model-display-name";
import { modelNameParts } from "./model-name-parts";
import { getCompareBenchmarkLabel } from "./benchmark-catalog";
import { aaPageRuns, epochBenchmarkFacts, epochPageRuns, lastReadBeforeFailing } from "./benchmark-pages-data";
import type { PublisherSnapshot } from "./publisher-evidence";
import type { EpochBenchmark, EpochBenchmarkRun } from "./supabase";
import type { ExplorerModel } from "./compare-series";

const run = (id: string, model: string, value: number, extra: Partial<BenchmarkRun> = {}): BenchmarkRun =>
  makeRun({
    id, modelKey: model, modelName: model, lab: null, modelPath: null, value, stderr: null, unit: "percent",
    metric: "Accuracy", version: null, conditions: null, releaseDate: null, evaluationDate: null, sourceName: null, sourceUrl: null,
    ...extra,
  });

test("the leaderboard keeps one best run per model and counts the others", () => {
  const rows = bestRunPerModel([run("a1", "A", 50), run("a2", "A", 70), run("b1", "B", 60)], true);
  expect(rows.map((row) => [row.id, row.runsForModel])).toEqual([["a2", 2], ["b1", 1]]);
});

test("lower-is-better benchmarks keep the lowest run and order ascending", () => {
  const rows = bestRunPerModel([run("a1", "A", 50), run("a2", "A", 20), run("b1", "B", 30)], false);
  expect(rows.map((row) => row.id)).toEqual(["a2", "b1"]);
});

test("a tied score prefers the run with a recorded, smaller standard error", () => {
  const rows = bestRunPerModel([run("a1", "A", 50), run("a2", "A", 50, { stderr: 3 }), run("a3", "A", 50, { stderr: 2 })], true);
  expect(rows[0].id).toBe("a3");
});

test("different versions or metrics never share one ordering", () => {
  const cohorts = buildCohorts([
    run("v1", "A", 80, { version: "1.0" }),
    run("v2", "A", 40, { version: "2.0" }),
    run("v2b", "B", 45, { version: "2.0" }),
    run("m", "C", 3, { metric: "Elo", unit: "native" }),
  ], () => true);
  expect(cohorts).toHaveLength(3);
  expect(cohorts[0].version).toBe("2.0");
  expect(cohorts[0].leaderboard.map((row) => row.id)).toEqual(["v2b", "v2"]);
  for (const cohort of cohorts) expect(new Set(cohort.runs.map((row) => `${row.metric}|${row.unit}|${row.version}`)).size).toBe(1);
});

test("runs under different conditions stay labelled and are counted", () => {
  const [cohort] = buildCohorts([
    run("a", "A", 80, { conditions: { Agent: "Codex CLI" } }),
    run("b", "A", 70, { conditions: { Agent: "Terminus" } }),
    run("c", "B", 60, { conditions: null }),
  ], () => true);
  expect(cohort.conditionCount).toBe(3);
  expect(cohort.leaderboard[0].conditionLabel).toBe("Agent: Codex CLI");
  expect(cohort.leaderboard[1].conditionLabel).toBe("Not recorded");
  expect(conditionLabel({})).toBe("None recorded");
});

test("a run without a standard error keeps it null", () => {
  const none = buildCohorts([run("a", "A", 1), run("b", "B", 2)], () => true)[0];
  expect(none.leaderboard.every((row) => row.stderr === null)).toBe(true);
  expect(formatStderr(2.25, "percent")).toBe("± 2.3 points");
});

test("the bar scale widens only for a spread the whiskers draw", () => {
  const scale = (extra: Partial<BenchmarkRun>) => buildCohorts([run("a", "A", 1500, { unit: "native", ...extra })], () => true)[0].scaleMax;
  expect(scale({ uncertainty: { kind: "ci95", low: 1400, high: 1650 } })).toBe(1650);
  expect(scale({ uncertainty: { kind: "ci95", high: 1650 } })).toBe(1500);
  expect(scale({ uncertainty: { kind: "ci95", halfWidth: 40 } })).toBe(1540);
});

test("an interval never takes a percent scale below 0 or over 100, and its own numbers stay as published", () => {
  const [cohort] = buildCohorts([run("a", "A", 0, { uncertainty: { kind: "ci95", low: -0.29, high: 1 } }), run("b", "B", 99, { stderr: 2 })], () => true);
  expect([cohort.scaleMin, cohort.scaleMax]).toEqual([0, 100]);
  expect(cohort.runs.find((row) => row.id === "a")!.uncertainty!.low).toBe(-0.29);
  // A score that really is below 0 still fits.
  expect(buildCohorts([run("c", "C", -31, { unit: "native" }), run("d", "D", 50, { unit: "native" })], () => true)[0].scaleMin).toBe(-31);
});

test("the step line only records new bests, dated by release then evaluation date", () => {
  const steps = bestScoreSteps([
    run("a", "A", 40, { releaseDate: "2024-01-01" }),
    run("b", "B", 30, { releaseDate: "2024-03-01" }),
    run("c", "C", 55, { evaluationDate: "2024-06-01" }),
    run("d", "D", 50, { releaseDate: "2024-09-01" }),
    run("e", "E", 70, { releaseDate: "2025-01-01" }),
    run("f", "F", 65, { releaseDate: "2025-02-01" }),
    run("u", "U", 99),
  ], true);
  expect(steps.records.map((point) => point.runId)).toEqual(["a", "c", "e"]);
  expect(steps.records[1].basis).toBe("evaluation");
  expect([steps.releaseDated, steps.evaluationDated, steps.undated]).toEqual([5, 1, 1]);
  expect(steps.drawable).toBe(true);
});

test("too few dated runs do not draw a step line", () => {
  const steps = bestScoreSteps([run("a", "A", 40, { releaseDate: "2024-01-01" }), run("b", "B", 50, { releaseDate: "2024-02-01" })], true);
  expect(steps.drawable).toBe(false);
  expect(bestScoreSteps([run("a", "A", 40), run("b", "B", 50)], true).undated).toBe(2);
});

test("pages link to Compare with the metric id Compare parses", () => {
  const base = { name: "X", attribution: { sourceName: "S", sourceUrl: "https://example.com" }, description: null, facts: [], runs: [run("a", "A", 1)], higherIsBetter: () => true, fetchedAt: null };
  expect(assembleBenchmarkPage({ ...base, slug: "gpqa_diamond", source: "epoch-ai" })).toMatchObject({
    path: "/benchmarks/gpqa-diamond", compareHref: "/explore?chart=benchmark&metric=epoch_gpqa_diamond", runCount: 1, modelCount: 1,
  });
  expect(assembleBenchmarkPage({ ...base, slug: "aa_intelligence_index", source: "artificial-analysis" }).compareHref)
    .toBe("/explore?chart=benchmark&metric=aa_intelligence_index");
});

test("two inputs on one path fail loudly", () => {
  expect(() => assertUniqueBenchmarkPaths([{ slug: "a_b", path: "/benchmarks/a-b" }, { slug: "a-b", path: "/benchmarks/a-b" }])).toThrow();
});

const benchmark: EpochBenchmark = {
  id: "rli_external", slug: "rli_external", name: "Rli", description: null, source: "epoch.ai",
  metadata: { benchmark: "Remote Labor Index", score_column: "Score", random_baseline: "0.25", scale: "1.0", superseded_by: null },
};
const epochRun = (id: string, score: number | null, extra: Partial<EpochBenchmarkRun> = {}): EpochBenchmarkRun => ({
  id, model_version: "m-" + id, benchmark_id: "rli_external", benchmark_slug: "rli_external", score, release_date: "2025-01-01",
  organization: "Lab", country: null, stderr: null, score_unit: "fraction", score_metric: "Score", ...extra,
});

test("Epoch runs keep their scale, name and missing standard error", () => {
  const runs = epochPageRuns(benchmark, [epochRun("a", 0.5, { stderr: 0.02 }), epochRun("b", 0.4), epochRun("c", null)], { "m-a": "Model A" }, {});
  expect(runs).toHaveLength(2);
  expect(runs[0]).toMatchObject({ modelName: "Model A", value: 50, stderr: 2, unit: "percent" });
  expect(runs[1].stderr).toBeNull();
  expect(runs[1].modelName).toBe("m b");
});

test("a run matched to one of our models shows its name in place of the publisher's id, and an unmatched one stays as written", () => {
  const ids = { "m-a": "anthropic/claude-fable-5-2", "m-b": "gpt-6-astra", "m-c": "GPT 6.3 Astra (Max reasoning)" };
  const paths = new Map([["m-a", "/models/fable"], ["m-c", "/models/astra"]]);
  const known = new Map([["/models/fable", "Claude Fable 5.2 (High, Default Fallback)"], ["/models/astra", "GPT-6.3 Astra (Max)"]]);
  const runs = epochPageRuns(benchmark, ["a", "b", "c"].map((id) => epochRun(id, 0.5, { conditions: { reasoningEffort: "max" } })), ids, {}, paths, known);
  // The level is the run's own, never the matched page's.
  expect(runs.map((row) => row.modelName)).toEqual(["Claude Fable 5.2", "gpt-6-astra", "GPT 6.3 Astra (Max reasoning)"]);
  expect(modelNameParts("Claude Fable 5.2").effort).toBeNull();
});

test("a run shown under our name keeps the publisher's id, in any case", () => {
  const paths = new Map([["m-a", "/models/claude-fable-5-2"], ["m-b", "/models/claude-fable-5-2"]]), known = new Map([["/models/claude-fable-5-2", "Claude Fable 5.2"]]);
  const labels = { "m-a": "Claude-Fable-5.2", "m-b": "Claude Fable 5.2" };
  const runs = epochPageRuns(benchmark, [epochRun("a", 0.5), epochRun("b", 0.4)], labels, {}, paths, known, labels);
  expect(runs.map((run) => [run.modelName, run.sourceId])).toEqual([["Claude Fable 5.2", "Claude-Fable-5.2"], ["Claude Fable 5.2", undefined]]);
});
test("Epoch page runs replace retired VPCT links and drop dead Inflection-1 links while keeping citation text", () => {
  const vpct: EpochBenchmark = { ...benchmark, id: "vpct_external", slug: "vpct_external", name: "VPCT" };
  const vpctRuns = epochPageRuns(
    vpct,
    [
      epochRun("v1", 0.9, { benchmark_id: "vpct_external", benchmark_slug: "vpct_external", source_name: "VPCT leaderboard", source_link: "https://cbrower.dev/vpct" }),
      epochRun("v2", 0.85, { benchmark_id: "vpct_external", benchmark_slug: "vpct_external", source_name: "VPCT tweet", source_link: "https://x.com/ChaseBrowe32432/status/1993038782975951149" }),
    ],
    {},
    {},
  );
  expect(vpctRuns[0]).toMatchObject({ sourceName: "Epoch AI VPCT benchmark", sourceUrl: "https://epoch.ai/benchmarks/vpct" });
  expect(vpctRuns[1]).toMatchObject({ sourceName: "VPCT tweet", sourceUrl: "https://x.com/ChaseBrowe32432/status/1993038782975951149" });

  const mmlu: EpochBenchmark = { ...benchmark, id: "mmlu_external", slug: "mmlu_external", name: "MMLU" };
  const mmluRuns = epochPageRuns(
    mmlu,
    [
      epochRun("m1", 0.727, { benchmark_id: "mmlu_external", benchmark_slug: "mmlu_external", source_name: "Inflection-1", source_link: "https://inflection.ai/blog/inflection-1" }),
    ],
    {},
    {},
  );
  expect(mmluRuns[0]).toMatchObject({ sourceName: "Inflection-1", sourceUrl: null });
});

test("benchmark facts come only from recorded metadata", () => {
  expect(epochBenchmarkFacts(benchmark)).toEqual([
    { label: "Name in the source file", value: "Remote Labor Index" },
    { label: "Score column", value: "Score" },
    { label: "Random baseline, as recorded", value: "0.25" },
  ]);
  expect(getCompareBenchmarkLabel(benchmark)).toBe("Remote Labor Index");
  expect(getCompareBenchmarkLabel({ ...benchmark, slug: "gpqa_diamond" })).toBe("GPQA Diamond");
});

test("AA pages use current rows only and keep index versions apart", () => {
  const model = (id: string, intelligence: number | null, current: boolean | null, indexVersion = "5"): ExplorerModel =>
    ({ id, name: id, family: id, source: "aa", sourceModelId: id, current, intelligence, indexVersion, sourceUrl: "https://artificialanalysis.ai/models/" + id });
  const runs = aaPageRuns("aa_intelligence_index", [model("a", 50, true), model("b", 40, false), model("c", null, true), model("d", 30, null, "4")], { a: "2025-05-01" }, new Map([["a", { path: "/models/a", provider: "Lab A" }]]));
  expect(runs.map((row) => row.id)).toEqual(["a", "d"]);
  expect(runs[0]).toMatchObject({ unit: "points", version: "Index v5", modelPath: "/models/a", lab: "Lab A", releaseDate: "2025-05-01", stderr: null });
  expect(buildCohorts(runs, () => true)).toHaveLength(2);
  const capabilityRuns = aaPageRuns("aa_legal_index", [
    { ...model("a", 50, true), metrics: { aa_legal_index: 56 } },
    { ...model("b", 40, false), metrics: { aa_legal_index: 60 } },
    model("c", 40, true),
  ], {}, new Map());
  expect(capabilityRuns.map(({ id, value, unit, version }) => [id, value, unit, version])).toEqual([["a", 56, "points", null]]);
});

test("publisher page facts disclose an unhealthy refresh beside its snapshot data", () => {
  const terminal = { ...benchmark, metadata: { source_key: "terminal-bench", version: "4.1.0" } };
  const snapshot: PublisherSnapshot = {
    schemaVersion: 1, sourceKey: "terminal-bench", benchmarkVersion: "4.1.0",
    sourceUrl: "https://hub.harborframework.com/", fetchedAt: new Date().toISOString(),
    observedAt: null, records: [],
  };
  expect(epochBenchmarkFacts(terminal, { ...snapshot, fetchedAt: "2026-11-30T13:39:30.574Z", refreshStatus: "failed" })).toContainEqual({
    label: "Source status", value: "Not refreshed since Nov 30, 2026. Later reads failed.",
  });
  expect(epochBenchmarkFacts(terminal, snapshot)).toEqual([{ label: "Version", value: "4.1.0" }]);
});

test("a benchmark page dates its last read only once the source has failed for over 48 hours", () => {
  const snapshot = { schemaVersion: 1, sourceKey: "apex-agents", benchmarkVersion: "v1.1", sourceUrl: "https://example.com/", observedAt: null, records: [],
    fetchedAt: "2026-11-30T13:39:30.574Z" } as PublisherSnapshot;
  const failed = (lastAttemptAt?: string) => lastReadBeforeFailing({ ...snapshot, refreshStatus: "failed", ...(lastAttemptAt ? { lastAttemptAt } : {}) });
  expect(failed("2026-12-24T16:20:46.595Z")).toBe("2026-11-30T13:39:30.574Z");
  expect(failed("2026-12-02T13:39:30.574Z")).toBeNull();
  expect(failed()).toBeNull();
  expect(lastReadBeforeFailing(snapshot)).toBeNull();
  expect(lastReadBeforeFailing()).toBeNull();
});

test("Epoch AI's level comes from the record's ID when its display name leaves it out", () => {
  const level = (name: string, id: string) => modelNameParts(withRecordedLevel(name, id));
  expect(level("Claude Opus 4.8", "claude-opus-4-8_high")).toMatchObject({ model: "Claude Opus 4.8", effort: "High" });
  expect(level("Claude Opus 4.8", "claude-opus-4-8_none").effort).toBe("Non-reasoning");
  expect(level("Claude Opus 4", "claude-opus-4-20250514_16K").effort).toBe("16k thinking");
  expect(level("Gemini 2.5 Pro Preview (Jun 2025)", "gemini-2.5-pro-preview-06-05_32K")).toMatchObject({ effort: "32k thinking", qualifiers: ["Jun 2025"] });
  expect(withRecordedLevel("GPT-5.2 (xhigh)", "gpt-5.2_xhigh")).toBe("GPT-5.2 (xhigh)");
  // A level that was not recorded, and an ID that ends in a model size, add nothing.
  for (const id of ["claude-opus-4-8_unknown", "claude-opus-4-8", "Llama-3_8B"]) expect(withRecordedLevel("Name", id)).toBe("Name");
});
