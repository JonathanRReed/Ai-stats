import { expect, test } from "bun:test";
import { daysToFreeze, emptyStreak, parseStreak, recordDay, seedStreak, settleStreak, type SetStreak, streakLine } from "./daily-streak";

const playDays = (from: number, to: number, start: SetStreak = emptyStreak()) => {
  let streak = start;
  for (let day = from; day <= to; day++) streak = recordDay(streak, day);
  return streak;
};

test("a streak counts days with a finished daily, once each", () => {
  const streak = playDays(10, 12);
  expect(streak).toMatchObject({ current: 3, best: 3, lastDay: 12, freezes: 0 });
  expect(recordDay(streak, 12)).toBe(streak);
  expect(recordDay(streak, 11)).toBe(streak);
});

test("every seventh counted day earns a freeze, two at most", () => {
  expect(playDays(1, 6).freezes).toBe(0);
  expect(playDays(1, 7).freezes).toBe(1);
  expect(playDays(1, 14).freezes).toBe(2);
  expect(playDays(1, 30).freezes).toBe(2);
  expect(daysToFreeze(playDays(1, 5))).toBe(2);
  expect(daysToFreeze(playDays(1, 8))).toBe(6);
  expect(daysToFreeze(playDays(1, 14))).toBeNull();
});

test("a freeze covers a missed day on its own, holds the count and says so", () => {
  const week = playDays(1, 7);
  const back = settleStreak(week, 9);
  expect(back).toMatchObject({ current: 7, freezes: 0, lastDay: 8, frozen: { days: [8], on: 9 } });
  // Settling again the same day changes nothing; the next day the notice is gone.
  expect(settleStreak(back, 9)).toBe(back);
  expect(settleStreak(recordDay(back, 9), 10).frozen).toBeNull();
  // The frozen day added nothing: day 9 makes eight, not nine.
  expect(recordDay(back, 9)).toMatchObject({ current: 8, best: 8, lastDay: 9 });
  expect(recordDay(week, 9).current).toBe(8);
});

test("two freezes cover two days, and a longer gap ends the run without spending them", () => {
  const fortnight = playDays(1, 14);
  expect(settleStreak(fortnight, 17)).toMatchObject({ current: 14, freezes: 0, frozen: { days: [15, 16] } });
  const gone = settleStreak(fortnight, 18);
  expect(gone).toMatchObject({ current: 0, best: 14, freezes: 2, frozen: null });
  expect(recordDay(gone, 18)).toMatchObject({ current: 1, best: 14, freezes: 2 });
});

test("no freeze, no bridge", () => {
  expect(settleStreak(playDays(1, 3), 5).current).toBe(0);
  expect(settleStreak(playDays(1, 3), 4)).toMatchObject({ current: 3, lastDay: 3 });
  expect(settleStreak(emptyStreak(), 40)).toEqual(emptyStreak());
});

test("the first set streak is built from what the browser already holds", () => {
  const dot = { currentStreak: 2, maxStreak: 5, lastDay: 30 };
  // Days 28 to 31 had a finished daily; the dot stats only know about the dot.
  expect(seedStreak([12, 13, 28, 29, 30, 31], dot)).toMatchObject({ current: 4, best: 5, lastDay: 31, freezes: 0 });
  expect(seedStreak([], dot)).toMatchObject({ current: 2, best: 5, lastDay: 30 });
  expect(seedStreak([1, 2, 3, 4, 5, 6, 7, 8], { currentStreak: 0, maxStreak: 0, lastDay: null })).toMatchObject({ current: 8, best: 8, freezes: 1 });
  expect(seedStreak([], { currentStreak: 0, maxStreak: 0, lastDay: null })).toEqual(emptyStreak());
});

test("a stored streak is read defensively", () => {
  expect(parseStreak(null)).toBeNull();
  expect(parseStreak("{bad")).toBeNull();
  expect(parseStreak(JSON.stringify({ current: 3, best: -1, lastDay: 9, freezes: 9, frozen: { days: ["x"], on: 1 } }))).toEqual({ current: 3, best: 0, lastDay: 9, freezes: 2, frozen: null });
});

test("the finishing line looks forward, and says when a freeze is near or earned", () => {
  const streak = (current: number, freezes = 0) => ({ ...emptyStreak(), current, freezes });
  expect(streakLine(streak(1), false)).toBe("Today counts. Streak 1, tomorrow makes 2.");
  expect(streakLine(streak(5), true)).toBe("Set done. Streak 5, tomorrow makes 6. A freeze in 2 days.");
  expect(streakLine(streak(7, 1), true)).toBe("Set done. 7 days in a row earned a freeze.");
  // Both slots full: no countdown to a freeze that cannot arrive.
  expect(streakLine(streak(19, 2), false)).toBe("Today counts. Streak 19, tomorrow makes 20.");
});
