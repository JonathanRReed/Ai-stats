/**
 * Rules for "Under budget" at /play: a push-your-luck card game on measured cost per task.
 * A hand deals models one at a time with the cost hidden. Taking one flips its cost and spends it;
 * its Index joins the hand. Every price in the hand is on show, but not whose it is. Passing flips the cost too, and the card is gone. Going over the budget
 * busts the hand. Pure and seeded, like the other daily rules: no clock, no storage, no network.
 */
import { hashString, scoreMark, type BlockMark, type GameData } from './daily-game';
import type { DailyStatus } from './daily-set';

/** One measured record as a card. Values travel with a stored hand, so a rebuild never changes a game under way. */
export type BudgetCard = {
  id: string;
  /** Candidate key of the model family. */
  key: string;
  family: string;
  lab: string;
  /** The recorded reasoning level, or null when none is recorded. */
  effort: string | null;
  index: number;
  /** Cost per task in whole cents, as the page prints it. Whole numbers keep every sum exact. */
  cents: number;
};
export type BudgetMove = 'take' | 'pass';
export type BudgetHand = {
  /** The budget, in cents. */
  budget: number;
  cards: BudgetCard[];
  /** One per card already played. */
  moves: BudgetMove[];
  /** The player stopped before the last card. */
  banked: boolean;
};
export type BudgetPlay = {
  hands: BudgetHand[];
  /** The hand on screen. It moves past a finished hand only when the player does; past the last one, the day's total shows. */
  at: number;
};

export const HAND_COUNT = 3;
/** Under ten cents a task, taking a card is never a decision, so those records stay out of the deck. */
export const MIN_CENTS = 10;
/** Fewer cards than this cannot deal three different hands. */
export const MIN_DECK = 40;

/** Every record that can be a card. Empty when cost per task is not recorded for this build. */
export function budgetDeck(data: Pick<GameData, 'axis' | 'points' | 'candidates' | 'reserve'>): BudgetCard[] {
  if (data.axis !== 'task-cost') return [];
  const models = new Map([...(data.reserve ?? []), ...data.candidates].map((model) => [model.key, model]));
  return data.points.flatMap((point) => {
    const model = models.get(point.family);
    const cents = Math.round(point.x * 100);
    if (!model || !Number.isFinite(point.y) || !(cents >= MIN_CENTS)) return [];
    return [{ id: point.id, key: model.key, family: model.family, lab: model.provider, effort: point.effort ?? null, index: point.y, cents }];
  });
}

/* Dealing ------------------------------------------------------------------ */
type Level = {
  /** Budgets to choose from, in dollars. */
  budgets: number[];
  /** One card per entry: the range its cost falls in, as a share of the budget. */
  slots: Array<[number, number]>;
  /** What all the cards would cost together, as a share of the budget. */
  total: [number, number];
};
/**
 * Three hands, harder as they go: more cards, less room, and more cards that would each end the
 * hand on their own. The shares were set by simulating a year of days (see budget-game.test.ts).
 */
export const LEVELS: Level[] = [
  { budgets: [6, 8, 10], slots: [[0.9, 3], [0.25, 0.6], [0.15, 0.4], [0.1, 0.35], [0.05, 0.25], [0.03, 0.2]], total: [1.5, 5] },
  { budgets: [4, 5, 8, 12], slots: [[1.01, 3], [0.5, 1.2], [0.25, 0.6], [0.2, 0.5], [0.1, 0.4], [0.08, 0.3], [0.04, 0.2]], total: [2, 6] },
  { budgets: [3, 5, 8, 15], slots: [[1.01, 3], [0.6, 1.3], [0.35, 0.9], [0.25, 0.6], [0.2, 0.5], [0.15, 0.45], [0.1, 0.35], [0.05, 0.25]], total: [2.5, 7] },
];
const ATTEMPTS = 24;

const sum = (values: number[]): number => values.reduce((total, value) => total + value, 0);

/** How many of the things that make a hand worth playing this one lacks. */
function faults(cards: BudgetCard[], budget: number, level: Level): number {
  const total = sum(cards.map((card) => card.cents)) / budget;
  const families = new Map<string, number>();
  for (const card of cards) families.set(card.key, (families.get(card.key) ?? 0) + 1);
  const best = bestHand(cards, budget);
  return [
    cards.length === level.slots.length,
    total >= level.total[0] && total <= level.total[1],
    // The same model twice, at two effort levels, teaches the most. Three times gives the hand away.
    [...families.values()].every((count) => count <= 2),
    new Set(cards.map((card) => card.lab)).size >= 4,
    best.picks.length >= 2 && best.picks.length <= cards.length - 2,
  ].filter((met) => !met).length;
}

/**
 * One hand. Every card is won on its own hash inside a cost band, so one model joining the data
 * moves the few hands it wins and leaves the rest alone.
 */
export function dealHand(deck: BudgetCard[], seed: string, levelIndex: number, used: Iterable<string> = []): BudgetHand | null {
  const level = LEVELS[Math.min(levelIndex, LEVELS.length - 1)];
  const budget = level.budgets[hashString(`${seed}:budget`) % level.budgets.length] * 100;
  const skip = new Set(used);
  let kept: BudgetCard[] = [], fewest = Infinity;
  for (let attempt = 0; attempt < ATTEMPTS && fewest > 0; attempt++) {
    const cards: BudgetCard[] = [];
    level.slots.forEach(([low, high], slot) => {
      let best: BudgetCard | null = null, bestHash = Infinity;
      for (const card of deck) {
        if (skip.has(card.id) || cards.includes(card) || card.cents < low * budget || card.cents > high * budget) continue;
        const hash = hashString(`${seed}:${attempt}:${slot}:${card.id}`);
        if (hash < bestHash || (hash === bestHash && best && card.id < best.id)) { best = card; bestHash = hash; }
      }
      if (best) cards.push(best);
    });
    const lacking = faults(cards, budget, level);
    if (lacking < fewest) { fewest = lacking; kept = cards; }
  }
  if (kept.length < 3) return null;
  return { budget, cards: shuffled(kept, seed), moves: [], banked: false };
}

/**
 * The deal order. The dearest card never comes in the first third: once it has gone by, the rest
 * is safe, and a hand that is safe from the start has nothing to risk.
 */
function shuffled(cards: BudgetCard[], seed: string): BudgetCard[] {
  const dearest = cards.reduce((top, card) => (card.cents > top.cents ? card : top));
  let order: BudgetCard[] = cards;
  for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
    const rank = new Map(cards.map((card) => [card.id, hashString(`${seed}:order:${attempt}:${card.id}`)]));
    order = [...cards].sort((a, b) => rank.get(a.id)! - rank.get(b.id)! || (a.id < b.id ? -1 : 1));
    if (order.indexOf(dearest) >= cards.length / 3) break;
  }
  return order;
}

/**
 * The day's three hands. `avoidFamilies` are answers in the other dailies, `avoidIds` the records
 * they ask about, so no card gives another game away.
 */
export function dailyHands(deck: BudgetCard[], day: number, avoidFamilies: Iterable<string> = [], avoidIds: Iterable<string> = []): BudgetHand[] {
  if (!Number.isInteger(day) || day < 0) return [];
  const families = new Set(avoidFamilies), ids = new Set(avoidIds);
  const open = deck.filter((card) => !families.has(card.key) && !ids.has(card.id));
  const pool = open.length >= MIN_DECK ? open : deck;
  const hands: BudgetHand[] = [];
  for (let level = 0; level < HAND_COUNT; level++) {
    const hand = dealHand(pool, `budget:${day}:${level}`, level, hands.flatMap((dealt) => dealt.cards.map((card) => card.id)));
    if (hand) hands.push(hand);
  }
  return hands;
}

/* What a player can see ------------------------------------------------------ */
/** The prices not yet matched to a card, cheapest first. They are on the table from the start; which card has which is the game. */
export const hiddenPrices = (hand: BudgetHand): number[] => hand.cards.slice(hand.moves.length).map((card) => card.cents).sort((a, b) => a - b);
/** The share of those prices that would break the budget: what the player can work out before taking a card. */
export function bustOdds(hand: BudgetHand): number {
  const prices = hiddenPrices(hand), left = leftCents(hand);
  return prices.length ? prices.filter((price) => price > left).length / prices.length : 0;
}

/* Playing ------------------------------------------------------------------ */
export const takenCards = (hand: BudgetHand): BudgetCard[] => hand.cards.filter((_, index) => hand.moves[index] === 'take');
export const spentCents = (hand: BudgetHand): number => sum(takenCards(hand).map((card) => card.cents));
export const leftCents = (hand: BudgetHand): number => hand.budget - spentCents(hand);
export const isBust = (hand: BudgetHand): boolean => leftCents(hand) < 0;
export const isOver = (hand: BudgetHand): boolean => hand.banked || isBust(hand) || hand.moves.length >= hand.cards.length;
/** The Index points in the hand. Decimals are kept to the one place the source prints. */
export const handPoints = (cards: BudgetCard[]): number => Number(sum(cards.map((card) => card.index)).toFixed(1));

/** Plays the next card. A finished hand is returned as it was. */
export function playCard(hand: BudgetHand, move: BudgetMove): BudgetHand {
  return isOver(hand) ? hand : { ...hand, moves: [...hand.moves, move] };
}
/** Keeps what is held and ends the hand. */
export const bankHand = (hand: BudgetHand): BudgetHand => (isOver(hand) ? hand : { ...hand, banked: true });

export type BestHand = { picks: number[]; points: number; cents: number };
const bestCache = new WeakMap<BudgetCard[], BestHand>();
/** The highest Index total the budget could have bought, by checking every combination. Ties go to the cheaper hand. */
export function bestHand(cards: BudgetCard[], budget: number): BestHand {
  const cached = bestCache.get(cards);
  if (cached) return cached;
  let points = 0, cents = 0, mask = 0;
  for (let candidate = 1; candidate < 1 << cards.length; candidate++) {
    let cost = 0, value = 0;
    for (let index = 0; index < cards.length; index++) {
      if (candidate & (1 << index)) { cost += cards[index].cents; value += cards[index].index; }
    }
    value = Number(value.toFixed(1));
    if (cost <= budget && (value > points || (value === points && cost < cents))) { points = value; cents = cost; mask = candidate; }
  }
  const best = { picks: cards.flatMap((_, index) => (mask & (1 << index) ? [index] : [])), points, cents };
  bestCache.set(cards, best);
  return best;
}

/**
 * After a bust: the strongest card that would have fitted in place of the one that broke the budget.
 * It cost no more than what was left just before, so it would have fitted whenever it came up.
 * Null when the hand did not bust, or nothing would have.
 */
export function wouldHaveFit(hand: BudgetHand): BudgetCard | null {
  if (!isBust(hand)) return null;
  const room = leftCents(hand) + takenCards(hand).at(-1)!.cents;
  return hand.cards.filter((card, index) => hand.moves[index] !== 'take' && card.cents <= room)
    .sort((a, b) => b.index - a.index || a.cents - b.cents)[0] ?? null;
}

/** After a bust: what stopping one card sooner would have kept, and scored. Null when nothing was held yet. */
export function ifStopped(hand: BudgetHand): { points: number; percent: number } | null {
  if (!isBust(hand)) return null;
  const held = { ...hand, moves: hand.moves.slice(0, -1), banked: true };
  const points = handPoints(takenCards(held));
  return points > 0 ? { points, percent: handPercent(held) } : null;
}

/* Looking back ------------------------------------------------------------- */
/** One decision of a finished hand: the prices left when it was made, and how many of them fitted what was left to spend. */
export type HandCall = {
  /** The card on offer. */
  index: number;
  move: BudgetMove | 'stop';
  fitted: number;
  prices: number;
  /** Whether this card's own price was one of them. */
  fits: boolean;
  /** Index points the best total still in reach fell by. */
  lost: number;
};
/** The best total a player could still end on, with these cards to come. */
const inReach = (hand: BudgetHand): number =>
  (isBust(hand) ? 0 : handPoints(takenCards(hand)) + bestHand(hand.cards.slice(hand.moves.length), leftCents(hand)).points);

/** Every decision of a finished hand, in order. Empty while it is being played: the lines give prices away. */
export function handCalls(hand: BudgetHand): HandCall[] {
  if (!isOver(hand)) return [];
  const stopped = hand.banked && hand.moves.length < hand.cards.length;
  return [...hand.moves, ...(stopped ? ['stop' as const] : [])].map((move, index) => {
    const before: BudgetHand = { ...hand, moves: hand.moves.slice(0, index), banked: false };
    const prices = hiddenPrices(before), left = leftCents(before);
    const after = move === 'stop' ? handPoints(takenCards(before)) : inReach({ ...before, moves: hand.moves.slice(0, index + 1) });
    return { index, move, fitted: prices.filter((price) => price <= left).length, prices: prices.length, fits: hand.cards[index].cents <= left, lost: Number((inReach(before) - after).toFixed(1)) };
  });
}
/** The decision that lost the most, the first of them on a tie. Null when none lost anything. */
export const costliestCall = (hand: BudgetHand): HandCall | null =>
  handCalls(hand).reduce<HandCall | null>((worst, call) => (call.lost > (worst?.lost ?? 0) ? call : worst), null);

/** A finished hand as a share of the best one, in whole percent. 100 is kept for the best hand itself. */
export function handPercent(hand: BudgetHand): number {
  if (isBust(hand)) return 0;
  const best = bestHand(hand.cards, hand.budget).points;
  return best > 0 ? Math.floor((handPoints(takenCards(hand)) / best) * 100 + 1e-9) : 0;
}
/** The day's score: the average of its hands. */
export const playPercent = (hands: BudgetHand[]): number => (hands.length ? Math.floor(sum(hands.map(handPercent)) / hands.length) : 0);
export const percentMark = (percent: number): BlockMark => scoreMark(percent * 10);

export function budgetStatus(play: BudgetPlay | null): DailyStatus {
  const hands = play?.hands ?? [], total = hands.length || HAND_COUNT;
  const over = hands.filter(isOver);
  const state = hands.length && over.length >= hands.length ? 'done' : hands.some((hand) => hand.moves.length || hand.banked) ? 'playing' : 'new';
  return {
    state, score: state === 'done' ? `${playPercent(hands)}%` : state === 'playing' ? `${over.length} of ${total}` : '',
    marks: Array.from({ length: total }, (_, index) => (hands[index] && isOver(hands[index]) ? percentMark(handPercent(hands[index])) : null)), hints: 0,
  };
}

/* Stored progress ------------------------------------------------------------ */
const isRecord = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === 'object';
const isCard = (value: unknown): value is BudgetCard => isRecord(value) &&
  ['id', 'key', 'family', 'lab'].every((field) => typeof value[field] === 'string') && (value.effort === null || typeof value.effort === 'string') &&
  typeof value.index === 'number' && Number.isFinite(value.index) && Number.isInteger(value.cents) && (value.cents as number) > 0;
export const isBudgetHand = (value: unknown): value is BudgetHand => isRecord(value) &&
  Number.isInteger(value.budget) && (value.budget as number) > 0 && typeof value.banked === 'boolean' &&
  Array.isArray(value.cards) && value.cards.length > 0 && value.cards.length <= 12 && value.cards.every(isCard) &&
  Array.isArray(value.moves) && value.moves.length <= value.cards.length && value.moves.every((move) => move === 'take' || move === 'pass');
export const isBudgetPlay = (value: unknown): value is BudgetPlay => isRecord(value) &&
  Array.isArray(value.hands) && value.hands.length > 0 && value.hands.length <= HAND_COUNT && value.hands.every(isBudgetHand) &&
  Number.isInteger(value.at) && (value.at as number) >= 0 && value.hands.every((hand, index) => index >= (value.at as number) || isOver(hand));
/** The endless deal after the day's hands. `total` adds up the finished ones; `open` is the day it was left on screen. */
export type FreeDeal = { hand: BudgetHand; number: number; total: number; open?: number | null };
export const isFreeDeal = (value: unknown): value is FreeDeal => isRecord(value) && isBudgetHand(value.hand) &&
  Number.isInteger(value.number) && (value.number as number) > 0 && typeof value.total === 'number' && Number.isFinite(value.total) &&
  (value.open === undefined || value.open === null || Number.isInteger(value.open));

export type BudgetStats = { days: number; total: number; best: number; busts: number; perfect: number; lastDay: number | null };
export const emptyBudgetStats = (): BudgetStats => ({ days: 0, total: 0, best: 0, busts: 0, perfect: 0, lastDay: null });
export const isBudgetStats = (value: unknown): value is BudgetStats => isRecord(value) &&
  ['days', 'total', 'best', 'busts', 'perfect'].every((field) => Number.isInteger(value[field]) && (value[field] as number) >= 0) &&
  (value.lastDay === null || Number.isInteger(value.lastDay));
/** Adds a finished day once. */
export function recordBudgetDay(stats: BudgetStats, day: number, hands: BudgetHand[]): BudgetStats {
  if (stats.lastDay !== null && day <= stats.lastDay) return stats;
  const percent = playPercent(hands);
  return {
    days: stats.days + 1, total: stats.total + percent, best: Math.max(stats.best, percent),
    busts: stats.busts + hands.filter(isBust).length, perfect: stats.perfect + hands.filter((hand) => handPercent(hand) === 100).length, lastDay: day,
  };
}

/* Words ---------------------------------------------------------------------- */
export const dollars = (cents: number): string => `$${(cents / 100).toFixed(2)}`;
/** Whole-dollar budgets read as "$12". */
export const budgetLabel = (cents: number): string => (cents % 100 ? dollars(cents) : `$${cents / 100}`);
const EFFORT: Record<string, string> = { xhigh: 'Extra high effort', none: 'No reasoning' };
export const effortLabel = (effort: string): string => EFFORT[effort] ?? `${effort[0].toUpperCase()}${effort.slice(1)} effort`;

/** What a call was worth on the odds, then how its card turned out. */
function callVerdict({ move, fitted, prices, fits }: HandCall): string {
  const share = fitted / prices;
  if (move === 'take') {
    if (share === 1) return 'Safe.';
    if (share === 0) return 'Sure to bust.';
    if (share === 0.5) return fits ? 'Even odds, good card.' : 'Even odds, bad card.';
    if (share > 0.5) return fits ? 'Good call.' : 'Good call, bad card.';
    return fits ? 'Lucky.' : 'Long shot.';
  }
  const word = move === 'pass' ? 'pass' : 'stop';
  if (share < 0.5) return fits ? `Good ${word}, cheap card.` : `Good ${word}.`;
  if (!fits) return share === 0.5 ? `Even odds, good ${word}.` : `Lucky ${word}.`;
  return move === 'stop' ? 'Stopped early.' : share === 1 ? 'Safe to take.' : 'So did this one.';
}
/** "3 of 4 prices fitted. Good call, bad card." It counts prices, because the odds know nothing of what the player does. */
export const callLine = (call: HandCall): string => `${call.fitted} of ${call.prices} ${call.prices === 1 ? 'price' : 'prices'} fitted. ${callVerdict(call)}`;
