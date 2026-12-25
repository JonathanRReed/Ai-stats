/// <reference types="bun" />

import { expect, test } from "bun:test";
import {
  formatDataDate,
  formatIsoDay,
  getFreshnessUpdatedAt,
  mergeSourceFreshness,
  resolveSourceFreshness,
  type SourceFreshness,
  type SourceFreshnessInput,
} from "./data-freshness";

const now = new Date("2026-09-01T12:00:00.000Z");

test('empty selected benchmark evidence cannot inherit a healthy database timestamp', () => {
  const empty = resolveSourceFreshness({ sourceKey: 'simplebench', displayName: 'SimpleBench' }, now);
  const healthy = resolveSourceFreshness({ sourceKey: 'simplebench', displayName: 'SimpleBench', lastObservedAt: now }, now);
  expect(mergeSourceFreshness([empty], [healthy], ['simplebench'])[0].status).toBe('unavailable');
  expect(mergeSourceFreshness([empty], [healthy], ['simplebench'])[0].lastObservedAt).toBeNull();
});

test("newer published observations do not inherit old database coverage", () => {
  const published = resolveSourceFreshness({ sourceKey: 'epoch-ai', displayName: 'Epoch AI', lastObservedAt: '2026-09-02', lastSuccessfulRunAt: '2026-09-02', coverageLabel: '5687 runs' });
  const database = resolveSourceFreshness({ sourceKey: 'epoch-ai', displayName: 'Epoch AI', lastObservedAt: '2026-04-25', lastSuccessfulRunAt: '2026-09-01', coverageLabel: '3447 runs' });
  expect(mergeSourceFreshness([published], [database])[0].coverageLabel).toBe('5687 runs');
  expect(mergeSourceFreshness([published], [{ ...database, status: 'failed' }])[0].status).toBe('failed');
  expect(mergeSourceFreshness([database], [published])[0]).toEqual(published);
});

const source = (overrides: Partial<SourceFreshnessInput> = {}): SourceFreshnessInput => ({
  sourceKey: "artificial-analysis",
  displayName: "Artificial Analysis",
  lastObservedAt: "2026-09-01T11:00:00.000Z",
  lastSuccessfulRunAt: "2026-09-01T11:00:00.000Z",
  coverageLabel: "320 models",
  ...overrides,
});

test("resolveSourceFreshness marks a recent successful source healthy", () => {
  expect(resolveSourceFreshness(source(), now)).toMatchObject({
    status: "healthy",
    ageDays: 0,
    message: "Current source snapshot is available.",
  });
});

test("resolveSourceFreshness marks an old successful source stale", () => {
  expect(
    resolveSourceFreshness(
      source({
        lastObservedAt: "2026-08-01T12:00:00.000Z",
        lastSuccessfulRunAt: "2026-08-01T12:00:00.000Z",
      }),
      now,
    ),
  ).toMatchObject({
    status: "stale",
    ageDays: 31,
    message: "Last successful source snapshot is older than 8 hours.",
  });
});

test('successfully re-importing retained PoliBench evidence does not make it fresh', () => {
  expect(resolveSourceFreshness(source({
    sourceKey: 'polibench',
    lastObservedAt: '2026-08-01T12:00:00.000Z',
    lastSuccessfulRunAt: '2026-09-01T12:00:00.000Z',
    status: 'healthy',
  }), now)).toMatchObject({ status: 'stale', ageDays: 31 });
});

test("resolveSourceFreshness uses the last successful run for staleness after a newer failed observation", () => {
  expect(
    resolveSourceFreshness(
      source({
        status: "failed",
        lastObservedAt: "2026-09-01T11:00:00.000Z",
        lastSuccessfulRunAt: "2026-08-01T12:00:00.000Z",
      }),
      now,
    ),
  ).toMatchObject({
    status: "failed",
    ageDays: 31,
  });
});

test("resolveSourceFreshness retains a partial ingestion receipt", () => {
  expect(
    resolveSourceFreshness(
      source({ status: "partial", statusMessage: "12 records were unavailable." }),
      now,
    ),
  ).toMatchObject({
    status: "partial",
    message: "12 records were unavailable.",
  });
});

test("resolveSourceFreshness marks disabled and timestamp-free sources unavailable", () => {
  expect(resolveSourceFreshness(source({ status: 'unavailable' }), now).status).toBe('unavailable');
  expect(
    resolveSourceFreshness(source({ isEnabled: false }), now),
  ).toMatchObject({
    status: "unavailable",
    message: "This source is not enabled.",
  });

  expect(
    resolveSourceFreshness(
      source({ lastObservedAt: null, lastSuccessfulRunAt: null }),
      now,
    ),
  ).toMatchObject({
    status: "unavailable",
    message: "No source snapshot is available yet.",
  });
});

test("getFreshnessUpdatedAt preserves the newest source observation instead of a newer successful receipt", () => {
  const sources: SourceFreshness[] = [
    {
      sourceKey: "artificial-analysis",
      displayName: "Artificial Analysis",
      status: "healthy",
      lastObservedAt: new Date("2026-08-30T12:00:00.000Z"),
      lastSuccessfulRunAt: new Date("2026-09-01T12:00:00.000Z"),
      coverageLabel: "320 models",
      ageDays: 0,
      message: "Current source snapshot is available.",
    },
    {
      sourceKey: "epoch-ai",
      displayName: "Epoch AI",
      status: "healthy",
      lastObservedAt: new Date("2026-09-01T11:00:00.000Z"),
      lastSuccessfulRunAt: new Date("2026-09-01T11:00:00.000Z"),
      coverageLabel: "1,000 observations",
      ageDays: 1,
      message: "Current source snapshot is available.",
    },
  ];

  expect(getFreshnessUpdatedAt(sources)?.toISOString()).toBe(
    "2026-09-01T11:00:00.000Z",
  );
});

test('AA health marks a nine-hour snapshot stale under the deployed four-hour schedule', () => {
  expect(resolveSourceFreshness(source({
    lastObservedAt: '2026-09-01T03:00:00Z', lastSuccessfulRunAt: '2026-09-01T03:00:00Z',
  }), now)).toMatchObject({status: 'stale', ageDays: 0});
});
test('Epoch retrieval can be healthy with an old evaluation date in a separate receipt', () => {
  expect(resolveSourceFreshness(source({
    sourceKey: 'epoch-ai', lastObservedAt: '2020-01-01T00:00:00Z',
    lastSuccessfulRunAt: '2026-09-01T11:00:00Z', fetchedAt: '2026-09-01T11:00:00Z',
  }), now)).toMatchObject({status: 'healthy'});
});

test('a line that names one source never carries the newest date of every source', async () => {
  const pages = [...new Bun.Glob('src/{pages,components}/**/*.astro').scanSync('.')];
  expect(pages.length).toBeGreaterThan(20);
  for (const path of pages) expect(await Bun.file(path).text(), path).not.toMatch(/formatDataDate\([^)]*updatedAt/);
  expect(await Bun.file('src/pages/models/index.astro').text()).toContain('formatDataDate(freshness.aaLastSeen)');
});

test('formatDataDate and formatIsoDay follow the Pacific reading-date rule and keep plain days in UTC', () => {
  expect(formatDataDate(new Date('2026-12-25T01:44:00Z'))).toBe('Dec 24, 2026');
  expect(formatDataDate(new Date('2026-12-25T00:00:00Z'))).toBe('Dec 25, 2026');
  expect(formatDataDate(null)).toBeNull();
  expect(formatIsoDay('2026-12-25T01:44:00Z')).toBe('Dec 24, 2026');
  expect(formatIsoDay('2026-12-25 01:44:00+00')).toBe('Dec 24, 2026');
  expect(formatIsoDay('2026-12-25')).toBe('Dec 25, 2026');
  expect(formatIsoDay('not-a-date')).toBe('not-a-date');
  expect(formatIsoDay(null)).toBeNull();
});
