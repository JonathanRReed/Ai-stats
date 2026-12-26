import { afterEach, beforeEach, expect, test } from 'bun:test';
import { budgetDeck, dollars, MIN_DECK } from '../../lib/budget-game';
import savedDeals from '../../data/daily-deals.json';
import { candidatesByKey, dataForDay, dealFor, emptyDeals, releasePool, type DealsFile } from '../../lib/daily-deals';
import { addDay } from '../../lib/daily-deals-writer';
import { utcDayIndex, type GameCandidate, type GameData } from '../../lib/daily-game';
import { DOT_COUNT } from '../../lib/daily-dots';
import { LINEUP_CARDS, lineupFact } from '../../lib/daily-lineup';
import { monthContext } from '../../lib/daily-month';
import { friendHash, dealTag, type FriendPicks } from '../../lib/friend-picks';
import { DAILY_IDS, DAILY_NAMES, DAILY_SLOT, SET_FIRST, SET_THIRD, todayShareText, type DailyId, type PairsPlay } from '../../lib/daily-set';
import { LINEUP_RELEASES } from '../../lib/lineup-releases.fixture';
import { factFor } from '../../lib/play-facts';
import { realCandidates, realPoints } from '../../lib/play-pool.fixture';
import { askedNames, availableDailies, countDay, endlessReleases, gameOn, gamesOn, loadBudget, loadDots, loadGuesses, loadLineup, loadMonth, loadPairs, savePairs, loadPlace, loadStreak, nameAnswer, openFriendLink, readStatuses } from './day-state';
import { LIVE_DAY, LIVE_STORAGE } from './live-storage.fixture';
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

/** Plays every day's screens against each other. `data` is what the page holds, saved deals included. */
function expectNoLeaks(data: GameData, days: number[]) {
  for (const day of days) {
    const view = dataForDay(data, day);
    const pool = releasePool(view), byKey = candidatesByKey(view), dated = new Map(pool.map((item) => [item.key, item]));
    const model = (key: string) => byKey.get(key)!;
    const deal = dealFor(data, day), dots = deal.dots!.map(model);
    expect(dots).toHaveLength(DOT_COUNT);
    const answers: GameCandidate[] = [...dots, ...loadPlace(data, day, false).keys.map(model)];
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
    // No pair shows one of the six dots, no fact names one, and neither does the release to place.
    const others = [...loadPlace(data, day, false).keys, ...pairs.flatMap((pair) => [pair.left, pair.right])];
    for (const item of dots) expect(others).not.toContain(item.key);
    const told = view.dealt ? view : { ...view, dealt: deal };
    for (const key of others) for (const item of dots) expect(factFor(told, model(key))).not.toContain(`${item.family} scores `);
    // The fact under a reveal in the other games never prints a cost Under budget hides.
    for (const item of [...answers, ...pairs.map((pair) => model(pair.right))]) {
      const fact = factFor(told, item);
      expect(cards.filter((card) => fact.startsWith(`${card.family} scores `) && fact.includes(` for ${dollars(card.cents)} `))).toEqual([]);
    }
    // Guess the month names its neighbours with their dates, so none of them is a card.
    const quiet = new Set(line.map((item) => item.key));
    for (const target of months) for (const named of [target, ...monthContext(pool, target, quiet).named]) expect(line).not.toContain(named);
    // Line up's own facts name nothing still to be answered.
    const asked = askedNames(data, day, false);
    line.slice(1).forEach((card, step) => {
      const later = line.slice(step + 2).map((item) => item.name);
      const fact = lineupFact(pool, card, { index: String, price: String }, [...asked, ...later]) ?? '';
      for (const name of [...answers.map((item) => item.family), ...months.map((item) => item.name), ...later]) expect(fact).not.toContain(`had ${name} out`);
    });
  }
}

test('no game prints what another one asks for that day, over a year of days', () => {
  expect(budgetDeck(data).length).toBeGreaterThanOrEqual(MIN_DECK);
  expectNoLeaks(data, YEAR);
}, 60_000);

/** The fixture names a model's own record by family; the page names it by id. */
const pointOf = (model: GameCandidate) => realPoints.find((point) => point.family === model.key && point.y === model.index && point.x === model.cost)!.id;
/** The data on a later day: a model gone, one new at the top, and an Index, a cost and a date corrected here and there. */
function drifted(step: number): GameData {
  const gone = realCandidates[(step * 7) % realCandidates.length].key;
  const shift = (key: string, value: number) => (((key.length * 31 + key.charCodeAt(0) + step) % 9) === 0 ? value : 0);
  const candidates = realCandidates.filter((item) => item.key !== gone).map((item) => ({ ...item, pointId: pointOf(item), index: item.index + shift(item.key, 3), cost: item.cost * (1 + shift(item.key, 0.4)) }));
  const newcomer: GameCandidate = { ...realCandidates[0], key: `new-${step}`, family: `New ${step}`, name: `New ${step}`, pointId: `new-${step}`, index: 70, cost: 4, release: '2026-12-20' };
  const points = [...realPoints.filter((point) => point.family !== gone).map((point) => ({ ...point, y: point.y + shift(point.family, 3), x: point.x * (1 + shift(point.family, 0.4)) })),
    { id: newcomer.pointId, family: newcomer.key, x: 4, y: 70, release: newcomer.release }];
  const releases = LINEUP_RELEASES.split('\n').filter((_, row) => (row + step) % 23 !== 0).map((line, row) => ((row + step) % 17 ? line : line.replace(/\|(\d{4}-\d{2})-\d{2}\|/, '|$1-28|'))).join('\n');
  return { ...data, points, candidates: [newcomer, ...candidates], placeable: [newcomer, ...candidates].filter((item) => item.release).map((item) => item.key), releases };
}

test('nor when every day was saved from different data and is played on newer data still', () => {
  // The refresh saves a day at a time, and a model leaves or changes in between.
  let file: DealsFile = emptyDeals();
  const variants = Array.from({ length: 12 }, (_, step) => drifted(step));
  YEAR.forEach((day, index) => { file = addDay(file, variants[Math.floor(index / 3) % variants.length], day); });
  expectNoLeaks({ ...drifted(99), saved: JSON.stringify(file) }, YEAR);
}, 60_000);

/* Progress the live site stored -------------------------------------------------- */

/** The page as it opens for a player of the live site: today's saved deals, on data the pool has moved on from. */
const nowPage: GameData = { ...data, releases: LINEUP_RELEASES.split('\n').filter((line) => !line.startsWith('o1-pro|')).join('\n'), saved: JSON.stringify(savedDeals) };
const stored = <T,>(key: string): T => JSON.parse(LIVE_STORAGE[STORE_PREFIX + key]) as T;
const openLive = () => { for (const [key, value] of Object.entries(LIVE_STORAGE)) store.set(key, value); };

test('a game the live site stored keeps its own deal and its score', () => {
  openLive();
  expect(loadPairs(nowPage, LIVE_DAY, false)).toEqual(stored('pairs:53'));
  expect(loadPairs(nowPage, 49, true)).toEqual(stored('archive:pairs:49'));
  expect(loadPlace(nowPage, LIVE_DAY, false)).toEqual(stored('place5:53'));
  expect(loadMonth(nowPage, LIVE_DAY, false)).toEqual(stored('month:53'));
  expect(loadMonth(nowPage, 50, true)).toEqual(stored('archive:month:50'));
  expect(loadGuesses(nowPage, LIVE_DAY, false)).toEqual(stored('guess:53'));
  expect(nameAnswer(nowPage, LIVE_DAY, false)?.key).toBe(LIVE_STORAGE[STORE_PREFIX + 'answer:guess:53']);
  const now = readStatuses(nowPage, LIVE_DAY, false);
  expect(['pairs', 'name', 'place', 'month', 'lineup', 'budget'].map((id) => now[id as DailyId]).map((status) => [status.state, status.score])).toEqual([['done', '4/10'], ['playing', '1 of 6'], ['playing', '2 of 5'], ['playing', '3 of 5'], ['new', ''], ['new', '']]);
  expect(loadStreak(LIVE_DAY)).toMatchObject({ current: 1, best: 1, lastDay: LIVE_DAY });
  // Opening the page wrote over none of it.
  for (const [key, value] of Object.entries(LIVE_STORAGE)) expect(store.get(key)).toBe(value);
});

test('a stored game that differs from the saved deal is not dealt over', () => {
  const other = dealFor(nowPage, LIVE_DAY - 3);
  put(`pairs:${LIVE_DAY}`, { pairs: other.pairs, marks: ['hit'], picks: ['higher'] });
  put(`place5:${LIVE_DAY}`, { keys: other.place, picks: [40], scores: [500], hinted: [0] });
  put(`answer:guess:${LIVE_DAY}`, other.name!);
  expect(loadPairs(nowPage, LIVE_DAY, false).pairs).toEqual(other.pairs);
  expect(loadPlace(nowPage, LIVE_DAY, false).keys).toEqual(other.place);
  expect(nameAnswer(nowPage, LIVE_DAY, false)?.key).toBe(other.name!);
});

test('a half-played game keeps its rounds when a release it still asks for has left the data', () => {
  openLive();
  const before = stored<{ keys: string[]; picks: number[]; scores: number[] }>('archive:month:51');
  expect(before.keys.at(-1)).toBe('openai-o1-pro');
  const play = loadMonth(nowPage, 51, true);
  expect(play).toMatchObject({ picks: before.picks, scores: before.scores });
  expect(play.keys.slice(0, 4)).toEqual(before.keys.slice(0, 4));
  expect(dealFor(nowPage, 51).month).toContain(play.keys[4]);
  expect(new Set(play.keys).size).toBe(5);
});

/* A friend's link ------------------------------------------------------------ */

const PAIR_PICKS = [1, 0, 1, 1, 0, 0, 1, 0, 1, 1], LINE_PICKS = [1, 0, 3, 2, 5, 1, 0, 8];
const sent = (game: FriendPicks['game'], day: number, deal = dealFor(nowPage, day)[game]): string => friendHash({ game, day, deal: dealTag(deal), picks: game === 'pairs' ? PAIR_PICKS : LINE_PICKS });

test('a friend’s link opens their game on their day, with every bit of stored progress as it was', () => {
  openLive();
  for (const day of [LIVE_DAY, LIVE_DAY - 1, 49, LIVE_DAY - 14]) {
    expect(openFriendLink(nowPage, sent('pairs', day), LIVE_DAY)).toMatchObject({ game: 'pairs', day, notice: null, friend: { picks: PAIR_PICKS } });
    expect(openFriendLink(nowPage, sent('lineup', day), LIVE_DAY)).toMatchObject({ game: 'lineup', day, notice: null, friend: { picks: LINE_PICKS } });
  }
  expect([...store]).toEqual(Object.entries(LIVE_STORAGE));
});

test('a link to a day this page cannot deal opens today’s game and says so', () => {
  const closed = { day: LIVE_DAY, friend: null, notice: expect.stringContaining('isn’t available') };
  const cards = dealFor(nowPage, LIVE_DAY).lineup;
  expect(openFriendLink(nowPage, sent('lineup', LIVE_DAY - 15, cards), LIVE_DAY)).toMatchObject({ game: 'lineup', ...closed });
  // Saved a few days ahead, but nobody has played tomorrow yet.
  expect(openFriendLink(nowPage, sent('pairs', LIVE_DAY + 1), LIVE_DAY)).toMatchObject({ game: 'pairs', ...closed });
  expect(openFriendLink({ ...nowPage, saved: undefined }, sent('pairs', LIVE_DAY), LIVE_DAY)).toMatchObject(closed);
  // The day was replaced after the friend's page loaded it.
  expect(openFriendLink(nowPage, sent('lineup', LIVE_DAY, [...cards].reverse()), LIVE_DAY)).toMatchObject(closed);
});

test('picks made on other cards are never laid over a stored game', () => {
  put(`pairs:${LIVE_DAY}`, { pairs: dealFor(nowPage, LIVE_DAY - 3).pairs, marks: ['hit'], picks: ['higher'] });
  expect(openFriendLink(nowPage, sent('pairs', LIVE_DAY), LIVE_DAY)).toMatchObject({ day: LIVE_DAY, friend: null, notice: expect.stringContaining('different cards') });
});

test('anything that is not a whole link opens the page as usual', () => {
  const link = sent('lineup', LIVE_DAY);
  for (const hash of ['', '#lineup', link.slice(0, -1), `${link}x`, link.replace('53', '52'), '#lineup-99999-aaaaaaaaaaa']) expect(openFriendLink(nowPage, hash, LIVE_DAY)).toBeNull();
});

/* The streak ---------------------------------------------------------------- */

const SIX = ['a', 'b', 'c', 'd', 'e', 'f'];
/** A day finished with one game of the set as it was before Line up and Under budget. */
const finish = (game: DailyId, day: number) => {
  if (game === 'pairs') put(`pairs:${day}`, { pairs: [{ question: 'index', left: 'a', right: 'b' }], marks: ['hit'], picks: ['higher'] });
  else if (game === 'dots') put(`dots:${day}`, { keys: SIX, placed: SIX, checks: [SIX] });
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
    expect(readStatuses(nowPage, 53, false)[game].state).toBe('done');
    expect(countDay(streak, 53)).toMatchObject({ current: 13, lastDay: 53, freezes: 1 });
    expect(loadStreak(54).current).toBe(13);
  }
});

test('one finished game still makes a day, so two more games never shorten a streak', () => {
  OLD_SET.forEach((game, index) => finish(game, 49 + index));
  // No streak was stored yet: it is read back from the four days, one game on each.
  expect(loadStreak(53)).toMatchObject({ current: 4, best: 4, lastDay: 52 });
});

test('days finished with Guess the month still count, though no new day has it', () => {
  finish('month', 51); finish('month', 52);
  expect(availableDailies(data)).toEqual(['pairs', 'lineup', 'dots', 'place', 'budget']);
  expect(loadStreak(53)).toMatchObject({ current: 2, lastDay: 52 });
});

/* The day's three ------------------------------------------------------------- */

/** The first day dealt by today's rules. The refresh saves a new day every day, so it is found by its game, not its place in the file. */
const FIRST_NEW = utcDayIndex(new Date(Object.entries(savedDeals.days).find(([, deal]) => 'dots' in deal)![0]));
const everyGame = (day: number, archive = false) => { const { set, more } = gamesOn(nowPage, day, archive); return [...set, ...more]; };

test('a day is Higher or lower, Line up and a third that takes turns', () => {
  const thirds = Array.from({ length: 9 }, (_, index) => {
    const { set, more } = gamesOn(nowPage, 53 + index, false);
    expect(set.slice(0, 2)).toEqual(SET_FIRST);
    expect(set).toHaveLength(3);
    // Everything else stays open, and nothing is in both.
    const absent = 53 + index < FIRST_NEW ? 'dots' : 'name';
    expect([...set, ...more].sort()).toEqual(availableDailies(nowPage).filter((id) => id !== absent).sort());
    return set[2] === 'name' ? 'dots' : set[2];
  });
  expect(new Set(thirds.slice(0, 3))).toEqual(new Set(SET_THIRD.filter((id) => id !== 'name')));
  expect(thirds.slice(3)).toEqual(thirds.slice(0, 6));
});

test('a past day keeps the Guess the month it was saved with; today shows it only to a player who had begun it', () => {
  expect(gamesOn(nowPage, 50, true).more).toContain('month');
  // Today's saved deal still holds one. A new player never sees it, and opening the page does not count as beginning.
  expect(dealFor(nowPage, LIVE_DAY).month).toHaveLength(5);
  expect(everyGame(LIVE_DAY)).not.toContain('month');
  put(`month:${LIVE_DAY}`, { keys: dealFor(nowPage, LIVE_DAY).month, picks: [], scores: [] });
  expect(everyGame(LIVE_DAY)).not.toContain('month');
  // The live site left three rounds of it played.
  store.clear(); openLive();
  expect(gamesOn(nowPage, LIVE_DAY, false).more).toContain('month');
  // The first day that was not saved yet has none, in the archive either.
  expect(everyGame(FIRST_NEW)).not.toContain('month');
  expect(everyGame(FIRST_NEW, true)).not.toContain('month');
});

test('a link to a game the day does not hold opens the one that took its place', () => {
  const today = gamesOn(nowPage, LIVE_DAY, false), past = gamesOn(nowPage, 50, true);
  expect(gameOn(today, 'month')).toBe('lineup');
  expect(gameOn(past, 'month')).toBe('month');
  for (const id of availableDailies(nowPage)) if (id !== 'dots') expect(gameOn(today, id)).toBe(id);
  // Name the dot and Six names, six dots each lead to the other.
  const after = gamesOn(nowPage, FIRST_NEW, false);
  expect([gameOn(today, 'dots'), gameOn(after, 'name'), gameOn(after, 'dots'), gameOn(past, 'name')]).toEqual(['name', 'dots', 'dots', 'name']);
  openLive();
  expect(gameOn(gamesOn(nowPage, LIVE_DAY, false), 'month')).toBe('month');
});

test('a page left open over the change keeps Name the dot on its day and opens six dots on the next', () => {
  openLive();
  put(`guess:${FIRST_NEW - 1}`, [realCandidates[0].key]);
  expect(everyGame(FIRST_NEW - 1)).toContain('name');
  expect(everyGame(FIRST_NEW - 1, true)).toContain('name');
  expect(everyGame(FIRST_NEW)).not.toContain('name');
  expect(loadDots(nowPage, FIRST_NEW, false).keys).toHaveLength(DOT_COUNT);
  // The old day's guesses are still read from where they were written.
  expect(readStatuses(nowPage, FIRST_NEW - 1, true).name.state).not.toBe('new');
  expect(readStatuses(nowPage, FIRST_NEW, false).name.state).toBe('new');
});

test('six dots come back as they were left, and a stored play that makes no sense is dealt again', () => {
  const { keys } = loadDots(nowPage, FIRST_NEW, false), turned = [...keys.slice(1), keys[0]];
  const left = { keys, placed: turned, checks: [turned] };
  put(`dots:${FIRST_NEW}`, left);
  expect(loadDots(nowPage, FIRST_NEW, false)).toEqual(left);
  expect(readStatuses(nowPage, FIRST_NEW, false).dots).toMatchObject({ state: 'playing', score: '1 of 4' });
  for (const broken of ['{', { ...left, placed: ['nobody', ...turned.slice(1)] }, { ...left, checks: [turned, turned, turned, turned, turned] }, { ...left, keys: keys.map((key) => `${key}-gone`), placed: keys.map(() => null), checks: [] }]) {
    put(`dots:${FIRST_NEW}`, broken);
    expect(loadDots(nowPage, FIRST_NEW, false)).toEqual({ keys, placed: keys.map(() => null), checks: [] });
  }
});

test('the shared day opens with its three, adds the extras that were finished, and skips what the day no longer has', () => {
  for (const game of DAILY_IDS) finish(game, LIVE_DAY);
  store.delete(`${STORE_PREFIX}month:${LIVE_DAY}`);
  const statuses = readStatuses(nowPage, LIVE_DAY, false), games = everyGame(LIVE_DAY);
  const names = todayShareText(LIVE_DAY, statuses, 'x', games)!.split('\n').slice(1, -1);
  expect(names).toHaveLength(5);
  names.forEach((line, row) => expect(line).toContain(` ${DAILY_NAMES[games[row]]} `));
  expect(todayPicture(LIVE_DAY, statuses, games)!.rows.map((row) => row.name)).toEqual(games.map((id) => DAILY_NAMES[id]));
});

test('every daily has a name and a place of its own in storage', () => {
  for (const names of [DAILY_NAMES, DAILY_SLOT]) expect(new Set(DAILY_IDS.map((id) => names[id])).size).toBe(DAILY_IDS.length);
});

test('a stale tab resumes the saved Pairs round without replacing its picks', () => {
  const stale = loadPairs(data, 53, false);
  const first: PairsPlay = { ...stale, marks: ['hit'], picks: ['higher'] };
  const second: PairsPlay = { ...stale, marks: ['hit', 'miss'], picks: ['higher', 'lower'] };
  expect(savePairs(53, false, first)).toBe(true);
  expect(savePairs(53, false, second)).toBe(true);
  expect(savePairs(53, false, { ...stale, marks: ['miss'], picks: ['lower'] })).toBe(false);
  expect(loadPairs(data, 53, false)).toEqual(second);
});
