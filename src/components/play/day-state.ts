/** What each daily of one day holds in this browser, and the set streak. The rules live in src/lib. */
import { budgetDeck, budgetStatus, dailyHands, isBudgetPlay, MIN_DECK, type BudgetPlay } from '../../lib/budget-game';
import { chartSpan, dailyPick, guessMark, MAX_GUESSES, parseStats, type GameCandidate, type GameData } from '../../lib/daily-game';
import { monthTargets, unpackReleases, type Release } from '../../lib/daily-month';
import {
  dailyPairs, easiestFirst, fromSingleShot, isMonthPlay, isPairsPlay, isPlacePlay, monthStatus, nameStatus, pairsStatus, placeStatus, placeTargets,
  type DailyId, type DailyStatus, type MonthPlay, type PairsPlay, type PlacePlay,
} from '../../lib/daily-set';
import { parseStreak, recordDay, seedStreak, settleStreak, type SetStreak } from '../../lib/daily-streak';
import { parseJson, readDay, readStore, STORE_PREFIX, writeStore } from './play-utils';

const isKeyList = (value: unknown): value is string[] => Array.isArray(value) && value.every((item) => typeof item === 'string');
/** Every model a stored game might name, including any that has slipped out of the pool since. */
export const candidatesByKey = (data: GameData) => new Map([...(data.reserve ?? []), ...data.candidates].map((candidate) => [candidate.key, candidate]));
export const placePool = (data: GameData): GameCandidate[] => {
  const keys = new Set(data.placeable);
  return data.candidates.filter((candidate) => keys.has(candidate.key));
};

const releaseCache = new WeakMap<GameData, Release[]>();
/** The "Guess the month" pool, unpacked once. */
export function releasePool(data: GameData): Release[] {
  let pool = releaseCache.get(data);
  if (!pool) releaseCache.set(data, pool = unpackReleases(data.releases ?? ''));
  return pool;
}

type DayDeal = { name: GameCandidate | null; places: string[] };
/** The day's mystery dot and five releases to place. The pairs are dealt around both. */
function dayDeal(data: GameData, day: number): DayDeal {
  const name = dailyPick(data.candidates, day, 'guess');
  const places = easiestFirst(placeTargets(placePool(data), day, name ? [name.key] : []), data.candidates);
  return { name, places: places.map((item) => item.key) };
}

function nameAnswer(data: GameData, day: number, archive: boolean): GameCandidate | null {
  const stored = readDay('answer:guess', day, archive);
  return (stored ? candidatesByKey(data).get(stored) : undefined) ?? dailyPick(data.candidates, day, 'guess');
}
export function loadGuesses(data: GameData, day: number, archive: boolean): string[] {
  const byKey = candidatesByKey(data);
  return parseJson(readDay('guess', day, archive), [], isKeyList).filter((key) => byKey.has(key)).slice(0, MAX_GUESSES);
}

/** The pairs as first dealt, or a fresh deal. A finished play is never dealt over. */
export function loadPairs(data: GameData, day: number, archive: boolean): PairsPlay {
  const byKey = candidatesByKey(data);
  const stored = parseJson<PairsPlay | null>(readDay('pairs', day, archive), null, isPairsPlay);
  if (stored && (stored.marks.length >= stored.pairs.length || stored.pairs.every((pair) => byKey.has(pair.left) && byKey.has(pair.right)))) return stored;
  const deal = dayDeal(data, day);
  return { pairs: dailyPairs(data.candidates, day, [...(deal.name ? [deal.name.key] : []), ...deal.places]), marks: [], picks: [] };
}

export function loadPlace(data: GameData, day: number, archive: boolean): PlacePlay {
  const byKey = candidatesByKey(data);
  const stored = parseJson<PlacePlay | null>(readDay('place5', day, archive), null, isPlacePlay);
  if (stored && (stored.scores.length >= stored.keys.length || stored.keys.every((key) => byKey.has(key)))) return stored;
  const { places } = dayDeal(data, day);
  // A pick from the single-shot version, kept as round one.
  const single = Number(readStore(`place:${day}`) ?? NaN);
  const first = byKey.get(readStore(`answer:place:${day}`) ?? places[0] ?? '');
  if (Number.isFinite(single) && first) return fromSingleShot(places, first.key, single, first.index, readStore(`hints:place:${day}`) === '1');
  return { keys: places, picks: [], scores: [], hinted: [] };
}

export function loadMonth(data: GameData, day: number, archive: boolean): MonthPlay {
  const known = new Set(releasePool(data).map((item) => item.key));
  const stored = parseJson<MonthPlay | null>(readDay('month', day, archive), null, isMonthPlay);
  if (stored && (stored.scores.length >= stored.keys.length || stored.keys.every((key) => known.has(key)))) return stored;
  // Another daily prints these dates outright, so they are not asked here.
  const { name, places } = dayDeal(data, day);
  const byKey = candidatesByKey(data);
  const shown = [name, ...places.map((key) => byKey.get(key))].flatMap((item) => (item ? [item.family] : []));
  return { keys: monthTargets(releasePool(data), day, shown).map((item) => item.key), picks: [], scores: [] };
}

const budgetCache = new WeakMap<GameData, Map<number, BudgetPlay>>();
/** The three hands as first dealt, or a fresh deal. A stored hand carries its own cards, so it never needs today's data. */
export function loadBudget(data: GameData, day: number, archive: boolean): BudgetPlay {
  const stored = parseJson<BudgetPlay | null>(readDay('budget', day, archive), null, isBudgetPlay);
  if (stored) return stored;
  const dealt = budgetCache.get(data) ?? new Map<number, BudgetPlay>();
  budgetCache.set(data, dealt);
  let play = dealt.get(day);
  if (!play) {
    // Cards show an Index and then a cost, so the other dailies' answers and the pairs' own records stay out.
    const { name, places } = dayDeal(data, day);
    const answers = [...(name ? [name.key] : []), ...places];
    const byKey = candidatesByKey(data);
    const asked = dailyPairs(data.candidates, day, answers).flatMap((pair) => [pair.left, pair.right]).flatMap((key) => byKey.get(key)?.pointId ?? []);
    dealt.set(day, play = { hands: dailyHands(budgetDeck(data), day, answers, asked), at: 0 });
  }
  return play;
}
export const budgetAvailable = (data: GameData): boolean => budgetDeck(data).length >= MIN_DECK;

export type DayStatuses = Record<DailyId, DailyStatus>;
export function readStatuses(data: GameData, day: number, archive: boolean): DayStatuses {
  const byKey = candidatesByKey(data);
  const mystery = nameAnswer(data, day, archive);
  const span = chartSpan(data.points);
  const marks = mystery ? loadGuesses(data, day, archive).map((key) => guessMark(byKey.get(key)!, mystery, span)) : [];
  return {
    pairs: pairsStatus(loadPairs(data, day, archive)),
    name: nameStatus(marks, MAX_GUESSES, Math.max(0, (Number(readDay('hints:guess', day, archive) ?? 0) || 0) - (readDay('hintfree:guess', day, archive) === '1' ? 1 : 0))),
    place: placeStatus(loadPlace(data, day, archive)),
    month: monthStatus(loadMonth(data, day, archive)),
    budget: budgetStatus(loadBudget(data, day, archive)),
  };
}

/* The set streak ------------------------------------------------------------ */
const STREAK_KEY = 'streak:set';

/** Every day this browser finished a daily on, read from the keys each game has always written. */
function finishedDays(): number[] {
  const days: number[] = [];
  try {
    for (let index = 0; index < window.localStorage.length; index++) {
      const key = window.localStorage.key(index);
      const match = key?.startsWith(STORE_PREFIX) ? /^(guess|place|place5|pairs|month|budget):(\d+)$/.exec(key.slice(STORE_PREFIX.length)) : null;
      if (!match) continue;
      const [, game, number] = match;
      const raw = readStore(`${game}:${number}`);
      const day = Number(number);
      if (game === 'place') days.push(day);
      else if (game === 'guess') {
        const guesses = parseJson(raw, [], isKeyList);
        if (guesses.length >= MAX_GUESSES || guesses.includes(readStore(`answer:guess:${day}`) ?? '')) days.push(day);
      } else {
        const status = game === 'pairs' ? pairsStatus(parseJson<PairsPlay | null>(raw, null, isPairsPlay))
          : game === 'budget' ? budgetStatus(parseJson<BudgetPlay | null>(raw, null, isBudgetPlay))
          : game === 'month' ? monthStatus(parseJson<MonthPlay | null>(raw, null, isMonthPlay))
          : placeStatus(parseJson<PlacePlay | null>(raw, null, isPlacePlay));
        if (status.state === 'done') days.push(day);
      }
    }
  } catch { /* storage blocked: no streak to carry */ }
  return days;
}

/** The streak as of `today`: built once from older stats, then kept up with any freeze it needs. */
export function loadStreak(today: number): SetStreak {
  const stored = parseStreak(readStore(STREAK_KEY));
  const streak = settleStreak(stored ?? seedStreak(finishedDays(), parseStats(readStore('stats:guess'))), today);
  if (streak !== stored) writeStore(STREAK_KEY, JSON.stringify(streak), false);
  return streak;
}
/** Counts today once a daily is finished. Never called for an archive day. */
export function countDay(streak: SetStreak, today: number): SetStreak {
  const next = recordDay(streak, today);
  if (next !== streak) writeStore(STREAK_KEY, JSON.stringify(next), false);
  return next;
}
