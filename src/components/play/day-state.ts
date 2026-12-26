/** What each daily of one day holds in this browser, and the set streak. The rules live in src/lib. */
import { budgetDeck, budgetStatus, isBudgetPlay, MIN_DECK, type BudgetPlay } from '../../lib/budget-game';
import { candidatesByKey, dataForDay, dealFor, releasePool, savedGames } from '../../lib/daily-deals';
import { DOT_COUNT, dotsOver, isDotsPlay, newDots, type DotsPlay } from '../../lib/daily-dots';
import { chartSpan, guessMark, MAX_GUESSES, parseStats, type GameCandidate, type GameData } from '../../lib/daily-game';
import { LINEUP_CARDS, withoutNames } from '../../lib/daily-lineup';
import { dealTag, readFriendHash, type FriendPicks } from '../../lib/friend-picks';
import type { Release } from '../../lib/daily-month';
import {
  archiveDays, DAILY_IDS, dayGames, dotsStatus, fromSingleShot, INSTEAD, isLineupPlay, isMonthPlay, isPairsPlay, isPlacePlay, lineupStatus, monthStatus, nameStatus, pairsStatus, placeStatus,
  type DailyId, type DailyStatus, type DayGames, type LineupPlay, type MonthPlay, type PairsPlay, type PlacePlay,
} from '../../lib/daily-set';
import { parseStreak, recordDay, seedStreak, settleStreak, type SetStreak } from '../../lib/daily-streak';
import { daySlot, parseJson, readDay, readStore, STORE_PREFIX, writeStore } from './play-utils';

const isKeyList = (value: unknown): value is string[] => Array.isArray(value) && value.every((item) => typeof item === 'string');

/* A stored game always keeps its own deal. Without one, the day opens on its saved deal. */

/**
 * A stored deal, playable to the end. Rounds already played stay as they are. A round still to come
 * that names a model no data here holds is swapped for one of the day's own, so no progress is lost.
 */
function playable<T>(stored: T[], played: number, known: (round: T) => boolean, dealt: T[]): T[] {
  if (stored.every((round, step) => step < played || known(round))) return stored;
  const has = new Set(stored.map((round) => JSON.stringify(round)));
  const spare = dealt.filter((round) => !has.has(JSON.stringify(round)));
  return stored.flatMap((round, step) => (step < played || known(round) ? [round] : spare.splice(0, 1)));
}

/** The day's mystery dot, before anything this browser stored. */
export function dealtName(data: GameData, day: number): GameCandidate | null {
  const { name } = dealFor(data, day);
  return (name && candidatesByKey(dataForDay(data, day)).get(name)) || null;
}
/** The answer this visitor was shown, or the dealt one. */
export function nameAnswer(data: GameData, day: number, archive: boolean): GameCandidate | null {
  const stored = readDay('answer:guess', day, archive);
  return (stored ? candidatesByKey(dataForDay(data, day)).get(stored) : undefined) ?? dealtName(data, day);
}
export function loadGuesses(data: GameData, day: number, archive: boolean): string[] {
  const byKey = candidatesByKey(dataForDay(data, day));
  return parseJson(readDay('guess', day, archive), [], isKeyList).filter((key) => byKey.has(key)).slice(0, MAX_GUESSES);
}

export function loadDots(data: GameData, day: number, archive: boolean): DotsPlay {
  const byKey = candidatesByKey(dataForDay(data, day));
  const stored = parseJson<DotsPlay | null>(readDay('dots', day, archive), null, isDotsPlay);
  return stored && (dotsOver(stored) || stored.keys.every((key) => byKey.has(key))) ? stored : newDots(dealFor(data, day).dots ?? []);
}

export function loadPairs(data: GameData, day: number, archive: boolean): PairsPlay {
  const byKey = candidatesByKey(dataForDay(data, day));
  const { pairs } = dealFor(data, day);
  const stored = parseJson<PairsPlay | null>(readDay('pairs', day, archive), null, isPairsPlay);
  if (stored) return { ...stored, pairs: playable(stored.pairs, stored.marks.length, (pair) => byKey.has(pair.left) && byKey.has(pair.right), pairs) };
  return { pairs, marks: [], picks: [] };
}

export function savePairs(day: number, archive: boolean, played: PairsPlay): boolean {
  // An answer belongs to the card that was on screen. Never apply it to a newer round.
  const saved = parseJson<PairsPlay | null>(readDay('pairs', day, archive), null, isPairsPlay);
  if (saved && (saved.picks.length >= played.picks.length || saved.picks.some((pick, i) => pick !== played.picks[i]))) return false;
  writeStore(daySlot('pairs', day, archive), JSON.stringify(played), false);
  return true;
}

export function loadPlace(data: GameData, day: number, archive: boolean): PlacePlay {
  const byKey = candidatesByKey(dataForDay(data, day));
  const { place: places } = dealFor(data, day);
  const stored = parseJson<PlacePlay | null>(readDay('place5', day, archive), null, isPlacePlay);
  if (stored) return { ...stored, keys: playable(stored.keys, stored.scores.length, (key) => byKey.has(key), places) };
  // A pick from the single-shot version, kept as round one.
  const single = Number(readStore(`place:${day}`) ?? NaN);
  const first = byKey.get(readStore(`answer:place:${day}`) ?? places[0] ?? '');
  if (Number.isFinite(single) && first) return fromSingleShot(places, first.key, single, first.index, readStore(`hints:place:${day}`) === '1');
  return { keys: places, picks: [], scores: [], hinted: [] };
}

export function loadMonth(data: GameData, day: number, archive: boolean): MonthPlay {
  const known = new Set(releasePool(dataForDay(data, day)).map((item) => item.key));
  const { month = [] } = dealFor(data, day);
  const stored = parseJson<MonthPlay | null>(readDay('month', day, archive), null, isMonthPlay);
  if (stored) return { ...stored, keys: playable(stored.keys, stored.scores.length, (key) => known.has(key), month) };
  return { keys: month, picks: [], scores: [] };
}
/** A stored hand carries its own cards, so it never needs today's data. */
export const loadBudget = (data: GameData, day: number, archive: boolean): BudgetPlay =>
  parseJson<BudgetPlay | null>(readDay('budget', day, archive), null, isBudgetPlay) ?? { hands: dealFor(data, day).budget, at: 0 };
export function loadLineup(data: GameData, day: number, archive: boolean): LineupPlay {
  const known = new Set(releasePool(dataForDay(data, day)).map((item) => item.key));
  const stored = parseJson<LineupPlay | null>(readDay('lineup', day, archive), null, isLineupPlay);
  if (stored && (stored.marks.length >= stored.keys.length - 1 || stored.keys.every((key) => known.has(key)))) return stored;
  return { keys: dealFor(data, day).lineup, picks: [], marks: [] };
}

/** Where a friend's link leads. `friend` is null when their picks can't be laid over the game it opens, and `notice` says why. */
export type FriendVisit = { game: DailyId; day: number; friend: FriendPicks | null; notice: string | null };
/** Reads a friend's link. Null for anything else, which opens the page as usual. It writes nothing. */
export function openFriendLink(data: GameData, hash: string, today: number): FriendVisit | null {
  const friend = readFriendHash(hash);
  if (!friend) return null;
  const { game, day } = friend;
  const dealt = [today, ...archiveDays(today)].includes(day) ? dataForDay(data, day).dealt?.[game] : undefined;
  if (!dealt || dealTag(dealt) !== friend.deal) return { game, day: today, friend: null, notice: 'Your friend’s puzzle isn’t available, so this is today’s.' };
  const own = game === 'pairs' ? loadPairs(data, day, day !== today).pairs : loadLineup(data, day, day !== today).keys;
  return dealTag(own) === friend.deal ? { game, day, friend, notice: null }
    : { game, day, friend: null, notice: 'You played different cards that day, so there’s nothing to compare.' };
}

/** Every daily this page has a day for, in order. Guess the month is no longer offered, and Name the dot only while a saved day holds it. */
export function availableDailies(data: GameData): DailyId[] {
  const saved = savedGames(data);
  const dots = data.candidates.length >= DOT_COUNT * 3;
  const fits: Record<DailyId, boolean> = { pairs: true, dots, name: !dots, place: data.placeable.length > 0, lineup: releasePool(data).length > LINEUP_CARDS, budget: budgetDeck(data).length >= MIN_DECK, month: false };
  return DAILY_IDS.filter((id) => id !== 'month' && (saved.has(id) || fits[id]));
}

/**
 * The games of one day: Six names, six dots or the Name the dot it was saved with, never both. A past day that was saved with Guess the month keeps it. Today shows it only
 * to a player who had already begun it when it left the set, so nobody's half-played game is taken away.
 */
export function gamesOn(data: GameData, day: number, archive: boolean): DayGames {
  const deal = dealFor(data, day), month = deal.month !== undefined && (archive || loadMonth(data, day, false).scores.length > 0);
  const offered = availableDailies(data).filter((id) => (id !== 'dots' || deal.dots) && (id !== 'name' || deal.name));
  return dayGames(day, [...offered, ...(month ? ['month' as const] : [])]);
}
/** The game a link or a saved choice opens on a day: the one it names, the one that took its place, or the first of the set. */
export function gameOn({ set, more }: DayGames, wanted: DailyId): DailyId {
  const offered = [...set, ...more], instead = INSTEAD[wanted];
  return offered.includes(wanted) ? wanted : instead && offered.includes(instead) ? instead : set[0];
}

/** Names the day's other games ask a date or a number for, so that Line up's facts leave them out. */
export function askedNames(data: GameData, day: number, archive: boolean): string[] {
  const view = dataForDay(data, day), byKey = candidatesByKey(view), known = new Map(releasePool(view).map((item) => [item.key, item.name]));
  const { dots = [], name, place } = dealFor(data, day);
  const models = [...dots, ...(name ? [name] : []), ...place, ...loadPairs(data, day, archive).pairs.map((pair) => pair.right)];
  return [...models.map((key) => byKey.get(key)?.family), ...loadMonth(data, day, archive).keys.map((key) => known.get(key))].filter((item) => item !== undefined);
}

/** What the endless line may deal: it prints dates, so it leaves out every release today's dailies ask about, Line up's own cards included. */
export function endlessReleases(data: GameData, day: number, archive: boolean): Release[] {
  const pool = releasePool(dataForDay(data, day)), cards = new Set(loadLineup(data, day, archive).keys);
  return withoutNames(pool, [...askedNames(data, day, archive), ...pool.filter((item) => cards.has(item.key)).map((item) => item.name)]);
}

export type DayStatuses = Record<DailyId, DailyStatus>;
export function readStatuses(data: GameData, day: number, archive: boolean): DayStatuses {
  const view = dataForDay(data, day), byKey = candidatesByKey(view);
  const mystery = nameAnswer(data, day, archive);
  const span = chartSpan(view.points);
  const marks = mystery ? loadGuesses(data, day, archive).map((key) => guessMark(byKey.get(key)!, mystery, span)) : [];
  return {
    pairs: pairsStatus(loadPairs(data, day, archive)),
    dots: dotsStatus(loadDots(data, day, archive)),
    name: nameStatus(marks, MAX_GUESSES, Math.max(0, (Number(readDay('hints:guess', day, archive) ?? 0) || 0) - (readDay('hintfree:guess', day, archive) === '1' ? 1 : 0))),
    place: placeStatus(loadPlace(data, day, archive)),
    month: monthStatus(loadMonth(data, day, archive)),
    lineup: lineupStatus(loadLineup(data, day, archive)),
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
      const match = key?.startsWith(STORE_PREFIX) ? /^(guess|dots|place|place5|pairs|month|lineup|budget):(\d+)$/.exec(key.slice(STORE_PREFIX.length)) : null;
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
          : game === 'dots' ? dotsStatus(parseJson<DotsPlay | null>(raw, null, isDotsPlay))
          : game === 'month' ? monthStatus(parseJson<MonthPlay | null>(raw, null, isMonthPlay))
          : game === 'lineup' ? lineupStatus(parseJson<LineupPlay | null>(raw, null, isLineupPlay))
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
