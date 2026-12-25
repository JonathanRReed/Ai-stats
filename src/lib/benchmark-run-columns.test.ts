import { expect, test } from "bun:test";
import { makeRun, type BenchmarkRun } from "./benchmark-pages";
import { buildDateColumns, buildRunColumns, conditionParts, conditionsBesideName, conditionText, runInterval, splitConditions, spreadSummary } from "./benchmark-run-columns";
import { runNameParts } from "./model-name-parts";
import { formatDuration, formatTokens, formatUsd, reportedCost } from "./measure-format";

const run = (id: string, extra: Partial<BenchmarkRun> = {}): BenchmarkRun => makeRun({
  id, modelKey: id, modelName: id, lab: null, modelPath: null, value: 50, stderr: null, unit: "percent", metric: "Accuracy",
  version: null, conditions: null, releaseDate: null, evaluationDate: null, sourceName: "Source", sourceUrl: null, ...extra,
});
const cells = (runs: BenchmarkRun[], key: string) => buildRunColumns(runs).find((column) => column.key === key)!;

test("a column exists only when some run has a value", () => {
  expect(buildRunColumns([run("a"), run("b")])).toEqual([]);
  expect(buildDateColumns([run("a")])).toEqual([]);
  const withCost = [run("a", { costUsdPerTask: 1.5 }), run("b")];
  expect(buildRunColumns(withCost).map((column) => column.key)).toEqual(["costTask"]);
  expect(cells(withCost, "costTask").cell(withCost[1])).toBeNull();
});

test("a published cost of zero reads as unreported, never as free", () => {
  expect(reportedCost(0)).toBeUndefined();
  expect(buildRunColumns([run("a", { costUsdTotal: 0 })])).toEqual([]);
  expect(formatUsd(4.429)).toBe("$4.43");
  expect(formatUsd(1987.33)).toBe("$1,987");
  expect(formatUsd(0.00042)).toBe("$0.0004");
  expect(formatUsd(0.00001)).toBe("<$0.0001");
});

test("the uncertainty header names the kind when every row shares one", () => {
  const ci = (low: number, high: number) => ({ kind: "ci95" as const, low, high });
  const same = [run("a", { uncertainty: ci(71.2, 77) }), run("b", { uncertainty: ci(60, 62) })];
  const column = cells(same, "spread");
  expect(column.label).toBe("95% CI");
  expect(column.cell(same[0])!.text).toBe("71.2 to 77.0%");
  expect(column.cell(same[0])!.sort as number).toBeCloseTo(2.9, 9);
  expect(column.cell(same[1])!.sort).toBe(1);
  const mixed = [...same, run("c", { stderr: 1.2, uncertainty: { kind: "stderr", halfWidth: 1.2 } })];
  expect(cells(mixed, "spread").label).toBe("Uncertainty");
  expect(cells(mixed, "spread").cell(mixed[2])!.text).toBe("± 1.2 points (SE)");
  expect(cells(mixed, "spread").cell(mixed[0])!.text).toBe("71.2 to 77.0% (95% CI)");
});

test("sample counts take the unit the source uses", () => {
  const votes = [run("a", { samples: { count: 4255, unit: "votes" } })];
  expect(cells(votes, "samples").label).toBe("Votes");
  expect(cells(votes, "samples").cell(votes[0])).toEqual({ text: "4,255", sort: 4255 });
  const mixed = [...votes, run("b", { samples: { count: 4, unit: "runs" } })];
  expect(cells(mixed, "samples").label).toBe("Samples");
  expect(cells(mixed, "samples").cell(mixed[1])!.text).toBe("4 runs");
});

test("only listed extras get a column, with plain names", () => {
  const runs = [run("a", { extras: { passAt4Percent: 80.53, ratingVariance: 3, totalTokens: 3316652076, attempts: 452 } })];
  const columns = buildRunColumns(runs);
  expect(columns.map((column) => column.label)).toEqual(["Pass@4", "Total tokens"]);
  expect(columns[0].cell(runs[0])!.text).toBe("80.5%");
  expect(columns[1].more).toBe(true);
  expect(columns[1].cell(runs[0])!.text).toBe("3.32B");
  expect(formatDuration(1132.4)).toBe("18.9 min");
  expect(formatTokens(29557)).toBe("29.6k");
});

test("a run date column names its basis and keeps one date per row", () => {
  const runs = [run("a", { submittedAt: "2026-11-16T19:37:47Z", releaseDate: "2026-11-17" }), run("b", { evaluationDate: "2026-11-01", submittedAt: "2026-11-03" })];
  const [released, measured] = buildDateColumns(runs);
  expect(released.cell(runs[0])!.text).toBe("2026-11-17");
  expect(measured.label).toBe("Run date");
  expect(measured.cell(runs[1])).toEqual({ text: "2026-11-01", sort: "2026-11-01", basis: "evaluated", title: "Also submitted 2026-11-03" });
  expect(buildDateColumns([runs[0]])[1].label).toBe("Submitted");
});

test("conditions read as plain labels and long values stay out of the cell", () => {
  expect(conditionText({ harness: "mini-swe-agent", reasoningEffort: "xhigh" })).toBe("harness mini-swe-agent, reasoning level extra high");
  const { shown, long } = conditionParts({ agent: "Claude Code", benchmarkWeights: "x".repeat(60) });
  expect(shown).toEqual([{ label: "agent", value: "Claude Code" }]);
  expect(long.map((part) => part.label)).toEqual(["benchmark weights"]);
  expect(conditionText(null)).toBe("Not recorded");
});

test("the table's conditions leave out a level that stands beside the name", () => {
  expect(conditionsBesideName(run("a", { modelName: "gpt-6-astra", conditions: { reasoningEffort: "xhigh" } }))).toEqual({});
  expect(conditionsBesideName(run("b", { modelName: "gpt-6-astra", conditions: { reasoningEffort: "xhigh", harness: "Codex" } }))).toEqual({ harness: "Codex" });
  // A level that disagrees with the name stays, and so does "Not recorded".
  expect(conditionsBesideName(run("c", { modelName: "Claude Opus 5.6 (High)", conditions: { reasoningEffort: "max" } }))).toEqual({ reasoningEffort: "max" });
  expect(conditionsBesideName(run("d", { conditions: null }))).toBeNull();
});

test("bar whiskers come from the recorded interval, or the score plus and minus the half-width", () => {
  expect(runInterval(run("a", { value: 74, uncertainty: { kind: "ci95", low: 71, high: 77 } }))).toEqual({ low: 71, high: 77, kind: "ci95" });
  expect(runInterval(run("b", { value: 50, uncertainty: { kind: "sd", halfWidth: 2 } }))).toEqual({ low: 48, high: 52, kind: "sd" });
  expect(runInterval(run("c", { value: 50, stderr: 1 }))).toEqual({ low: 49, high: 51, kind: "stderr" });
  expect(runInterval(run("d"))).toBeNull();
  expect(spreadSummary([run("a"), run("b", { stderr: 1 })])).toMatchObject({ kinds: ["stderr"], count: 1 });
  expect(spreadSummary([run("a")])).toBeNull();
});

test("model page experimental rows name the spread, sample unit and cost", async () => {
  const { formatExperimentalCost, formatExperimentalRange, formatExperimentalSamples, formatExperimentalSpread } = await import("./model-pages");
  const base = { benchmark: "DeepSWE", benchmarkSlug: "deepswe", setting: "high", metric: "Pass@1", score: 0.74, unit: "fraction" as const, low: 0.7125, high: 0.7698, games: null, sourceLink: null };
  const row = { ...base, uncertainty: { kind: "ci95" as const, low: 0.7125, high: 0.7698 }, samples: { count: 4, unit: "runs" }, costUsdPerTask: 4.429 };
  expect(formatExperimentalSpread(row)).toBe("95% CI 71.3 to 77.0%");
  expect(formatExperimentalRange(row)).toBe("71.3 to 77.0%");
  expect(formatExperimentalSamples(row)).toBe("4 runs");
  expect(formatExperimentalCost(row)).toBe("$4.43 per task");
  expect(formatExperimentalCost({ ...base, costUsdTotal: 0 })).toBeNull();
  expect(formatExperimentalSpread(base)).toBeNull();
});

test("a run's level reads beside its name, once", () => {
  const level = (modelName: string, conditions: BenchmarkRun["conditions"]) => runNameParts(run("a", { modelName, conditions })).effort;
  expect(level("gpt-6-astra", { reasoningEffort: "xhigh" })).toBe("Extra high");
  expect(level("claude-opus-4.8", { reasoningEffort: "none" })).toBe("Non-reasoning");
  expect(level("GPT 6.3 Astra", { configuration: "Max reasoning" })).toBe("Max");
  expect(level("Claude Opus 5.6 (High)", { reasoningEffort: "max" })).toBe("High");
  expect(level("Claude Fable 5.1 Max Effort", { reasoningEffort: "Max" })).toBeNull();
  expect(level("qwen4-max", { reasoningEffort: "max" })).toBe("Max");
  expect(level("MiniMax M4", { reasoningEffort: "max" })).toBe("Max");
  expect(level("openai/gpt-5.4-nano", null)).toBeNull();
  expect(level("gpt-6-astra", { reasoningEffort: "unknown" })).toBeNull();
});

test("settings every run shares are said once, and each row keeps what sets it apart", () => {
  const runs = [
    run("a", { conditions: { harness: "mini", reasoningEffort: "max", temperature: 1 } }),
    run("b", { conditions: { harness: "mini", reasoningEffort: "high" } }),
  ];
  const { shared, own } = splitConditions(runs);
  expect(shared).toBe("harness mini");
  expect(runs.map(own)).toEqual(["temperature 1", null]);
  // A name that states another level than the setting keeps the setting in view.
  const clash = run("c", { modelName: "Claude Opus 5.6 (High)", conditions: { harness: "mini", reasoningEffort: "max" } });
  expect(splitConditions([...runs, clash]).own(clash)).toBe("reasoning level max");
  // Epoch AI's files spell the setting out, and the name already has it.
  const epoch = [run("e", { modelName: "Claude Opus 5.6 (xhigh)", conditions: { "Reasoning level": "Extra High" } }), run("f", { modelName: "GPT-6.3 Astra (max)", conditions: { "Reasoning effort": "max" } })];
  expect(epoch.map(splitConditions(epoch).own)).toEqual([null, null]);
  // A run with nothing recorded shares nothing, and nothing is filled in for it.
  const bare = run("d");
  expect(splitConditions([...runs, bare]).shared).toBeNull();
  expect(splitConditions([...runs, bare]).own(bare)).toBeNull();
  expect(splitConditions([]).shared).toBeNull();
});
