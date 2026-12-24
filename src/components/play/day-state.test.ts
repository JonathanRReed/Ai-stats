import { afterEach, beforeEach, expect, test } from 'bun:test';
import { budgetDeck, dollars, MIN_DECK } from '../../lib/budget-game';
import { dailyPick, type GameCandidate, type GameData } from '../../lib/daily-game';
import { LINEUP_CARDS, lineupFact } from '../../lib/daily-lineup';
import { monthContext } from '../../lib/daily-month';
import { DAILY_IDS, DAILY_NAMES, DAILY_SHORT, DAILY_SLOT, todayShareText, type DailyId } from '../../lib/daily-set';
import { LINEUP_RELEASES } from '../../lib/lineup-releases.fixture';
import { factFor } from '../../lib/play-facts';
import { realCandidates, realPoints } from '../../lib/play-pool.fixture';
import { askedNames, availableDailies, candidatesByKey, countDay, endlessReleases, loadBudget, loadLineup, loadMonth, loadPairs, loadPlace, loadStreak, readStatuses, releasePool } from './day-state';
import { STORE_PREFIX } from './play-utils';
import { todayPicture } from './share-picture';

const data: GameData = {
  axis: 'task-cost', indexVersion: '5', dataDate: '2026-12-09', points: realPoints, candidates: realCandidates,
  placeable: realCandidates.filter((item) => item.release).map((item) => item.key), releases: LINEUP_RELEASES,
};
const YEAR = Array.from({ length: 365 }, (_, index) => 53 + index);

/** The browser's storage, with only what the games use. */
const store = new Map<string, string>();
const before = Object.getOwnPropertyDescriptor(globalThis, 'window');
beforeEach(() => {
  store.clear();
  const localStorage = {
    get length() { return store.size; }, key: (index: number) => [...store.keys()][index] ?? null,
    getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => { store.set(key, value); }, removeItem: (key: string) => { store.delete(key); },
  };
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { localStorage, dispatchEvent: () => true } });
});
afterEach(() => { if (before) Object.defineProperty(globalThis, 'window', before); else Reflect.deleteProperty(globalThis, 'window'); });
const put = (key: string, value: unknown) => store.set(STORE_PREFIX + key, typeof value === 'string' ? value : JSON.stringify(value));

/* One game never answers another -------------------------------------------- */

test('no game prints what another one asks for that day, over a year of days', () => {
  const pool = releasePool(data), byKey = candidatesByKey(data), dated = new Map(pool.map((item) => [item.key, item]));
  const model = (key: string) => byKey.get(key)!;
  expect(budgetDeck(data).length).toBeGreaterThanOrEqual(MIN_DECK);
  for (const day of YEAR) {
    const dot = dailyPick(data.candidates, day, 'guess')!;
    const answers: GameCandidate[] = [dot, ...loadPlace(data, day, false).keys.map(model)];
    const { pairs } = loadPairs(data, day, false);
    const months = loadMonth(data, day, false).keys.map((key) => dated.get(key)!);
    const line = loadLineup(data, day, false).keys.map((key) => dated.get(key)!);
    const cards = loadBudget(data, day, false).hands.flatMap((hand) => hand.cards);
    // The endless line prints dates too, so it deals none of these, and still has enough for a long run.
    const endless = endlessReleases(data, day, false);
    for (const item of [...months, ...line]) expect(endless).not.toContain(item);
    for (const item of answers) expect(endless.map((release) => release.name)).not.toContain(item.family);
    expect(endless.length).toBeGreaterThan(pool.length * 0.75);
    expect(line).toHaveLength(LINEUP_CARDS + 1);

    // Under budget prints an Index and then a cost: never the dot's, a Place answer's or either side of a pair.
    for (const card of cards) {
      expect(answers.map((item) => item.key)).not.toContain(card.key);
      expect(pairs.flatMap((pair) => [model(pair.left).pointId, model(pair.right).pointId])).not.toContain(card.id);
    }
    // The fact under a reveal in the other games never prints a cost Under budget hides.
    for (const item of [...answers, ...pairs.map((pair) => model(pair.right))]) {
      const fact = factFor(data, item);
      expect(cards.filter((card) => fact.startsWith(`${card.family} scores `) && fact.includes(` for ${dollars(card.cents)} `))).toEqual([]);
    }
    // Guess the month names its neighbours with their dates, so none of them is a card.
    for (const target of months) for (const named of [target, ...monthContext(pool, target).named]) expect(line).not.toContain(named);
    // Line up's own facts name nothing still to be answered.
    const asked = askedNames(data, day, false);
    line.slice(1).forEach((card, step) => {
      const later = line.slice(step + 2).map((item) => item.name);
      const fact = lineupFact(pool, card, { index: String, price: String }, [...asked, ...later]) ?? '';
      for (const name of [...answers.map((item) => item.family), ...months.map((item) => item.name), ...later]) expect(fact).not.toContain(`had ${name} out`);
    });
  }
}, 60_000);

/* The streak ---------------------------------------------------------------- */

/** A day finished with one game of the set as it was before Line up and Under budget. */
const finish = (game: DailyId, day: number) => {
  if (game === 'pairs') put(`pairs:${day}`, { pairs: [{ question: 'index', left: 'a', right: 'b' }], marks: ['hit'], picks: ['higher'] });
  else if (game === 'name') { put(`guess:${day}`, [realCandidates[0].key]); put(`answer:guess:${day}`, realCandidates[0].key); }
  else if (game === 'place') put(`place5:${day}`, { keys: [realCandidates[0].key], picks: [50], scores: [900], hinted: [] });
  else if (game === 'month') put(`month:${day}`, { keys: ['a'], picks: [24300], scores: [1000] });
  else if (game === 'lineup') put(`lineup:${day}`, { keys: ['a', 'b'], picks: [0], marks: ['hit'] });
  else put(`budget:${day}`, { hands: loadBudget(data, day, false).hands.map((hand) => ({ ...hand, moves: ['take'], banked: true })), at: 3 });
};
const OLD_SET: DailyId[] = ['pairs', 'name', 'place', 'month'];

test('a streak kept under the four-game set carries on, whichever game is finished next', () => {
  for (const game of DAILY_IDS) {
    store.clear();
    put('streak:set', { current: 12, best: 15, lastDay: 52, freezes: 1, frozen: null });
    const streak = loadStreak(53);
    expect(streak).toMatchObject({ current: 12, best: 15, freezes: 1 });
    finish(game, 53);
    expect(readStatuses(data, 53, false)[game].state).toBe('done');
    expect(countDay(streak, 53)).toMatchObject({ current: 13, lastDay: 53, freezes: 1 });
    expect(loadStreak(54).current).toBe(13);
  }
});

test('one finished game still makes a day, so two more games never shorten a streak', () => {
  OLD_SET.forEach((game, index) => finish(game, 49 + index));
  // No streak was stored yet: it is read back from the four days, one game on each.
  expect(loadStreak(53)).toMatchObject({ current: 4, best: 4, lastDay: 52 });
});

test('days finished with a game that is later taken off the page still count', () => {
  const at = DAILY_IDS.indexOf('month');
  finish('month', 51); finish('month', 52);
  DAILY_IDS.splice(at, 1);
  try {
    expect(availableDailies(data)).toEqual(['pairs', 'name', 'place', 'lineup', 'budget']);
    expect(loadStreak(53)).toMatchObject({ current: 2, lastDay: 52 });
    const statuses = readStatuses(data, 52, false);
    expect(statuses.month.state).toBe('done');
    // What is shared and drawn holds only the games on offer.
    expect(todayShareText(52, statuses, 'x')).toBeNull();
    expect(todayPicture(52, statuses)).toBeNull();
  } finally { DAILY_IDS.splice(at, 0, 'month'); }
  expect(availableDailies(data)).toEqual(DAILY_IDS);
});

test('every daily has a name, a short name and a place of its own in storage', () => {
  for (const names of [DAILY_NAMES, DAILY_SHORT, DAILY_SLOT]) expect(new Set(DAILY_IDS.map((id) => names[id])).size).toBe(DAILY_IDS.length);
  for (const id of DAILY_IDS) expect(DAILY_SHORT[id].length).toBeLessThanOrEqual(7);
});
