/** One hand of "Under budget": the meter, the prices still hidden, the card on offer and the cards played. */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { BlockMark } from '../../lib/daily-game';
import {
  budgetLabel, bustOdds, dollars, effortLabel, handPercent, handPoints, hiddenPrices, isBust, isOver, leftCents, spentCents, takenCards,
  type BudgetCard, type BudgetHand, type BudgetMove,
} from '../../lib/budget-game';
import Blocks from './Blocks';
import BudgetRecap from './BudgetRecap';
import { feel } from './juice';
import LabMark from './LabMark';
import { enterIsFree, followFocus, useGameKeys } from './PairBoard';
import { announceStore, formatIndex, labStyle } from './play-utils';
import { prefersReducedMotion } from './use-play';

/** The breath before the price turns over. It grows with the odds on the table, never with the hidden price. */
const holdFor = (odds: number, move: BudgetMove): number => (move === 'pass' ? 60 : odds === 0 ? 120 : 380 + Math.round(520 * odds));
/** The price turns and the meter runs. Matches --bud-run in play-budget.css. */
const RUN_MS = 560;
/** How long a price stays up before the next card. A bust stays longer. */
const LINGER = { take: 760, pass: 900, bust: 1500 };
/** The second half of a double tap lands on nothing. */
const GUARD_MS = 380;
/** Where the budget ends on the meter. What lies past it is the overrun. */
const LIMIT = 80;
const NEAR_SHARE = 0.1;

/** A place on the meter, in percent. Past the limit the scale tightens, so any price stays on the bar. */
export const meterAt = (cents: number, budget: number): number =>
  cents <= budget ? (cents / budget) * LIMIT : LIMIT + (100 - LIMIT) * (1 - Math.exp(-1.4 * (cents / budget - 1)));

/** Runs a number to its new value alongside the meter. */
function useRun(to: number): number {
  const [value, setValue] = useState(to);
  const from = useRef(to);
  useLayoutEffect(() => {
    if (from.current === to) return;
    const start = from.current;
    from.current = to;
    if (prefersReducedMotion()) { setValue(to); return; }
    let frame = 0;
    const began = performance.now();
    const tick = (now: number) => {
      const progress = Math.min(1, Math.max(0, (now - began) / RUN_MS));
      setValue(progress < 1 ? start + (to - start) * (1 - (1 - progress) ** 3) : to);
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(frame); setValue(to); };
  }, [to]);
  return value;
}

/** The budget as a bar that fills with what was bought. The ticks are where each hidden price would land. */
function Meter({ hand, holding }: { hand: BudgetHand; holding: boolean }) {
  const taken = takenCards(hand), spent = spentCents(hand), left = leftCents(hand), bust = left < 0;
  const shown = Math.round(useRun(left));
  const near = !bust && spent > 0 && left <= hand.budget * NEAR_SHARE;
  const prices = isOver(hand) ? [] : hiddenPrices(hand);
  let from = 0;
  return <div className={`bud-meter${bust ? ' is-bust' : ''}${near ? ' is-near' : ''}${holding ? ' is-holding' : ''}`}>
    <p className="bud-left">
      <strong>{dollars(Math.abs(shown))}</strong>
      <span>{shown < 0 ? 'over' : 'left of'} {budgetLabel(hand.budget)}</span>
    </p>
    <div className="bud-bar" role="img" aria-label={bust ? `${dollars(-left)} over the ${budgetLabel(hand.budget)} budget` : `${dollars(left)} left of ${budgetLabel(hand.budget)}`}>
      {taken.map((card) => {
        const start = meterAt(from, hand.budget);
        from += card.cents;
        return <i key={card.id} className="bud-fill" style={{ ...labStyle(card.family, card.lab), left: `${start}%`, width: `${meterAt(from, hand.budget) - start}%` }} />;
      })}
      {bust ? <i className="bud-overrun" style={{ left: `${LIMIT}%`, width: `${meterAt(spent, hand.budget) - LIMIT}%` }} /> : null}
      {prices.map((price, index) => <i key={`${index}-${prices.length}`} className={`bud-tick${price > left ? ' is-over' : ''}`} style={{ left: `${meterAt(spent + price, hand.budget)}%` }} />)}
      <b className="bud-limit" style={{ left: `${LIMIT}%` }} />
    </div>
  </div>;
}

/** Every price in the hand, cheapest first. A line falls between the ones that still fit and the ones that do not. */
function Prices({ hand }: { hand: BudgetHand }) {
  const left = Math.max(0, leftCents(hand));
  const known = new Set(hand.cards.slice(0, hand.moves.length).map((card) => card.id));
  const all = useMemo(() => [...hand.cards].sort((a, b) => a.cents - b.cents || (a.id < b.id ? -1 : 1)), [hand.cards]);
  const open = all.filter((card) => !known.has(card.id));
  // Two cards at one price: either tag may be the one crossed off, so the order gives nothing away.
  return <ul className="bud-prices" aria-label="Prices still hidden" style={{ '--n': all.length } as CSSProperties}>
    {all.map((card) => {
      const gone = known.has(card.id), over = !gone && card.cents > left;
      return <li key={card.id} className={gone ? 'is-gone' : over ? 'is-over' : undefined} aria-hidden={gone || undefined}>
        {dollars(card.cents)}{over ? <span className="sr-only"> would bust</span> : null}
      </li>;
    })}
    {open.length ? null : <li className="sr-only">None</li>}
  </ul>;
}

const cardName = (card: BudgetCard) => `${card.family}${card.effort ? `, ${effortLabel(card.effort).toLowerCase()}` : ''}`;
/** A card as it is read out when it comes up. The eye gets this from the card itself. */
const cardSaid = (card: BudgetCard) => `${cardName(card)}, ${card.lab}, Index ${formatIndex(card.index)}.`;

/** The cards in the order they come: face down, on offer, taken or passed. */
function Tray({ hand, current }: { hand: BudgetHand; current: number }) {
  return <ol className="bud-tray" style={{ '--n': hand.cards.length } as CSSProperties} aria-label="Cards in this hand">
    {hand.cards.map((card, index) => {
      const move = hand.moves[index];
      if (!move) return <li key={card.id} className={`bud-slot ${index === current ? 'is-current' : 'is-down'}`}><span className="sr-only">{index === current ? `${card.family}, on offer` : 'Face down'}</span></li>;
      return <li key={card.id} className={`bud-slot is-${move}`} style={labStyle(card.family, card.lab)} title={`${cardName(card)}, ${move === 'take' ? 'taken' : 'passed'}`}>
        <span className="sr-only">{cardName(card)}, {move === 'take' ? 'taken' : 'passed'}, Index </span>
        <LabMark lab={card.lab} name={card.family} className="bud-mark" />
        <span className="bud-slot-name" aria-hidden="true">{card.family}{card.effort ? <em>{effortLabel(card.effort)}</em> : null}</span>
        <b>{formatIndex(card.index)}</b>
        <small>{dollars(card.cents)}</small>
      </li>;
    })}
  </ol>;
}

type Phase = 'hold' | 'run' | 'up';
type Props = {
  hand: BudgetHand;
  title: string;
  marks?: Array<BlockMark | null>;
  current?: number;
  active: boolean;
  /** The rule, said once to a player who has not moved yet. */
  intro?: boolean;
  aside?: ReactNode;
  /** True when the player came here from the last hand, whose button is gone. */
  takeFocus?: boolean;
  onMove: (move: BudgetMove) => void;
  onBank: () => void;
  onward: { label: string; go: () => void };
  /** Links for the recap, by model family. */
  paths: ReadonlyMap<string, string | null>;
};

/** Give it a key per hand: what is on screen starts from the moves already stored. */
export default function BudgetBoard({ hand, title, marks, current, active, intro, aside, takeFocus, onMove, onBank, onward, paths }: Props) {
  /** The card whose price is being turned over. Its move is already saved. */
  const [reveal, setReveal] = useState<{ index: number; phase: Phase } | null>(null);
  /** True once this visit has played a card, so nothing moves on a reload. */
  const [fresh, setFresh] = useState(false);
  const [message, setMessage] = useState('');
  const root = useRef<HTMLDivElement>(null);
  const controls = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const locked = useRef(false);
  const settledAt = useRef(-Infinity);
  const upAt = useRef(0);
  const flight = useRef<{ index: number; from: DOMRect } | null>(null);

  // Until the price turns, the board stands as it did before the press.
  const board = useMemo(() => (reveal?.phase === 'hold' ? { ...hand, moves: hand.moves.slice(0, reveal.index) } : hand), [hand, reveal]);
  const over = !reveal && isOver(hand);
  const index = reveal ? reveal.index : Math.min(hand.moves.length, hand.cards.length - 1);
  const model = hand.cards[index];
  const turned = Boolean(reveal && reveal.phase !== 'hold');
  const move = reveal ? hand.moves[reveal.index] : null;
  const bust = isBust(hand);
  const held = takenCards(over || turned ? hand : board);
  const points = handPoints(held);

  const press = useCallback((next: BudgetMove) => {
    if (locked.current || over || performance.now() - settledAt.current < GUARD_MS) return;
    locked.current = true;
    setFresh(true);
    setReveal({ index: hand.moves.length, phase: 'hold' });
    onMove(next);
  }, [hand, over, onMove]);

  const settle = useCallback(() => {
    if (!reveal) return;
    if (card.current) flight.current = { index: reveal.index, from: card.current.getBoundingClientRect() };
    settledAt.current = performance.now();
    locked.current = false;
    setReveal(null);
  }, [reveal]);

  // The three timed beats: hold, turn, and time to read it.
  useEffect(() => {
    if (!reveal) return;
    const still = prefersReducedMotion();
    const made = hand.moves[reveal.index];
    const broke = isBust(hand);
    if (reveal.phase === 'hold') {
      const odds = bustOdds({ ...hand, moves: hand.moves.slice(0, reveal.index) });
      const timer = window.setTimeout(() => setReveal({ ...reveal, phase: 'run' }), still ? 0 : holdFor(odds, made));
      return () => window.clearTimeout(timer);
    }
    if (reveal.phase === 'run') {
      const timer = window.setTimeout(() => {
        upAt.current = performance.now();
        setReveal({ ...reveal, phase: 'up' });
        const paid = hand.cards[reveal.index], left = leftCents(hand);
        const close = made === 'take' && !broke && left <= hand.budget * NEAR_SHARE;
        setMessage(`${cardName(paid)} costs ${dollars(paid.cents)} per task. ${made === 'pass' ? 'Passed.' : broke ? `Bust, ${dollars(-left)} over.` : `Taken. ${dollars(left)} left, ${handPoints(takenCards(hand))} points in hand.`}${isOver(hand) ? '' : ` Next card: ${cardSaid(hand.cards[reveal.index + 1])}`}`);
        feel(broke && made === 'take' ? 'miss' : close ? 'medium' : 'small', made === 'take' ? root.current?.querySelector('.bud-left strong') : null);
        announceStore();
      }, still || made === 'pass' ? (still ? 0 : 220) : RUN_MS);
      return () => window.clearTimeout(timer);
    }
    const timer = window.setTimeout(settle, broke ? LINGER.bust : LINGER[made]);
    return () => window.clearTimeout(timer);
  }, [reveal, hand, settle]);

  // The played card flies to its place in the row.
  useLayoutEffect(() => {
    const trip = flight.current;
    if (reveal || !trip) return;
    flight.current = null;
    const slot = root.current?.querySelectorAll<HTMLElement>('.bud-slot')[trip.index];
    if (!slot || prefersReducedMotion() || typeof slot.animate !== 'function') return;
    const to = slot.getBoundingClientRect();
    if (!to.width) return;
    slot.animate([
      { transform: `translate(${trip.from.left + trip.from.width / 2 - to.left - to.width / 2}px, ${trip.from.top + trip.from.height / 2 - to.top - to.height / 2}px) scale(2.6)`, opacity: 0.2, zIndex: 5 },
      { transform: 'none', opacity: 1, zIndex: 5 },
    ], { duration: 300, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' });
  }, [reveal]);

  const [arrived] = useState(takeFocus);
  const [opening] = useState(() => `${title}. The budget is ${budgetLabel(hand.budget)}. First card: ${cardSaid(hand.cards[0])}`);
  useEffect(() => {
    if (!arrived) return;
    followFocus(root.current, controls.current);
    // Set after the region is on the page, or it is not read out.
    const timer = window.setTimeout(() => setMessage(opening), 100);
    return () => window.clearTimeout(timer);
  }, [arrived, opening]);

  const wasOver = useRef(over);
  useEffect(() => {
    if (!over || wasOver.current) return;
    wasOver.current = true;
    settledAt.current = performance.now();
    const percent = handPercent(hand);
    if (!bust) feel(percent === 100 ? 'large' : percent >= 75 ? 'medium' : 'small', root.current?.querySelector('.bud-score strong'));
    setMessage(bust ? 'This hand scores 0.' : `${percent}% of the best hand.`);
    followFocus(root.current, controls.current);
  }, [over, bust, hand]);

  const go = useCallback(() => { if (performance.now() - settledAt.current >= GUARD_MS) onward.go(); }, [onward]);
  /** While a price is up, a press moves on instead of being swallowed. */
  const act = useCallback((next: BudgetMove) => {
    if (reveal?.phase === 'up') { if (performance.now() - upAt.current >= GUARD_MS) settle(); }
    else press(next);
  }, [reveal, settle, press]);
  const canBank = !over && !reveal && takenCards(hand).length > 0;
  const bank = useCallback(() => {
    if (!canBank || locked.current || performance.now() - settledAt.current < GUARD_MS) return;
    setFresh(true);
    onBank();
    announceStore();
  }, [canBank, onBank]);

  const onKey = useCallback((key: string, target: HTMLElement | null) => {
    if (over) { if (!enterIsFree(key, target)) return false; go(); return true; }
    if (key === 'arrowright' || key === 't') { act('take'); return true; }
    if (key === 'arrowleft' || key === 'p') { act('pass'); return true; }
    if (key === 's') { bank(); return true; }
    return false;
  }, [over, go, act, bank]);
  useGameKeys({ active, controls, onKey });

  const cardsLeft = hand.cards.length - index - 1;
  // The move is saved before the price turns, so this hand's square waits for the end or it would give a bust away.
  const shownMarks = marks?.map((mark, at) => (at === current && !over ? null : mark));
  const odds = bustOdds(board);

  return <div ref={root} className={`bud${over ? ' is-over' : ''}${bust && (over || turned) ? ' is-bust' : ''}`}>
    <div className="play-round-head bud-head">
      <h2 className={over ? 'play-game-name' : undefined} data-game={over ? 'budget' : undefined}>{title}</h2>
      {shownMarks ? <Blocks marks={shownMarks} current={current} size="lg" /> : aside}
    </div>

    <div className="bud-money">
      <Meter hand={over ? hand : board} holding={reveal?.phase === 'hold' && move === 'take' && odds > 0} />
      {over ? null : <Prices hand={board} />}
    </div>

    {over ? <BudgetRecap hand={hand} fresh={fresh} paths={paths}>
      <div className="bud-onward" ref={controls}>
        <button type="button" className="play-answer is-primary is-wide" aria-keyshortcuts="Enter" onClick={go}>{onward.label}<kbd aria-hidden="true">Enter</kbd></button>
      </div>
    </BudgetRecap> : <>
      <div className="bud-stage">
        <div className="bud-deck" data-left={Math.min(3, cardsLeft)}>
          <article ref={card} key={model.id} style={labStyle(model.family, model.lab)}
            className={`bud-card${reveal?.phase === 'hold' && move === 'take' ? ' is-held' : ''}${turned ? ` is-turned is-${move}` : ''}${turned && bust ? ' is-bust' : ''}${fresh ? ' is-dealt' : ''}`}>
            <p className="bud-lab"><LabMark lab={model.lab} name={model.family} className="bud-mark" />{model.lab}</p>
            <h3 className="bud-name">{model.family}</h3>
            <p className="bud-effort">{model.effort ? effortLabel(model.effort) : '\u00a0'}</p>
            <p className="bud-index"><b>{formatIndex(model.index)}</b>AA Index</p>
            <div className="bud-plate" aria-live="off">
              <span className="bud-plate-back" aria-hidden={turned}>?<span className="sr-only">Cost per task hidden</span></span>
              <span className="bud-plate-front" aria-hidden={!turned}>{turned ? <><b>{dollars(model.cents)}</b> per task</> : null}</span>
            </div>
          </article>
        </div>
        <p className="bud-count">{cardsLeft === 0 ? 'Last card' : `${cardsLeft} more ${cardsLeft === 1 ? 'card' : 'cards'}`}</p>
      </div>
      <div className="bud-actions" ref={controls}>
        <button type="button" className={`play-answer${move === 'pass' ? ' is-picked' : ''}`} aria-disabled={reveal !== null && reveal.phase !== 'up'} aria-keyshortcuts="ArrowLeft P" onClick={() => act('pass')}>Pass<kbd aria-hidden="true">P</kbd></button>
        <button type="button" className={`play-answer is-primary${move === 'take' ? ' is-picked' : ''}`} aria-disabled={reveal !== null && reveal.phase !== 'up'} aria-keyshortcuts="ArrowRight T" onClick={() => act('take')}>Take<kbd aria-hidden="true">T</kbd></button>
      </div>
    </>}

    {over ? null : <div className="bud-hand">
      <div className="bud-hand-head">
        {intro && !hand.moves.length ? <p>Go over {budgetLabel(hand.budget)} and the hand scores 0.</p>
          : <p><strong key={points} className={fresh && points ? 'play-bump' : undefined}>{points}</strong> in hand</p>}
        <button type="button" className="eco-btn eco-btn-secondary bud-bank" disabled={!canBank && !(reveal && held.length)} aria-disabled={!canBank || undefined} aria-keyshortcuts="S" onClick={bank}>Stop here<kbd aria-hidden="true">S</kbd></button>
      </div>
      <Tray hand={reveal ? { ...hand, moves: hand.moves.slice(0, reveal.index) } : hand} current={index} />
    </div>}
    <p className="sr-only" role="status" aria-live="polite">{message}</p>
  </div>;
}
