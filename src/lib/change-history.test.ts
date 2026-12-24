import { afterAll, expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildChangeHistory, lastOfEachDay, parseChangeHistory, readChangeHistory } from "./change-history";
import type { HistoryRun, HistoryVersion } from "./change-log-diff";
import { readFileHistory } from "./change-log-history";

const dir = mkdtempSync(join(tmpdir(), "change-history-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const run = (model: string, score: number): HistoryRun => ({ benchmarkSlug: "hle", benchmarkName: "HLE", model, score, unit: "fraction", version: null, metric: "Score", conditions: null });
const version = (fetchedAt: string, runs: HistoryRun[]): HistoryVersion => ({ source: "epoch-ai", fetchedAt, runs });
const versions = [
  version("2026-10-01T01:00:00Z", [run("A", 0.5)]),
  version("2026-10-02T01:00:00Z", [run("A", 0.6)]),
  version("2026-10-02T13:00:00Z", [run("A", 0.55), run("B", 0.7)]),
];

test("a day is its last retrieval, so a score that moves twice in a day is one revision", () => {
  expect(lastOfEachDay(versions).map((item) => item.fetchedAt)).toEqual(["2026-10-01T01:00:00Z", "2026-10-02T13:00:00Z"]);
  const [source] = buildChangeHistory([versions]).sources;
  expect(source.revisions).toMatchObject([{ model: "A", before: 0.5, after: 0.55 }]);
  expect(source.newResults).toMatchObject([{ benchmarkSlug: "hle", newBenchmark: false, results: [{ model: "B", rank: 1, of: 2 }] }]);
});

test("the same history always builds the same file, whatever order it is read in", () => {
  const livebench = versions.map((item) => ({ ...item, source: "livebench" }));
  expect(JSON.stringify(buildChangeHistory([versions, livebench]))).toBe(JSON.stringify(buildChangeHistory([livebench, versions])));
  expect(() => buildChangeHistory([[]])).toThrow("No dated snapshot versions");
});

test("a written history reads back whole; a missing or damaged one is unknown", async () => {
  const history = buildChangeHistory([versions]), file = join(dir, "history.json");
  writeFileSync(file, JSON.stringify(history));
  expect(await readChangeHistory(file)).toEqual(history);
  expect(await readChangeHistory(join(dir, "absent.json"))).toBeNull();
  writeFileSync(file, JSON.stringify(history).slice(0, -20));
  expect(await readChangeHistory(file)).toBeNull();
  const damaged = JSON.parse(JSON.stringify(history).replace('"score":0.7', '"score":null'));
  expect(damaged).not.toEqual(history);
  expect(parseChangeHistory(damaged)).toBeNull();
  expect(parseChangeHistory({ ...history, sources: [] })).toBeNull();
});

test("the committed file is valid and holds revisions and new results", async () => {
  const history = await readChangeHistory();
  expect(history).not.toBeNull();
  expect(history!.sources.some((source) => source.revisions.length > 0)).toBe(true);
  expect(history!.sources.some((source) => source.newResults.length > 0)).toBe(true);
});

test("a shallow clone refuses to pass off its one version as the history", async () => {
  const git = (cwd: string, ...args: string[]) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false", ...args], { cwd, stdio: "ignore" });
  const full = join(dir, "full"), shallow = join(dir, "shallow");
  execFileSync("git", ["init", "-q", full]);
  for (const item of versions) { writeFileSync(join(full, "s.json"), JSON.stringify(item)); git(full, "add", "s.json"); git(full, "commit", "-qm", item.fetchedAt); }
  git(dir, "clone", "-q", "--depth", "1", `file://${full}`, shallow);
  const read = (cwd: string) => readFileHistory("s.json", (raw) => raw as HistoryVersion, cwd);
  expect((await read(full)).map((item) => item.fetchedAt)).toEqual(versions.map((item) => item.fetchedAt));
  await expect(read(shallow)).rejects.toThrow("shallow clone");
});
