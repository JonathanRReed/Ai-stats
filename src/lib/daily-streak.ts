/**
 * One streak for the whole Today set. A day counts when at least one daily is finished on it.
 * Every seventh counted day earns a freeze, two at most. A freeze covers a missed day on its own:
 * the streak holds, and the frozen day adds nothing to the count. Pure: callers pass the day in.
 */
export const FREEZE_EVERY = 7;
export const FREEZE_MAX = 2;

export type SetStreak = {
  current: number;
  best: number;
  /** The last day counted, or covered by a freeze. */
  lastDay: number | null;
  freezes: number;
  /** Days a freeze covered, and the day the player was told. */
  frozen: { days: number[]; on: number } | null;
};

export const emptyStreak = (): SetStreak => ({ current: 0, best: 0, lastDay: null, freezes: 0, frozen: null });

/** Brings a stored streak up to `today`: spends freezes on the days missed, or ends the run. */
export function settleStreak(streak: SetStreak, today: number): SetStreak {
  const frozen = streak.frozen && streak.frozen.on === today ? streak.frozen : null;
  const missed = streak.lastDay === null ? 0 : today - 1 - streak.lastDay;
  if (missed <= 0 || !streak.current) return frozen === streak.frozen ? streak : { ...streak, frozen };
  // Freezes that cannot save the run are kept for the next one.
  if (missed > streak.freezes) return { ...streak, current: 0, frozen: null };
  const days = Array.from({ length: missed }, (_, index) => streak.lastDay! + 1 + index);
  return { ...streak, lastDay: today - 1, freezes: streak.freezes - missed, frozen: { days, on: today } };
}

/** Counts `day`. A day already counted or covered changes nothing. */
export function recordDay(streak: SetStreak, day: number): SetStreak {
  if (streak.lastDay !== null && day <= streak.lastDay) return streak;
  const settled = settleStreak(streak, day);
  const current = settled.current && settled.lastDay === day - 1 ? settled.current + 1 : 1;
  const freezes = current % FREEZE_EVERY === 0 ? Math.min(FREEZE_MAX, settled.freezes + 1) : settled.freezes;
  return { ...settled, current, best: Math.max(settled.best, current), lastDay: day, freezes };
}

/** Counted days until the next freeze, or null when both slots are full. */
export const daysToFreeze = (streak: SetStreak): number | null =>
  streak.freezes >= FREEZE_MAX ? null : FREEZE_EVERY - (streak.current % FREEZE_EVERY);

/**
 * What finishing a daily just did, in one line. Looks forward to tomorrow and never warns of a loss.
 * `setDone` is true once every daily of the day is finished.
 */
export function streakLine(streak: SetStreak, setDone: boolean): string {
  const { current } = streak;
  const lead = setDone ? 'Set done.' : 'Today counts.';
  if (current > 0 && current % FREEZE_EVERY === 0 && streak.freezes > 0) return `${lead} ${current} days in a row earned a freeze.`;
  const toFreeze = daysToFreeze(streak);
  const tail = toFreeze !== null && toFreeze <= 3 ? ` A freeze in ${toFreeze} ${toFreeze === 1 ? 'day' : 'days'}.` : '';
  return `${lead} Streak ${current}, tomorrow makes ${current + 1}.${tail}`;
}

type Earlier = { currentStreak: number; maxStreak: number; lastDay: number | null };
/**
 * Builds the first set streak from what the browser already holds: the days a daily was finished
 * on, and the Name the dot stats. Nothing already earned is lost.
 */
export function seedStreak(finishedDays: number[], dot: Earlier): SetStreak {
  const days = [...new Set(dot.lastDay === null ? finishedDays : [...finishedDays, dot.lastDay])].sort((a, b) => a - b);
  if (!days.length) return { ...emptyStreak(), best: dot.maxStreak };
  let run = 0, longest = 0;
  days.forEach((day, index) => {
    run = index && day === days[index - 1] + 1 ? run + 1 : 1;
    longest = Math.max(longest, run);
  });
  const last = days[days.length - 1];
  const current = dot.lastDay === last ? Math.max(run, dot.currentStreak) : run;
  return { current, best: Math.max(longest, dot.maxStreak, current), lastDay: last, freezes: Math.min(FREEZE_MAX, Math.floor(current / FREEZE_EVERY)), frozen: null };
}

export function parseStreak(raw: string | null): SetStreak | null {
  try {
    const value = raw ? (JSON.parse(raw) as Partial<SetStreak>) : null;
    if (!value || typeof value !== 'object') return null;
    const count = (input: unknown) => (Number.isInteger(input) && (input as number) >= 0 ? (input as number) : 0);
    const frozen = value.frozen && Array.isArray(value.frozen.days) && value.frozen.days.every(Number.isInteger) && Number.isInteger(value.frozen.on) ? value.frozen : null;
    return {
      current: count(value.current), best: count(value.best), lastDay: Number.isInteger(value.lastDay) ? (value.lastDay as number) : null,
      freezes: Math.min(FREEZE_MAX, count(value.freezes)), frozen,
    };
  } catch { return null; }
}
