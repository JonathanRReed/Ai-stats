/**
 * Players for the fairness check of Under budget: each decides from what the screen shows, never
 * from the hidden cost.
 */
import { bankHand, handPercent, handPoints, hiddenPrices, isBust, isOver, leftCents, playCard, takenCards, type BudgetCard, type BudgetHand } from "./budget-game";

export type Player = (card: BudgetCard, hand: BudgetHand, random: () => number) => boolean;

/** A small seeded generator, so a run always gives the same numbers. */
export function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 2 ** 32; };
}

/**
 * Rough knowledge, written by hand and not fitted: a higher Index and more effort cost more, OpenAI
 * runs cheap for its scores and Grok runs dear. In cents.
 */
const roughCost = (card: BudgetCard): number =>
  12 * 3.5 ** (card.index / 20) * (/openai/i.test(card.lab) ? 0.35 : /xai/i.test(card.lab) ? 5 : 1.1) *
  ({ max: 2, xhigh: 1.4, high: 1, medium: 0.7, low: 0.6, minimal: 0.5, none: 0.5 }[card.effort ?? "high"] ?? 1);

/** The chance the card fits, given the prices on the table and, for `belief`, a rough idea of its cost. */
function chance(hand: BudgetHand, belief?: number): number {
  const left = leftCents(hand), prices = hiddenPrices(hand);
  const weigh = (price: number) => (belief === undefined ? 1 : Math.exp(-((Math.log(price / belief) / 0.75) ** 2) / 2) + 0.02);
  return prices.reduce((sum, price) => sum + (price <= left ? weigh(price) : 0), 0) / prices.reduce((sum, price) => sum + weigh(price), 0);
}

export const PLAYERS: Record<string, Player> = {
  "always take": () => true,
  "always pass": () => false,
  random: (_card, _hand, random) => random() < 0.5,
  "only when nothing can bust": (_card, hand) => chance(hand) === 1,
  "reads the prices": (card, hand) => chance(hand) * (handPoints(takenCards(hand)) + card.index) > handPoints(takenCards(hand)) * 1.1,
  "reads the prices and knows the labs": (card, hand) => chance(hand, roughCost(card)) >= 0.8,
};
export const atOrAbove = (index: number): Player => (card) => card.index >= index;
export const atOrBelow = (index: number): Player => (card) => card.index <= index;

export function playOut(hand: BudgetHand, player: Player, random: () => number): BudgetHand {
  let current = hand;
  while (!isOver(current)) current = playCard(current, player(current.cards[current.moves.length], current, random) ? "take" : "pass");
  return bankHand(current);
}
/** Average score and bust rate, in percent. */
export function measure(hands: BudgetHand[], player: Player): { score: number; busts: number; perfect: number } {
  const done = hands.map((hand, index) => playOut(hand, player, seeded(index * 97 + 5)));
  const share = (count: number) => Math.round((count / done.length) * 1000) / 10;
  return { score: Math.round((done.reduce((sum, hand) => sum + handPercent(hand), 0) / done.length) * 10) / 10, busts: share(done.filter(isBust).length), perfect: share(done.filter((hand) => handPercent(hand) === 100).length) };
}
