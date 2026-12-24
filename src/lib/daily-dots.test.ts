import { expect, test } from 'bun:test';
import {
  checkDots, checkMark, dailyDots, dotGap, dotsOver, dotsSolved, DOT_CHECKS, DOT_COUNT, emptyDotsStats, isDotsPlay, newDots, putName, recordDotsDay, rightIn, SPACING, spacingFor, triedAt, type DotsPlay,
} from './daily-dots';
import { dayDate } from './daily-game';
import { dailyResultText, dotsStatus } from './daily-set';
import { realCandidates } from './play-pool.fixture';

const YEAR = Array.from({ length: 365 }, (_, day) => dailyDots(realCandidates, day));
const KEYS = ['a', 'b', 'c', 'd', 'e', 'f'];
/** Puts these names on dots 1 to 6, one after another. */
const place = (play: DotsPlay, names: string) => [...names].reduce((next, name, dot) => putName(next, name, dot), play);

test('every day of a year deals six different models, numbered from the cheapest', () => {
  for (const six of YEAR) {
    expect(new Set(six.map((model) => model.key)).size).toBe(DOT_COUNT);
    expect(six.map((model) => model.cost)).toEqual(six.map((model) => model.cost).sort((a, b) => a - b));
    // Two of a lab give a way in; three would give the rest away.
    for (const lab of new Set(six.map((model) => model.provider))) expect(six.filter((model) => model.provider === lab).length).toBeLessThanOrEqual(2);
  }
  expect(dailyDots([...realCandidates].reverse(), 60).map((model) => model.key)).toEqual(YEAR[60].map((model) => model.key));
});

test('no two dots overlap on a phone, and the week closes in from wide to tight', () => {
  const nearest = (day: number) => Math.min(...YEAR[day].flatMap((a) => YEAR[day].filter((b) => b !== a).map((b) => dotGap(a, b))));
  YEAR.forEach((_, day) => {
    // A numbered dot is 20px across.
    expect(nearest(day)).toBeGreaterThan(20);
    expect(nearest(day)).toBeGreaterThanOrEqual(spacingFor(day).least);
  });
  const weekday = (day: number) => new Date(`${dayDate(day)}T00:00:00Z`).getUTCDay();
  for (let day = 0; day < 14; day++) expect(spacingFor(day)).toBe([0, 6].includes(weekday(day)) ? SPACING.tight : weekday(day) <= 2 ? SPACING.wide : SPACING.middle);
});

test('a pool too thin for six dots deals none', () => {
  expect(dailyDots(realCandidates.slice(0, 5), 57)).toEqual([]);
  expect(dailyDots(realCandidates, -1)).toEqual([]);
});

test('a name goes on a dot, swaps with the one there, and goes back to the list when another comes from it', () => {
  let play = putName(newDots(KEYS), 'c', 0);
  expect(play.placed).toEqual(['c', null, null, null, null, null]);
  play = putName(putName(play, 'd', 1), 'c', 1);
  expect(play.placed).toEqual(['d', 'c', null, null, null, null]);
  expect(putName(play, 'e', 0).placed).toEqual(['e', 'c', null, null, null, null]);
  expect(putName(play, 'nobody', 0)).toBe(play);
});

test('a check needs all six, says how many, and is never spent twice on one arrangement', () => {
  const short = place(newDots(KEYS), 'abcde');
  expect(checkDots(short)).toBe(short);
  const once = checkDots(place(newDots(KEYS), 'abcdfe'));
  expect([once.checks.length, rightIn(KEYS, once.checks[0]), dotsOver(once)]).toEqual([1, 4, false]);
  expect(checkDots(once)).toBe(once);
  expect(triedAt(once)).toBe(0);
  const solved = checkDots(putName(once, 'e', 4));
  expect([dotsSolved(solved), dotsOver(solved), solved.checks.length]).toEqual([true, true, 2]);
  // Nothing moves once it is over.
  expect(putName(solved, 'a', 3)).toBe(solved);
});

test('four checks end it, solved or not', () => {
  const play = ['bacdef', 'cbadef', 'dbcaef', 'ebcdaf'].reduce((next, names) => checkDots(place(next, names)), newDots(KEYS));
  expect([play.checks.length, dotsOver(play), dotsSolved(play)]).toEqual([DOT_CHECKS, true, false]);
  expect(dotsStatus(play)).toMatchObject({ state: 'done', score: '4/6', marks: ['near', 'near', 'near', 'near'] });
});

test('the share text says how it went and names nothing', () => {
  const play = checkDots(putName(checkDots(place(newDots(KEYS), 'abcdfe')), 'e', 4));
  expect(dailyResultText('dots', 57, dotsStatus(play), 'u')).toBe('AI Stats daily #58 · Six names, six dots · 6/6 in 2 checks\n▣■\nu');
  expect(dotsStatus(newDots(KEYS))).toMatchObject({ state: 'new', score: '' });
  expect([checkMark(6, 6, true), checkMark(6, 6, false), checkMark(3, 6, false), checkMark(2, 6, true)]).toEqual(['bull', 'hit', 'near', 'miss']);
});

test('stored progress is validated before it is trusted', () => {
  const good = checkDots(place(newDots(KEYS), 'bacdef'));
  expect(isDotsPlay(good)).toBe(true);
  for (const bad of [null, [], {}, { ...good, keys: KEYS.slice(1) }, { ...good, placed: ['a', 'a', null, null, null, null] }, { ...good, checks: [KEYS, KEYS] }, { ...good, checks: [['a', 'b']] }, { ...good, placed: [1, null, null, null, null, null] }]) expect(isDotsPlay(bad)).toBe(false);
});

test('a finished day joins the stats once', () => {
  const solved = checkDots(place(newDots(KEYS), 'abcdef'));
  const stats = recordDotsDay(emptyDotsStats(), 57, solved);
  expect(stats).toEqual({ days: 1, solved: 1, checks: 1, lastDay: 57 });
  expect(recordDotsDay(stats, 57, solved)).toBe(stats);
  expect(recordDotsDay(stats, 58, newDots(KEYS))).toBe(stats);
});
