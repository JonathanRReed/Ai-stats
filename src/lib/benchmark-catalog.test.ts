/// <reference types="bun" />

import { expect, test } from "bun:test";
import {
  getEpochBenchmarkAttribution,
  getEpochBenchmarksWithRuns,
  getFeaturedEpochBenchmarkSlugs,
  resolveEpochRunSource,
} from "./benchmark-catalog";
import type { EpochBenchmark, EpochBenchmarkRun } from "./supabase";

const benchmark = (
  slug: string,
  name: string,
): EpochBenchmark => ({
  id: slug,
  slug,
  name,
  description: null,
  source: null,
});

const run = (
  benchmarkSlug: string,
  score: number | null,
  overrides: Partial<EpochBenchmarkRun> = {},
): EpochBenchmarkRun => ({
  id: `${benchmarkSlug}:${String(score)}`,
  model_version: "model-v1",
  benchmark_id: benchmarkSlug,
  score,
  release_date: null,
  organization: null,
  country: null,
  stderr: null,
  score_metric: null,
  source_name: null,
  source_link: null,
  benchmark_name: undefined,
  benchmark_slug: benchmarkSlug,
  ...overrides,
});

test("getEpochBenchmarksWithRuns drops unrated benchmarks and keeps scored ones in benchmark priority order", () => {
  const benchmarks = [
    benchmark("webdev_arena_external", "WebDev Arena"),
    benchmark("simplebench_external", "SimpleBench"),
    benchmark("archival_only", "Archival Only"),
  ];

  const scoredBenchmarks = getEpochBenchmarksWithRuns(benchmarks, [
    run("archival_only", null),
    run("webdev_arena_external", 0.71),
    run("simplebench_external", 0.83),
  ]);

  expect(scoredBenchmarks.map((item) => item.slug)).toEqual([
    "simplebench_external",
    "webdev_arena_external",
  ]);
});

test("the featured order drops stopped and superseded benchmarks", () => {
  const benchmarks = [
    benchmark("gpqa_diamond", "GPQA Diamond"),
    benchmark("aider_polyglot_external", "Aider Polyglot"),
    { ...benchmark("frontiermath", "FrontierMath"), metadata: { superseded_by: "FrontierMath v2" } },
  ];
  const runs = [
    run("gpqa_diamond", 0.5, { release_date: "2026-03-01" }),
    run("gpqa_diamond", 0.6, { release_date: "2026-06-12" }),
    run("aider_polyglot_external", 0.7, { release_date: "2026-06-11" }),
    run("frontiermath", 0.8, { release_date: "2026-12-01" }),
  ];
  const featured = getFeaturedEpochBenchmarkSlugs(benchmarks, runs, "2026-12-09T23:59:59Z");
  expect(featured).toEqual(["gpqa_diamond"]);
});

test("getEpochBenchmarkAttribution uses benchmark-specific fallbacks before generic row metadata", () => {
  const terminalBenchmark = benchmark(
    "terminalbench_external",
    "TerminalBench",
  );
  const terminalAttribution = getEpochBenchmarkAttribution(terminalBenchmark, [
    run("terminalbench_external", 0.92, {
      source_name: "A newer source name",
      source_link: "https://example.invalid/terminal",
    }),
  ]);

  expect(terminalAttribution).toEqual({
    sourceName: "Terminal-Bench Leaderboard",
    sourceUrl: "https://www.tbench.ai/leaderboard/terminal-bench/2.0",
    viaName: "Epoch AI Benchmarking Hub",
    viaUrl: "https://epoch.ai/benchmarks",
    license: "Apache 2.0 subset via Epoch export",
    licenseUrl: "https://www.apache.org/licenses/LICENSE-2.0",
  });

  const customBenchmark = benchmark("custom_benchmark", "Custom Benchmark");
  const customAttribution = getEpochBenchmarkAttribution(customBenchmark, [
    run("custom_benchmark", 0.5, {
      source_name: "External Lab",
      source_link: "https://example.invalid/custom",
    }),
  ]);

  expect(customAttribution).toEqual({
    sourceName: "External Lab",
    sourceUrl: "https://example.invalid/custom",
    viaName: "Epoch AI Benchmarking Hub",
    viaUrl: "https://epoch.ai/benchmarks",
    license: "CC BY, with Apache 2.0 for Aider Polyglot and Terminal-Bench subsets",
  });
});

test("resolveEpochRunSource and getEpochBenchmarkAttribution replace dead VPCT and Inflection-1 URLs", () => {
  expect(resolveEpochRunSource("VPCT leaderboard", "https://cbrower.dev/vpct/")).toEqual({
    sourceName: "Epoch AI VPCT benchmark",
    sourceUrl: "https://epoch.ai/benchmarks/vpct",
  });
  expect(resolveEpochRunSource("Inflection-1", "https://inflection.ai/blog/inflection-1")).toEqual({
    sourceName: "Inflection-1",
    sourceUrl: null,
  });

  const vpctBenchmark = benchmark("vpct_external", "VPCT");
  expect(
    getEpochBenchmarkAttribution(vpctBenchmark, [
      run("vpct_external", 0.91, {
        source_name: "VPCT leaderboard",
        source_link: "https://cbrower.dev/vpct",
      }),
    ]),
  ).toEqual({
    sourceName: "Epoch AI VPCT benchmark",
    sourceUrl: "https://epoch.ai/benchmarks/vpct",
    viaName: "Epoch AI Benchmarking Hub",
    viaUrl: "https://epoch.ai/benchmarks",
    license: "CC BY, with Apache 2.0 for Aider Polyglot and Terminal-Bench subsets",
  });
});
