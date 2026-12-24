/**
 * Playing a daily against a friend's picks. A link carries the game, the day and one choice per round,
 * and the friend's page works out the rest from its own saved deal.
 *
 * Anyone can write a link, so nothing in one is trusted: it is a fixed length, it can only spell choices
 * the game allows, and no text from it is ever shown. The choices are shifted by a number the day gives,
 * because a good player's picks are the answers and an address is easy to read. That keeps an honest
 * friend from seeing them early. It is not a lock, and the answers ship with the page anyway.
 */
import { hashString, puzzleNumber, type BlockMark, type GameCandidate } from './daily-game';
import { judge, LINEUP_CARDS, lineOf, verdict, type Placed } from './daily-lineup';
import type { Release } from './daily-month';
import { DAILY_NAMES, PAIR_COUNT, type Pair } from './daily-set';
import { correctAnswer } from './higher-lower';

export type FriendGame = 'pairs' | 'lineup';
/** `picks` has one number per round: 1 for higher and 0 for lower, or the gap a card went into. `deal` names the cards they were made on. */
export type FriendPicks = { game: FriendGame; day: number; deal: number; picks: number[] };

/** How many choices each round has. */
const CHOICES: Record<FriendGame, number[]> = {
  pairs: Array.from({ length: PAIR_COUNT }, () => 2),
  lineup: Array.from({ length: LINEUP_CARDS }, (_, step) => step + 2),
};
const waysOf = (game: FriendGame): number => CHOICES[game].reduce((ways, choices) => ways * choices, 1);

const PICKS = 4, DEAL = 4, CHECK = 3;
const LINK = new RegExp(`^#?(pairs|lineup)-(\\d{1,5})-([0-9a-z]{${PICKS + DEAL + CHECK}})$`);
const code = (value: number, length: number): string => value.toString(36).padStart(length, '0');
const checkOf = (game: FriendGame, day: number, body: string): string => code(hashString(`friend-check:${game}:${day}:${body}`) % 36 ** CHECK, CHECK);
const shiftOf = (game: FriendGame, day: number, deal: number): number => hashString(`friend:${game}:${day}:${deal}`) % waysOf(game);

/** A short number for a deal, so picks are never laid over other cards. */
export const dealTag = (deal: Pair[] | string[]): number =>
  hashString(deal.map((round) => (typeof round === 'string' ? round : `${round.question}:${round.left}:${round.right}`)).join('|')) % 36 ** DEAL;

export function friendHash({ game, day, deal, picks }: FriendPicks): string {
  const packed = CHOICES[game].reduce((sum, choices, round) => sum * choices + picks[round], 0);
  const body = code((packed + shiftOf(game, day, deal)) % waysOf(game), PICKS) + code(deal, DEAL);
  return `#${game}-${day}-${body}${checkOf(game, day, body)}`;
}

/** What a link says, or null for anything that is not a whole, unaltered one. */
export function readFriendHash(hash: string): FriendPicks | null {
  const match = LINK.exec(hash);
  if (!match) return null;
  const game = match[1] as FriendGame, day = Number(match[2]), body = match[3].slice(0, PICKS + DEAL);
  if (match[3].slice(PICKS + DEAL) !== checkOf(game, day, body)) return null;
  const ways = waysOf(game), shifted = parseInt(body.slice(0, PICKS), 36), deal = parseInt(body.slice(PICKS), 36);
  if (shifted >= ways) return null;
  let packed = (shifted - shiftOf(game, day, deal) + ways) % ways;
  const picks = CHOICES[game].map(() => 0);
  for (let round = picks.length - 1; round >= 0; round--) { picks[round] = packed % CHOICES[game][round]; packed = Math.floor(packed / CHOICES[game][round]); }
  return { game, day, deal, picks };
}

/** What a link is made from: the cards this browser played, its picks on them, and the day's saved deal. */
export type Finished = { game: FriendGame; day: number; cards: Pair[] | string[]; picks: number[]; dealt: Pair[] | string[] | undefined };
/** The message to send, or null when the game isn't finished or a friend's page would not hold the same cards. */
export function challengeText({ game, day, cards, picks, dealt }: Finished, url: string): string | null {
  const deal = dealTag(cards);
  if (!dealt || dealTag(dealt) !== deal || picks.length !== CHOICES[game].length) return null;
  return [`I played AI Stats ${DAILY_NAMES[game]} #${puzzleNumber(day)}. Each of my picks shows up after yours.`, url + friendHash({ game, day, deal, picks })].join('\n');
}

/* How the friend did, worked out here and never read from the link ------------ */
export const friendPairs = (pairs: Pair[], picks: number[], byKey: ReadonlyMap<string, GameCandidate>): BlockMark[] =>
  pairs.map(({ left, right, question }, round) => ((correctAnswer(byKey.get(left)!, byKey.get(right)!, question) === 'higher') === (picks[round] === 1) ? 'hit' : 'miss'));
/** One answer per card after the first. */
export const friendLine = (cards: Release[], picks: number[]): Placed[] =>
  cards.slice(1).map((card, round) => judge(lineOf(cards.slice(0, round + 1)), card, picks[round]));

/* Words ----------------------------------------------------------------------- */
export const friendOnPair = (mine: boolean, theirs: boolean): string => `Your friend ${theirs ? 'got it' : 'missed it'}${mine === theirs ? ' too' : ''}.`;
export function friendOnCard(mine: number, theirs: number): string {
  if (theirs === 0) return `Your friend got it${mine === 0 ? ' too' : ' right'}.`;
  if (mine === theirs) return 'Your friend put it there too.';
  const words = verdict({ off: theirs });
  return `Your friend put it ${words[0].toLowerCase()}${words.slice(1)}`;
}
export const versusLine = (mine: number, theirs: number): string =>
  mine === theirs ? `You and your friend tied at ${mine}.` : mine > theirs ? `You beat your friend, ${mine} to ${theirs}.` : `Your friend beat you, ${theirs} to ${mine}.`;
