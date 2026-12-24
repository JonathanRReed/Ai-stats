import { expect, test } from 'bun:test';
import committed from '../data/daily-deals.json';
import { bestHand, bustOdds, playCard, spentCents } from './budget-game';
import { candidatesByKey, dataForDay, dealFor, emptyDeals, fromRuns, nameDays, openDay, releasePool, toRuns, type DealsFile } from './daily-deals';
import { addDay, assertKept, daysToHold, DAYS_AHEAD, pickDays, printDeals, saveMissing } from './daily-deals-writer';
import { chartSpan, cluesFor, dayDate, guessMark, placementError, placementScore, utcDayIndex, type GameData } from './daily-game';
import { judge, lineOf } from './daily-lineup';
import { ARCHIVE_DAYS } from './daily-set';
import { correctAnswer, shownValue } from './higher-lower';
import { LINEUP_RELEASES } from './lineup-releases.fixture';
import { factFor } from './play-facts';
import { realCandidates, realPoints } from './play-pool.fixture';

const data: GameData = {
  axis: 'task-cost', indexVersion: '5', dataDate: '2026-12-09',
  points: realPoints,
  candidates: realCandidates.map((item, index) => ({ ...item, pointId: realPoints.find((point) => point.family === item.key && point.y === item.index && point.x === item.cost)!.id, speed: 40 + index, blendedPrice: 1 + index / 8 })),
  placeable: realCandidates.filter((item) => item.release).map((item) => item.key), releases: LINEUP_RELEASES,
};
const TODAY = 60;
const file = saveMissing(emptyDeals(), data, TODAY);
const page = (now: GameData, saved: DealsFile = file): GameData => ({ ...now, saved: JSON.stringify(saved) });

/** Everything a correction can touch, touched at once: each Index and cost moved, each date moved, and today's answers gone. */
const asked = dealFor(data, TODAY);
const corrected: GameData = (() => {
  const gone = new Set([asked.dots![0], asked.place[0], asked.pairs[0].right, asked.budget[0].cards[0].key]);
  const candidates = data.candidates.filter((item) => !gone.has(item.key)).map((item) => ({ ...item, index: 100 - item.index, cost: 40 / item.cost, speed: 500, release: '2025-01-01' }));
  const points = data.points.filter((item) => !gone.has(item.family)).map((item) => ({ ...item, y: 100 - item.y, x: 40 / item.x, release: '2025-01-01' }));
  const lost = new Set([asked.lineup[0], asked.lineup[1]].map((key) => releasePool(data).find((item) => item.key === key)!.name));
  const releases = LINEUP_RELEASES.split('\n').filter((line) => !lost.has(line.split('|')[0])).map((line) => line.replace(/\|\d{4}-\d{2}-\d{2}\|/, '|2024-06-01|')).join('\n');
  return { ...data, axis: 'blended-price', indexVersion: '6', candidates, points, placeable: candidates.map((item) => item.key), releases };
})();

test('a saved day deals exactly what the rules dealt on the data it was saved from', () => {
  for (const day of daysToHold(TODAY)) expect(openDay(file, day)!.deal).toEqual(dealFor(data, day));
});

test('a saved day plays and scores as it was dealt after its numbers are corrected and its models leave', () => {
  const before = data, after = dataForDay(page(corrected), TODAY), deal = dealFor(page(corrected), TODAY);
  expect(deal).toEqual(asked);
  // The newest data's date is not the day a saved puzzle's numbers are from.
  expect([after.dataDate, dataForDay(corrected, TODAY).dataDate]).toEqual([null, '2026-12-09']);
  const was = candidatesByKey(before), is = candidatesByKey(after);
  // Higher or lower: the right answer and the values printed.
  for (const { left, right, question } of deal.pairs) {
    expect(correctAnswer(is.get(left)!, is.get(right)!, question)).toBe(correctAnswer(was.get(left)!, was.get(right)!, question));
    expect(shownValue(is.get(right)!, question)).toBe(shownValue(was.get(right)!, question));
  }
  // Six names, six dots: every dot is where it was, under the number it had.
  expect(deal.dots!.map((key) => [is.get(key)!.family, is.get(key)!.index, is.get(key)!.cost])).toEqual(deal.dots!.map((key) => [was.get(key)!.family, was.get(key)!.index, was.get(key)!.cost]));
  // Place the release: the score of a pick.
  for (const key of deal.place) expect(placementScore(placementError(40, is.get(key)!.index))).toBe(placementScore(placementError(40, was.get(key)!.index)));
  // The fact under a reveal.
  for (const key of [...deal.dots!, ...deal.place]) expect(factFor(after, is.get(key)!)).toBe(factFor({ ...before, dealt: deal }, was.get(key)!));
  // Line up: which gap is right.
  const dated = (from: GameData) => new Map(releasePool(from).map((item) => [item.key, item]));
  const [dates, kept] = [dated(before), dated(after)];
  deal.lineup.slice(1).forEach((key, step) => {
    const line = (from: typeof kept) => lineOf(deal.lineup.slice(0, step + 1).map((other) => from.get(other)!));
    for (let gap = 0; gap <= step + 1; gap++) expect(judge(line(kept), kept.get(key)!, gap)).toEqual(judge(line(dates), dates.get(key)!, gap));
  });
  // Under budget: the odds, the bill and the best hand.
  deal.budget.forEach((hand, index) => {
    const played = playCard(hand, 'take'), first = playCard(asked.budget[index], 'take');
    expect([bustOdds(hand), spentCents(played), bestHand(hand.cards, hand.budget)]).toEqual([bustOdds(asked.budget[index]), spentCents(first), bestHand(asked.budget[index].cards, hand.budget)]);
  });
});

test('the writer refuses a day that is already saved, whatever the data says', () => {
  expect(() => addDay(file, data, TODAY)).toThrow('already saved');
  expect(() => addDay(file, corrected, TODAY)).toThrow('already saved');
});

test('a later save adds days and leaves every saved day and row as it was', () => {
  const changed: GameData = { ...data, candidates: data.candidates.slice(1).map((item) => ({ ...item, index: item.index + 1 })), points: data.points.filter((item) => item.family !== data.candidates[0].key).map((item) => ({ ...item, y: item.y + 1 })), placeable: data.placeable.slice(1) };
  const later = saveMissing(file, changed, TODAY + 2);
  expect(Object.keys(later.days).filter((date) => !file.days[date])).toEqual([dayDate(TODAY + DAYS_AHEAD + 1), dayDate(TODAY + DAYS_AHEAD + 2)]);
  // Read back from print, as the next build does.
  const printed = JSON.parse(printDeals(later)) as DealsFile;
  for (const day of daysToHold(TODAY)) expect(openDay(printed, day)).toEqual(openDay(file, day));
  // The new days do use the corrected data.
  expect(openDay(printed, TODAY + DAYS_AHEAD + 1)!.points[1].y).toBe(changed.points[1].y);
  // In the file, a day's diff is added lines only. A line that was last gains a comma.
  const lines = new Set(printDeals(later).split('\n').map((line) => line.replace(/,$/, '')));
  for (const line of printDeals(file).split('\n')) expect(lines).toContain(line.replace(/,$/, ''));
});

test('a file in which anything saved has moved is never written', () => {
  const edit = (change: (copy: DealsFile) => void) => { const copy = structuredClone(file); change(copy); return copy; };
  expect(() => assertKept(file, structuredClone(file))).not.toThrow();
  expect(() => assertKept(file, edit((copy) => { copy.records[3] += '0'; }))).toThrow('records');
  expect(() => assertKept(file, edit((copy) => { copy.days[dayDate(TODAY)].dots![0] += 1; }))).toThrow(dayDate(TODAY));
  expect(() => assertKept(file, edit((copy) => { delete copy.days[dayDate(TODAY)]; }))).toThrow(dayDate(TODAY));
  // Replacing one day excuses that day alone, and never a row.
  const [one, other] = [dayDate(TODAY + 1), dayDate(TODAY + 2)];
  const move = (copy: DealsFile, date: string) => { copy.days[date].dots![0] += 1; };
  expect(() => assertKept(file, edit((copy) => move(copy, one)), one)).not.toThrow();
  expect(() => assertKept(file, edit((copy) => { move(copy, one); move(copy, other); }), one)).toThrow(other);
  expect(() => assertKept(file, edit((copy) => { copy.records[3] += '0'; }), one)).toThrow('records');
});

test('thin data saves nothing', () => {
  expect(() => addDay(emptyDeals(), { ...data, axis: 'blended-price' }, TODAY)).toThrow('budget');
  expect(() => addDay(emptyDeals(), { ...data, releases: '' }, TODAY)).toThrow('lineup');
});

test('no new day deals Guess the month, and the days that hold one keep it', () => {
  const live = committed as unknown as DealsFile, last = utcDayIndex(new Date(Object.keys(live.days).at(-1)!));
  const held = Object.entries(live.days).filter(([, saved]) => saved.month);
  expect(held.length).toBeGreaterThan(0);
  const next = saveMissing(live, data, last);
  const first = dayDate(last + 1);
  expect(next.days[first]).not.toHaveProperty('month');
  for (const [date, saved] of held) {
    expect(next.days[date]).toEqual(saved);
    // The page ships it, and the game opens on the same five.
    const day = utcDayIndex(new Date(date)), shipped = page(corrected, pickDays(next, [day]));
    expect(dealFor(shipped, day).month).toEqual(openDay(live, day)!.deal.month!);
    expect(dealFor(shipped, day).month).toHaveLength(5);
  }
  expect(dealFor(page(data, next), last + 1).month).toBeUndefined();
});

test('Name the dot stays on the days that were saved with it, and the first day after them holds six dots', () => {
  const live = committed as unknown as DealsFile, held = Object.entries(live.days).filter(([, saved]) => saved.name !== undefined && !saved.dots).map(([date]) => date);
  const last = utcDayIndex(new Date(Object.keys(live.days).at(-1)!)), next = saveMissing(live, data, last), shown = page(corrected, next);
  expect(held.length).toBeGreaterThan(0);
  expect(nameDays(shown).map(dayDate)).toEqual(held);
  for (const date of held) {
    const day = utcDayIndex(new Date(date)), deal = dealFor(shown, day);
    expect(next.days[date]).toEqual(live.days[date]);
    expect([deal.name, deal.dots]).toEqual([openDay(live, day)!.deal.name, undefined]);
    // Its guesses and clues are judged on the numbers it was saved with.
    const saved = openDay(live, day)!, then = saved.candidates.find((item) => item.key === deal.name)!, view = dataForDay(shown, day), now = candidatesByKey(view).get(deal.name!)!;
    expect(cluesFor(now)).toEqual(cluesFor(then));
    for (const guess of saved.candidates) expect(guessMark(candidatesByKey(view).get(guess.key)!, now, chartSpan(view.points))).toBe(guessMark(guess, then, chartSpan(saved.points)));
  }
  const first = dealFor(shown, last + 1);
  expect([first.name, first.dots?.length]).toEqual([undefined, 6]);
  expect(next.days[dayDate(last + 1)]).not.toHaveProperty('name');
});

test('a day with no saved deal is dealt by the rules on current data', () => {
  const far = TODAY + DAYS_AHEAD + 1;
  expect(dataForDay(page(corrected), far).points).toBe(corrected.points);
  expect(dealFor(page(data), far)).toEqual(dealFor(data, far));
});

test('a game a saved day does not hold yet is dealt around the ones it does', () => {
  const partial = structuredClone(file);
  delete partial.days[dayDate(TODAY)].budget;
  const deal = dealFor(page(corrected, partial), TODAY);
  expect(deal.budget).toHaveLength(3);
  const cards = deal.budget.flatMap((hand) => hand.cards.map((card) => card.key));
  for (const key of [...deal.dots!, ...deal.place]) expect(cards).not.toContain(key);
});

test('a page ships only the days it can show, and they read the same', () => {
  const long = saveMissing(file, data, TODAY + 30);
  const days = daysToHold(TODAY + 30), picked = pickDays(long, days);
  expect(Object.keys(picked.days)).toEqual(days.map(dayDate));
  expect(days).toHaveLength(ARCHIVE_DAYS + 1 + DAYS_AHEAD);
  for (const day of days) expect(openDay(picked, day)).toEqual(openDay(long, day));
});

test('row lists survive being written as runs', () => {
  for (const rows of [[], [4], [0, 1, 2], [0, 1, 5, 7, 8, 9, 3]]) expect(fromRuns(toRuns(rows))).toEqual(rows);
});

test('the committed file opens on every day it holds', () => {
  const saved = committed as unknown as DealsFile, dates = Object.keys(saved.days);
  expect(dates).toEqual([...dates].sort());
  for (const date of dates) {
    const { deal, candidates, reserve, releases } = openDay(saved, utcDayIndex(new Date(date)))!;
    const models = new Set([...candidates, ...reserve].map((item) => item.key)), dated = new Set(releases.map((item) => item.key));
    for (const key of [...(deal.dots ?? [deal.name!]), ...deal.place!, ...deal.pairs!.flatMap((pair) => [pair.left, pair.right])]) expect(models).toContain(key);
    for (const key of [...(deal.month ?? []), ...deal.lineup!]) expect(dated).toContain(key);
    for (const card of deal.budget!.flatMap((hand) => hand.cards)) expect(card.lab && Number.isInteger(card.cents)).toBe(true);
  }
});
