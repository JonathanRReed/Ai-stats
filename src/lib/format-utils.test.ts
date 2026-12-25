/// <reference types="bun" />

import { expect, test } from "bun:test";
import { formatDay, formatIndex, formatPoints, formatScore, formatTPS } from "./format-utils";

test("composite indexes retain points without percentage scaling", () => {
  expect(formatIndex(65.7)).toBe("65.7");
  expect(formatIndex(0.8)).toBe("0.8");
  expect(formatIndex(0)).toBe("0");
  for (const value of [null, undefined, "", " ", Number.NaN, Infinity]) expect(formatIndex(value)).toBe("N/A");
});

test("formatScore renders zero as benchmark evidence and keeps missing values unavailable", () => {
  expect(formatScore(0)).toBe("0.0%");
  expect(formatScore("0")).toBe("0.0%");
  expect(formatScore(null)).toBe("N/A");
  expect(formatScore(undefined)).toBe("N/A");
  expect(formatScore(Number.NaN)).toBe("N/A");
});

test("a whole number from the publisher is never padded with a digit it did not give", () => {
  expect(formatIndex(65)).toBe("65");
  expect(formatIndex("65")).toBe("65");
  expect(formatPoints(28.2)).toBe("28.2");
  expect(formatPoints(69.82)).toBe("69.8");
  expect(formatTPS(142)).toBe("142");
});

test("formatDay formats timestamped readings in America/Los_Angeles and keeps plain days and midnight UTC in UTC", () => {
  // After the 01:37 UTC refresh, still the previous evening in US Pacific time.
  expect(formatDay("2026-12-25T01:44:00Z")).toBe("Dec 24, 2026");
  expect(formatDay("2026-12-25 01:44:00+00")).toBe("Dec 24, 2026");
  expect(formatDay("2026-12-25 01:44:00.123456+00")).toBe("Dec 24, 2026");
  expect(formatDay(new Date("2026-12-25T01:44:00Z"))).toBe("Dec 24, 2026");

  // Winter (PST = UTC-8): 07:30 UTC is 23:30 the day before; 08:30 UTC is 00:30 the same day.
  expect(formatDay("2026-12-25T07:30:00Z")).toBe("Dec 24, 2026");
  expect(formatDay("2026-12-25T08:30:00Z")).toBe("Dec 25, 2026");

  // Summer (PDT = UTC-7): 06:30 UTC is 23:30 the day before; 07:30 UTC is 00:30 the same day.
  expect(formatDay("2026-07-15T06:30:00Z")).toBe("Jul 14, 2026");
  expect(formatDay("2026-07-15T07:30:00Z")).toBe("Jul 15, 2026");

  // Plain days and exact midnight UTC represent a day stated by a source and stay in UTC.
  expect(formatDay("2026-12-25")).toBe("Dec 25, 2026");
  expect(formatDay("2026-12-25T00:00:00Z")).toBe("Dec 25, 2026");
  expect(formatDay("2026-12-25T00:00:00.000Z")).toBe("Dec 25, 2026");
  expect(formatDay("2026-12-25 00:00:00+00")).toBe("Dec 25, 2026");
  expect(formatDay(new Date("2026-12-25T00:00:00Z"))).toBe("Dec 25, 2026");
  expect(formatDay("2026-07-15")).toBe("Jul 15, 2026");
  expect(formatDay("2026-07-15T00:00:00Z")).toBe("Jul 15, 2026");
});

test("a date nobody can read is shown as stored and never throws", () => {
  for (const stored of ["soon", "2026-13-45", "Q4 2026"]) expect(formatDay(stored)).toBe(stored);
  expect(formatDay("")).toBe("Not recorded");
  expect(formatDay(new Date("soon"))).toBe("Not recorded");
  expect(formatDay("soon", "Unknown")).toBe("Unknown");
});
