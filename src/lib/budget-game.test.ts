import { expect, test } from "bun:test";
import { realDeck } from "./budget-deck.fixture";
import {
  bankHand, bestHand, budgetDeck, budgetStatus, bustOdds, dailyHands, callLine, costliestCall, dollars, emptyBudgetStats, handCalls, handPercent, handPoints, hiddenPrices, ifStopped, isBudgetPlay, isBust, isFreeDeal, isOver,
  leftCents, LEVELS, MIN_CENTS, playCard, playPercent, recordBudgetDay, spentCents, takenCards, wouldHaveFit, type BudgetCard, type BudgetHand,
} from "./budget-game";
import { atOrAbove, atOrBelow, measure, PLAYERS, playOut, seeded } from "./budget-strategies.fixture";
import type { GameData } from "./daily-game";
import { dailyResultText, todayShareText } from "./daily-set";

const card = (id: string, index: number, cents: number): BudgetCard => ({ id, key: id, family: `Model ${id}`, lab: "Lab", effort: null, index, cents });
const handOf = (budget: number, ...cards: BudgetCard[]): BudgetHand => ({ budget, cards, moves: [], banked: false });
const days = Array.from({ length: 365 }, (_, day) => dailyHands(realDeck, day));
const every = days.flat();

test("taking spends, passing does not, and going over busts the hand", () => {
  let hand = handOf(500, card("a", 40, 200), card("b", 30, 100), card("c", 50, 300), card("d", 20, 50));
  hand = playCard(hand, "take");
  hand = playCard(hand, "pass");
  expect([spentCents(hand), leftCents(hand), isOver(hand)]).toEqual([200, 300, false]);
  // Spending the budget to the cent is not over it.
  const exact = playCard(hand, "take");
  expect([leftCents(exact), isBust(exact), isOver(exact)]).toEqual([0, false, false]);
  const bust = playCard(exact, "take");
  expect([isBust(bust), isOver(bust), handPercent(bust)]).toEqual([true, true, 0]);
  // A finished hand takes no more cards.
  expect(playCard(bust, "take")).toBe(bust);
  expect(bankHand(bust)).toBe(bust);
});

test("stopping keeps the hand, and the score is its share of the best one", () => {
  const start = handOf(300, card("a", 40, 200), card("b", 30, 100), card("c", 60, 250));
  const stopped = bankHand(playCard(start, "take"));
  expect(isOver(stopped)).toBe(true);
  expect(bestHand(start.cards, 300)).toEqual({ picks: [0, 1], points: 70, cents: 300 });
  expect(handPercent(stopped)).toBe(57);
  expect(handPercent(playCard(playCard(playCard(start, "take"), "take"), "pass"))).toBe(100);
  expect(handPercent(bankHand(start))).toBe(0);
});

test("99.9% of the best hand never prints as 100%", () => {
  const hand = handOf(100, card("a", 999, 100), card("b", 1000, 100));
  expect(handPercent(bankHand(playCard(hand, "take")))).toBe(99);
});

test("the best hand is exact: no other combination beats it", () => {
  for (const { cards, budget } of every.slice(0, 90)) {
    const search = (at: number, left: number): number => at === cards.length ? 0
      : Math.max(search(at + 1, left), cards[at].cents <= left ? cards[at].index + search(at + 1, left - cards[at].cents) : 0);
    const best = bestHand(cards, budget);
    expect(best.points).toBeCloseTo(search(0, budget), 5);
    expect(best.cents).toBeLessThanOrEqual(budget);
    expect(handPoints(best.picks.map((index) => cards[index]))).toBe(best.points);
  }
});

test("the table shows every price still hidden, and the odds that follow from it", () => {
  const hand = playCard(handOf(500, card("a", 40, 200), card("b", 30, 900), card("c", 50, 100), card("d", 20, 350)), "take");
  expect(hiddenPrices(hand)).toEqual([100, 350, 900]);
  expect(bustOdds(hand)).toBeCloseTo(2 / 3);
});

test("after a bust, the card it names really would have fit", () => {
  const hand = [..."tpt"].reduce((state, move) => playCard(state, move === "t" ? "take" : "pass"), handOf(500, card("a", 40, 200), card("b", 30, 100), card("c", 50, 900), card("d", 45, 290), card("e", 60, 310)));
  expect(isBust(hand)).toBe(true);
  expect(wouldHaveFit(hand)?.id).toBe("d");
  expect(wouldHaveFit(playCard(handOf(100, card("a", 40, 200), card("b", 40, 300)), "take"))).toBeNull();
  let busts = 0;
  for (const dealt of every) {
    const played = playOut(dealt, PLAYERS["always take"], seeded(1));
    const named = wouldHaveFit(played);
    expect(isBust(played)).toBe(true);
    if (!named) continue;
    busts++;
    const kept = takenCards(played).slice(0, -1);
    expect(kept).not.toContain(named);
    expect([...kept, named].reduce((sum, item) => sum + item.cents, 0)).toBeLessThanOrEqual(dealt.budget);
  }
  expect(busts).toBeGreaterThan(every.length / 2);
  expect(wouldHaveFit(bankHand(hand.moves.length ? handOf(500, card("a", 1, 1)) : hand))).toBeNull();
});

test("when nothing would have fit, it says what stopping would have kept", () => {
  const hand = playCard(playCard(handOf(500, card("a", 40, 200), card("b", 60, 400), card("c", 50, 350)), "take"), "take");
  expect(wouldHaveFit(hand)).toBeNull();
  expect(ifStopped(hand)).toEqual({ points: 40, percent: 66 });
  expect(ifStopped(playCard(handOf(100, card("a", 40, 200)), "take"))).toBeNull();
  expect(ifStopped(bankHand(playCard(handOf(100, card("a", 40, 50), card("b", 1, 1)), "take")))).toBeNull();
});

test("a day deals the same three hands to everyone, whatever order the data arrives in", () => {
  expect(dailyHands([...realDeck].reverse(), 53)).toEqual(days[53]);
  expect(days[54]).not.toEqual(days[53]);
  expect(dailyHands(realDeck, -1)).toEqual([]);
  expect(dailyHands([], 3)).toEqual([]);
});

test("one model leaving the data leaves most of the year's hands alone", () => {
  const without = realDeck.filter((item) => item.id !== realDeck[40].id);
  const changed = days.flatMap((hands, day) => dailyHands(without, day).map((hand, level) => JSON.stringify(hand) !== JSON.stringify(hands[level]))).filter(Boolean).length;
  expect(changed / every.length).toBeLessThan(0.25);
});

test("the other dailies' answers never turn up as cards", () => {
  for (let day = 0; day < 60; day++) {
    const shown = dailyHands(realDeck, day, ["claude-opus-5-6", "gpt-6-2-sol"], ["gemini-4-neon:xhigh"]).flatMap((hand) => hand.cards);
    expect(shown.some((item) => item.key === "claude-opus-5-6" || item.key === "gpt-6-2-sol" || item.id === "gemini-4-neon:xhigh")).toBe(false);
  }
});

test("every hand of a year can be won, and none by taking everything", () => {
  for (const hands of days) {
    expect(hands).toHaveLength(3);
    hands.forEach((hand, level) => {
      expect(hand.cards).toHaveLength(LEVELS[level].slots.length);
      expect(new Set(hand.cards.map((item) => item.id)).size).toBe(hand.cards.length);
      const best = bestHand(hand.cards, hand.budget);
      expect(best.picks.length).toBeGreaterThanOrEqual(2);
      expect(best.picks.length).toBeLessThan(hand.cards.length);
      expect(hand.cards.reduce((sum, item) => sum + item.cents, 0)).toBeGreaterThan(hand.budget);
      // Played out card by card, the best hand scores in full.
      const won = hand.cards.reduce((state, _, index) => playCard(state, best.picks.includes(index) ? "take" : "pass"), hand);
      expect(handPercent(won)).toBe(100);
    });
    const ids = hands.flatMap((hand) => hand.cards.map((item) => item.id));
    expect(new Set(ids).size).toBe(ids.length);
  }
});

test("reading the prices beats every fixed rule, and knowing the labs beats that", () => {
  const score = (name: string) => measure(every, PLAYERS[name]);
  const reads = score("reads the prices"), knows = score("reads the prices and knows the labs"), safe = score("only when nothing can bust");
  expect(score("always take")).toMatchObject({ score: 0, busts: 100 });
  expect(score("always pass").score).toBe(0);
  expect(score("random").score).toBeLessThan(25);
  const fixed = Array.from({ length: 13 }, (_, step) => 5 + step * 5).flatMap((index) => [measure(every, atOrAbove(index)).score, measure(every, atOrBelow(index)).score]);
  expect(Math.max(...fixed)).toBeLessThan(reads.score - 15);
  expect(safe.score).toBeLessThan(reads.score - 10);
  expect(knows.score).toBeGreaterThan(reads.score + 10);
  // A bust is a real threat to a careful player, and not the usual end.
  expect(knows.busts).toBeGreaterThan(5);
  expect(reads.busts).toBeLessThan(35);
});

test("the hands get harder", () => {
  const byLevel = [0, 1, 2].map((level) => measure(days.map((hands) => hands[level]), PLAYERS["reads the prices and knows the labs"]).score);
  expect(byLevel[0]).toBeGreaterThan(byLevel[1]);
  expect(byLevel[1]).toBeGreaterThan(byLevel[2]);
});

const candidate = { key: "a", family: "Alpha", name: "Alpha", provider: "Lab", index: 50, cost: 2, blendedPrice: null, speed: null, release: null, reasoningLevels: 1, path: null, pointId: "1" };
test("only measured costs become cards", () => {
  const data: Pick<GameData, "axis" | "points" | "candidates" | "reserve"> = { axis: "task-cost", candidates: [candidate], points: [
    { id: "1", family: "a", x: 1.234, y: 50, release: null, effort: "high" }, { id: "2", family: "a", x: NaN, y: 50, release: null },
    { id: "3", family: "a", x: MIN_CENTS / 100 - 0.02, y: 50, release: null }, { id: "4", family: "gone", x: 2, y: 50, release: null },
  ] };
  expect(budgetDeck(data)).toEqual([{ id: "1", key: "a", family: "Alpha", lab: "Lab", effort: "high", index: 50, cents: 123 }]);
  // A build that falls back to token prices has no cost per task to play on.
  expect(budgetDeck({ ...data, axis: "blended-price" })).toEqual([]);
  expect(dollars(123)).toBe("$1.23");
});

test("stored progress is validated, and a hand cannot be skipped", () => {
  const hands = days[53];
  const play = { hands, at: 0 };
  expect(isBudgetPlay(JSON.parse(JSON.stringify(play)))).toBe(true);
  expect(isBudgetPlay({ hands, at: 1 })).toBe(false);
  expect(isBudgetPlay({ hands: [bankHand(playCard(hands[0], "take")), hands[1], hands[2]], at: 1 })).toBe(true);
  expect(isBudgetPlay({ hands: [], at: 0 })).toBe(false);
  expect(isBudgetPlay({ hands: [{ ...hands[0], moves: ["steal"] }], at: 0 })).toBe(false);
  expect(isBudgetPlay({ hands: [{ ...hands[0], cards: [{ ...hands[0].cards[0], cents: "1" }] }], at: 0 })).toBe(false);
  expect(isBudgetPlay(null)).toBe(false);
  expect(isFreeDeal({ hand: hands[0], number: 1, total: 0 })).toBe(true);
  expect(isFreeDeal({ hand: hands[0], number: 1, total: 0, open: 53 })).toBe(true);
  expect(isFreeDeal({ hand: hands[0], number: 1, total: 0, open: 'today' })).toBe(false);
  expect(isFreeDeal({ hand: null, number: 1, total: 0 })).toBe(false);
});

test("the day reports new, playing and done, and its share text names nothing", () => {
  const [one, two, three] = days[53];
  const perfect = (hand: BudgetHand) => { const best = bestHand(hand.cards, hand.budget); return hand.cards.reduce((state, _, index) => playCard(state, best.picks.includes(index) ? "take" : "pass"), hand); };
  expect(budgetStatus(null)).toMatchObject({ state: "new", score: "", marks: [null, null, null] });
  expect(budgetStatus({ hands: [one, two, three], at: 0 })).toMatchObject({ state: "new", score: "" });
  expect(budgetStatus({ hands: [playCard(one, "pass"), two, three], at: 0 })).toMatchObject({ state: "playing", score: "0 of 3" });
  const hands = [perfect(one), playOut(two, PLAYERS["always take"], seeded(1)), perfect(three)];
  const status = budgetStatus({ hands, at: 3 });
  expect(playPercent(hands)).toBe(66);
  expect(status).toMatchObject({ state: "done", score: "66%", marks: ["bull", "miss", "bull"] });
  expect(dailyResultText("budget", 53, status, "u")).toBe("AI Stats daily #54 · Under budget · 66%\n◆□◆\nu");
  expect(todayShareText(53, { budget: status }, "u")).toBe("AI Stats #54\n◆□◆ Under budget 66%\nu");
  const once = recordBudgetDay(emptyBudgetStats(), 53, hands);
  expect(once).toEqual({ days: 1, total: 66, best: 66, busts: 1, perfect: 2, lastDay: 53 });
  expect(recordBudgetDay(once, 53, hands)).toBe(once);
});

/* After the hand: the odds each decision faced ------------------------------ */
/** Four cards on a $5 budget, dealt in this order. */
const four = (...cents: number[]) => handOf(500, ...cents.map((price, index) => card("abcd"[index], 40 - index, price)));
const play = (hand: BudgetHand, moves: string): BudgetHand => [...moves].reduce((now, move) => (move === "s" ? bankHand(now) : playCard(now, move === "t" ? "take" : "pass")), hand);
const said = (hand: BudgetHand): string[] => handCalls(hand).map(callLine);

test("a call counts the prices that fit when it was made, its own card's included", () => {
  // $2 taken, then $3 left against $4, $1 and $3.50.
  const calls = handCalls(play(four(200, 400, 100, 350), "tpts"));
  expect(calls.map(({ index, move, fitting, prices, fits }) => [index, move, fitting, prices, fits])).toEqual([
    [0, "take", 4, 4, true], [1, "pass", 1, 3, false], [2, "take", 1, 2, true], [3, "stop", 0, 1, false],
  ]);
});

test("the odds agree with the ones the game played by, over a year of hands", () => {
  for (const hand of every) {
    let now = hand;
    while (!isOver(now)) {
      const at = now.moves.length, odds = bustOdds(now), next = playCard(now, "take"), call = handCalls(bankHand(next))[at];
      expect(1 - call.fitting / call.prices).toBeCloseTo(odds, 9);
      expect(call.fits).toBe(!isBust(next));
      now = next;
    }
  }
});

test("the odds judge the call, and the card says how it turned out", () => {
  /** The line for the first card, once the hand is over. */
  const first = (hand: BudgetHand, move: string) => said(play(hand, `${move}s`))[0];
  expect(first(four(600, 100, 200, 300), "t")).toBe("3 of 4 prices fit. Good call, bad card.");
  expect(first(four(100, 600, 700, 800), "t")).toBe("1 of 4 prices fit. Lucky.");
  expect(first(four(100, 200, 600, 700), "t")).toBe("2 of 4 prices fit. Even odds, good card.");
  expect(first(four(600, 100, 200, 700), "t")).toBe("2 of 4 prices fit. Even odds, bad card.");
  expect(first(four(600, 100, 700, 800), "t")).toBe("1 of 4 prices fit. Long shot.");
  expect(first(four(600, 100, 700, 800), "p")).toBe("1 of 4 prices fit. Good pass.");
  expect(first(four(100, 600, 700, 800), "p")).toBe("1 of 4 prices fit. Good pass, cheap card.");
  expect(first(four(600, 100, 200, 300), "p")).toBe("3 of 4 prices fit. Lucky pass.");
  expect(first(four(100, 200, 300, 600), "p")).toBe("3 of 4 prices fit. So did this one.");
  // Nothing at risk, and nothing but risk.
  expect(first(four(100, 200, 300, 400), "t")).toBe("4 of 4 prices fit. Safe.");
  expect(first(four(100, 200, 300, 400), "p")).toBe("4 of 4 prices fit. Safe to take.");
  // The last price is known, so there is one left to count.
  expect(said(play(four(100, 200, 100, 300), "ttpt")).at(-1)).toBe("0 of 1 price fit. Sure to bust.");
});

test("stopping is judged on the card that was on offer, and the cards after it get no line", () => {
  expect(said(play(four(200, 400, 100, 350), "ts"))).toEqual(["4 of 4 prices fit. Safe.", "1 of 3 prices fit. Good stop."]);
  expect(said(play(four(200, 100, 400, 350), "ts")).at(-1)).toBe("1 of 3 prices fit. Good stop, cheap card.");
  expect(said(play(four(200, 100, 200, 400), "ts")).at(-1)).toBe("2 of 3 prices fit. Stopped early.");
  expect(said(play(four(200, 400, 100, 200), "ts")).at(-1)).toBe("2 of 3 prices fit. Lucky stop.");
});

test("the costliest call is the one after which the best total still in reach fell most", () => {
  // a, c and d fit together for 115, and still do once a is taken. Taking b as well loses all of it.
  const bust = play(four(300, 400, 100, 50), "tt");
  expect(handCalls(bust).map((call) => call.lost)).toEqual([0, 115]);
  expect(costliestCall(bust)?.index).toBe(1);
  // Everything lost adds up to the gap between the hand and the best one.
  for (const hand of every.slice(0, 300)) for (const moves of ["tps", "ptpt", "pps", "tttttttt", "pppppppp"]) {
    const over = play(hand, moves), kept = isBust(over) ? 0 : handPoints(takenCards(over));
    if (!isOver(over)) continue;
    expect(handCalls(over).reduce((sum, call) => sum + call.lost, 0)).toBeCloseTo(bestHand(over.cards, over.budget).points - kept, 5);
  }
});

test("a perfect hand has no costliest call", () => {
  expect(costliestCall(play(four(200, 400, 100, 200), "tptt"))).toBeNull();
});

test("nothing is said before the hand is over", () => {
  expect(handCalls(four(200, 400, 100, 350))).toEqual([]);
  expect(handCalls(play(four(200, 400, 100, 350), "tp")).length).toBe(0);
});

test("the side with the price stays hidden, and empty, until the card turns", async () => {
  const css = await Bun.file(new URL("../styles/play-budget.css", import.meta.url)).text();
  expect(css).toMatch(/\.bud-plate > \.bud-plate-front \{ visibility: hidden;/);
  expect(css).toMatch(/\.bud-card\.is-turned \.bud-plate > \.bud-plate-front \{ visibility: visible;/);
  const board = await Bun.file(new URL("../components/play/BudgetBoard.tsx", import.meta.url)).text();
  expect(board).toMatch(/className="bud-plate-front" aria-hidden=\{!turned\}>\{turned \? /);
});
