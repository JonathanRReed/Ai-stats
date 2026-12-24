import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { TASK_IDENTITIES } from './task-identities';
import { buildTaskEntries, mergeTaskMetric, splitAaName, TASK_SOURCES, unreviewedLookalikes, type PublisherTaskRows, type TaskEntry, type TaskSourceKey } from './task-sources';

const A = 'artificial-analysis', B = 'terminal-bench', C = 'deepswe';
const make = (model: number, values: Partial<Record<TaskSourceKey, number>>): TaskEntry => ({
  key: 'm' + model, name: 'm' + model, level: null, values: Object.fromEntries(Object.entries(values).map(([key, cost]) => [key, { cost }])),
});
const publishers = Object.fromEntries(['terminal-bench', 'deepswe', 'vals-finance-agent', 'vals-vibe-code'].map((key) =>
  [key, JSON.parse(readFileSync(`public/data/publisher-benchmarks/${key}.json`, 'utf8')).records])) as PublisherTaskRows;

describe('merge', () => {
  test('recovers the models when one source ran only the cheap ones', () => {
    // True costs 1..12. A is as is, B is 10 times dearer and saw only the six cheapest.
    const entries = Array.from({ length: 12 }, (_, i) => make(i + 1, { [A]: i + 1, ...(i < 6 ? { [B]: (i + 1) * 10 } : {}), ...(i > 3 ? { [C]: (i + 1) / 2 } : {}) }));
    const { ranked, single } = mergeTaskMetric(entries, [A, B, C], 'cost');
    const all = [...ranked, ...single], cost = (n: number) => all.find((row) => row.key === 'm' + n)!.ratio;
    for (let n = 2; n <= 12; n += 1) expect(cost(n) / cost(1)).toBeCloseTo(n, 6);
    for (const row of ranked) expect(row.high / row.low).toBeCloseTo(1, 6);
  });
  test('ranks only models with two or more sources and centres on their middle', () => {
    const entries = [...Array.from({ length: 7 }, (_, i) => make(i + 1, { [A]: 2 ** i, [B]: 3 * 2 ** i })), make(9, { [A]: 0.001 })];
    const merged = mergeTaskMetric(entries, [A, B], 'cost');
    expect(merged.ranked).toHaveLength(7);
    expect(merged.ranked[3].ratio).toBeCloseTo(1, 8);
    expect(merged.single.map((row) => row.key)).toEqual(['m9']);
    expect(merged.ranked[0].sources).toHaveLength(2);
  });
  test('keeps out a source that shares too few models, and says so', () => {
    const entries = [...Array.from({ length: 8 }, (_, i) => make(i, { [A]: i + 1, [B]: i + 2 })), make(20, { [A]: 1, [C]: 5 }), make(21, { [C]: 5 })];
    const merged = mergeTaskMetric(entries, [A, B, C], 'cost');
    expect(merged.sources).toEqual([A, B]);
    expect(merged.single.some((row) => row.key === 'm21')).toBe(false);
  });
  test('gives nothing for one source: its real numbers are the view', () => {
    expect(mergeTaskMetric([make(1, { [A]: 1 })], [A], 'cost')).toEqual({ ranked: [], single: [], sources: [] });
  });
});

describe('joining', () => {
  test('reads the level from the bracket and leaves other brackets in the name', () => {
    expect(splitAaName('Claude Opus 5.5 (Max, Default Fallback)')).toEqual({ name: 'Claude Opus 5.5', level: 'max' });
    expect(splitAaName('GPT-6 Luna (Non-reasoning)')).toEqual({ name: 'GPT-6 Luna', level: 'none' });
    expect(splitAaName('Ergo 1.0 (12/11/26)')).toEqual({ name: 'Ergo 1.0 (12/11/26)', level: null });
  });
  test('never joins two levels, or a name nobody reviewed', () => {
    const aa = [{ name: 'Claude Opus 5.6 (Max, Default Fallback)', cost: 5, seconds: null, outputTokens: null }, { name: 'New Model', cost: 1, seconds: null, outputTokens: null }];
    const vals = { 'vals-vibe-code': [
      { modelId: 'anthropic/claude-opus-5-6', label: 'Claude Opus 5.6', costUsdPerTask: 6, conditions: { reasoningEffort: 'high' } },
      { modelId: 'x/new-model', label: 'New Model', costUsdPerTask: 2, conditions: {} },
    ] };
    const entries = buildTaskEntries(aa, vals);
    expect(entries).toHaveLength(4);
    expect(entries.every((entry) => Object.keys(entry.values).length === 1)).toBe(true);
    expect(unreviewedLookalikes(aa, vals)).toEqual(['aa: New Model, vals: New Model']);
  });
  test('drops zeros and missing values instead of showing them as free', () => {
    const [entry] = buildTaskEntries([{ name: 'X', cost: 0, seconds: 12, outputTokens: null }], {});
    expect(entry.values).toEqual({ 'artificial-analysis': { seconds: 12 } });
  });
  test('divides Terminal-Bench totals by its trials', () => {
    const [entry] = buildTaskEntries([], { 'terminal-bench': [{ label: 'X', totalCostUsd: 330, totalTokens: 660, conditions: { trials: 330 } }] });
    expect(entry.values['terminal-bench']).toEqual({ cost: 1, totalTokens: 2 });
  });
  test('the reviewed list names each source row once', () => {
    for (const field of ['aa', 'terminalBench', 'deepswe', 'vals'] as const) {
      const ids = TASK_IDENTITIES.flatMap((identity) => identity[field] ?? []);
      expect(new Set(ids).size).toBe(ids.length);
    }
    expect(new Set(TASK_IDENTITIES.map((identity) => identity.name)).size).toBe(TASK_IDENTITIES.length);
  });
  test('the published files give every source the measures it is said to have', () => {
    const entries = buildTaskEntries([], publishers);
    for (const source of TASK_SOURCES.slice(1)) for (const metric of source.metrics)
      expect(entries.filter((entry) => entry.values[source.key]?.[metric] !== undefined).length).toBeGreaterThan(20);
  });
});
