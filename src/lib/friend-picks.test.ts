import { expect, test } from 'bun:test';
import type { Release } from './daily-month';
import type { Pair } from './daily-set';
import { challengeText, dealTag, friendHash, friendLine, friendOnCard, friendPairs, readFriendHash, type FriendPicks } from './friend-picks';
import { realCandidates } from './play-pool.fixture';

/** Every fifth way to play a line of eight, and every way to answer ten pairs. */
const all: FriendPicks[] = [
  ...Array.from({ length: 1024 }, (_, ways): FriendPicks => ({ game: 'pairs', day: ways % 400, deal: (ways * 1301) % 36 ** 4, picks: Array.from({ length: 10 }, (_, bit) => (ways >> bit) & 1) })),
  ...Array.from({ length: 72_576 }, (_, step): FriendPicks => {
    let rest = step * 5;
    return { game: 'lineup', day: step % 400, deal: (step * 1301) % 36 ** 4, picks: Array.from({ length: 8 }, (_, round) => { const pick = rest % (round + 2); rest = Math.floor(rest / (round + 2)); return pick; }) };
  }),
];
const one = all[4001], link = friendHash(one);

test('a link brings back exactly the picks it was made from', () => {
  for (const picks of all) expect(readFriendHash(friendHash(picks))).toEqual(picks);
});

test('a link that is cut off, altered, oversized or from elsewhere is no link', () => {
  for (let end = 0; end < link.length; end++) expect(readFriendHash(link.slice(0, end))).toBeNull();
  for (let at = 1; at < link.length; at++) for (const letter of '0k-<') if (letter !== link[at]) expect(readFriendHash(link.slice(0, at) + letter + link.slice(at + 1))).toBeNull();
  for (const hash of [`${link}0`, `${link} `, `${link}\n`, link + 'a'.repeat(1e6), link.toUpperCase(), `${link}&name=Sam`, link.replace('#lineup', '#budget'), link.replace('#lineup', '#__proto__'), '#endless-77-4', '#lineup', '#lineup-<b>hi</b>', '']) expect(readFriendHash(hash)).toBeNull();
});

test('a link does not spell the picks out, and holds nothing but the game, the day and numbers', () => {
  const higher = (day: number) => friendHash({ game: 'pairs', day, deal: 5, picks: Array(10).fill(1) });
  expect(new Set([53, 54, 55, 56].map((day) => higher(day).split('-')[2].slice(0, 4))).size).toBe(4);
  for (const picks of all.slice(0, 2000)) expect(friendHash(picks)).toMatch(/^#(pairs|lineup)-\d+-[0-9a-z]{11}$/);
});

const models = realCandidates.slice(0, 20), byKey = new Map(models.map((model) => [model.key, model]));
const pairs: Pair[] = Array.from({ length: 10 }, (_, index) => ({ question: index % 3 ? 'index' : 'cost', left: models[index * 2].key, right: models[index * 2 + 1].key }));
const release = (name: string, date: string): Release => ({ key: name, name, lab: 'Lab', date, index: null, price: null, speed: null, path: null });

test('only a finished game on the day’s saved cards can be sent', () => {
  const game = { game: 'pairs' as const, day: 53, cards: pairs, picks: Array(10).fill(1), dealt: pairs };
  const text = challengeText(game, 'https://x/play')!;
  expect(readFriendHash(text.slice(text.lastIndexOf('#')))).toEqual({ game: 'pairs', day: 53, deal: dealTag(pairs), picks: game.picks });
  expect(challengeText({ ...game, dealt: undefined }, 'x')).toBeNull();
  expect(challengeText({ ...game, dealt: [...pairs].reverse() }, 'x')).toBeNull();
  expect(challengeText({ ...game, picks: game.picks.slice(1) }, 'x')).toBeNull();
});

test('the friend is marked by the same rules as the player', () => {
  const marks = friendPairs(pairs, Array(10).fill(1), byKey);
  pairs.forEach(({ left, right, question }, round) => expect(marks[round] === 'hit').toBe(byKey.get(right)![question] > byKey.get(left)![question]));
  // On the table b, then a, d and c: the friend puts a right, d one place early, and c two places early.
  const cards = [release('b', '2024-03-01'), release('a', '2023-01-01'), release('d', '2026-01-01'), release('c', '2025-01-01')];
  expect(friendLine(cards, [0, 1, 0]).map((placed) => placed.off)).toEqual([0, -1, -2]);
  expect([[0, 0], [2, 0], [0, -1], [-1, -1], [1, 3]].map(([mine, theirs]) => friendOnCard(mine, theirs))).toEqual([
    'Your friend got it too.', 'Your friend got it right.', 'Your friend put it one place too early.', 'Your friend put it there too.', 'Your friend put it 3 places too late.']);
});
