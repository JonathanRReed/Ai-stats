import { useEffect, useMemo, useRef, useState } from 'react';
import { candidatesByKey } from '../../lib/daily-deals';
import { puzzleNumber, type GameData } from '../../lib/daily-game';
import {
  bankHand, budgetDeck, budgetStatus, dealHand, emptyBudgetStats, handPercent, HAND_COUNT, isBudgetStats, isFreeDeal, isOver, playCard, playPercent, recordBudgetDay,
  type BudgetHand, type BudgetMove, type BudgetPlay, type BudgetStats, type FreeDeal,
} from '../../lib/budget-game';
import { dailyResultText, totalMoment } from '../../lib/daily-set';
import Blocks from './Blocks';
import BudgetBoard from './BudgetBoard';
import BudgetRecap from './BudgetRecap';
import ResultActions, { type NextDaily, type SetEnd } from './ResultActions';
import { loadBudget } from './day-state';
import { announceStore, daySlot, readDay, readJson, writeStore } from './play-utils';
import { feel } from './juice';
import { dailyPicture } from './share-picture';
import { showRound, useCountUp } from './use-play';

type Props = { data: GameData; day: number; archive: boolean; url: string; active: boolean; next: NextDaily; end: SetEnd };

/** The endless deal, kept so a reload or a day away finds the same hand. */
const FREE_KEY = 'budget:free';
const freeHand = (deck: ReturnType<typeof budgetDeck>, number: number): BudgetHand | null =>
  dealHand(deck, `free:${Math.floor(Math.random() * 0x7fffffff)}`, (number - 1) % HAND_COUNT);

function Total({ percent, fresh }: { percent: number; fresh: boolean }) {
  return <span className="play-num">{Math.round(useCountUp(percent, fresh))}%</span>;
}

/** The board's boxes for the server HTML, with the day's cards left blank. */
export const BudgetFrame = () => <div className="play-anchor"><div className="bud is-frame" aria-hidden="true">
  <div className="play-round-head bud-head"><h2>Hand 1 of {HAND_COUNT}</h2><Blocks marks={Array.from({ length: HAND_COUNT }, () => null)} current={0} size="lg" /></div>
  <div className="bud-money"><div className="bud-meter"><p className="bud-left">{'\u00a0'}</p><div className="bud-bar" /></div><div className="bud-prices" /></div>
  <div className="bud-stage"><div className="bud-deck" data-left={3}><div className="bud-card" /></div></div>
  <div className="bud-actions"><span className="play-answer">Pass</span><span className="play-answer is-primary">Take</span></div>
</div></div>;

/** Three hands a day, the same for everyone, then hands for as long as the player wants. */
export default function BudgetGame({ data, day, archive, url, active, next, end }: Props) {
  const deck = useMemo(() => budgetDeck(data), [data]);
  const paths = useMemo(() => new Map([...candidatesByKey(data)].map(([key, model]) => [key, model.path])), [data]);
  // This component only renders in the browser once the day is known, so storage is safe to read here.
  const [play, setPlay] = useState<BudgetPlay>(() => loadBudget(data, day, archive));
  const [stats, setStats] = useState<BudgetStats | null>(() => readJson<BudgetStats | null>('stats:budget', null, isBudgetStats));
  /** A reload in the middle of the endless deal goes back to it, for as long as its day lasts. */
  const [free, setFree] = useState<FreeDeal | null>(() => {
    const stored = archive ? null : readJson<FreeDeal | null>(FREE_KEY, null, isFreeDeal);
    return stored?.open === day ? stored : null;
  });
  const [chosen, setChosen] = useState(0);
  const [moved, setMoved] = useState(false);
  const [finishedHere, setFinishedHere] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const total = useRef<HTMLHeadingElement>(null);
  const done = play.at >= play.hands.length;

  // Pins the day's hands for this browser, so a rebuild cannot swap a card mid-game.
  const [dealt] = useState(play);
  useEffect(() => {
    if (dealt.hands.length && readDay('budget', day, archive) === null) writeStore(daySlot('budget', day, archive), JSON.stringify(dealt), false);
  }, [day, archive, dealt]);

  /** Saved before anything turns over, so a reload cannot take a card back. The board announces it once the price is up. */
  const save = (nextPlay: BudgetPlay) => {
    writeStore(daySlot('budget', day, archive), JSON.stringify(nextPlay), false);
    setPlay(nextPlay);
    if (archive || !nextPlay.hands.every(isOver) || play.hands.every(isOver)) return;
    const record = recordBudgetDay(readJson('stats:budget', emptyBudgetStats(), isBudgetStats), day, nextPlay.hands);
    writeStore('stats:budget', JSON.stringify(record), false);
    setStats(record);
  };
  const change = (to: (hand: BudgetHand) => BudgetHand) => save({ ...play, hands: play.hands.map((hand, index) => (index === play.at ? to(hand) : hand)) });
  const moveOn = () => {
    if (play.at + 1 >= play.hands.length) setFinishedHere(true);
    setMoved(true);
    save({ ...play, at: play.at + 1 });
    announceStore();
    showRound(root.current);
  };
  useEffect(() => {
    if (!done || !finishedHere || free) return;
    total.current?.focus({ preventScroll: true });
    feel(totalMoment(playPercent(play.hands), 100), total.current);
  }, [done, finishedHere, free, play.hands]);

  const keepFree = (deal: FreeDeal) => {
    const kept = { ...deal, open: archive ? null : day };
    writeStore(FREE_KEY, JSON.stringify(kept), false);
    setFree(kept);
  };
  const closeFree = () => {
    if (free) writeStore(FREE_KEY, JSON.stringify({ ...free, open: null }), false);
    setFree(null);
  };
  const openFree = () => {
    const stored = readJson<FreeDeal | null>(FREE_KEY, null, isFreeDeal);
    const hand = stored ? null : freeHand(deck, 1);
    if (stored) keepFree(stored);
    else if (hand) keepFree({ hand, number: 1, total: 0 });
    setMoved(true);
    showRound(root.current);
  };
  const nextFree = () => {
    const hand = free && freeHand(deck, free.number + 1);
    if (free && hand) keepFree({ hand, number: free.number + 1, total: free.total + handPercent(free.hand) });
    showRound(root.current);
  };

  if (!play.hands.length) return <p className="play-empty">No hands today: too few models have a recorded cost per task.</p>;

  if (free) {
    const over = isOver(free.hand);
    const finished = free.number - (over ? 0 : 1);
    const average = finished ? Math.round((free.total + (over ? handPercent(free.hand) : 0)) / finished) : null;
    const set = (to: (hand: BudgetHand) => BudgetHand) => keepFree({ ...free, hand: to(free.hand) });
    return <div ref={root} className="play-anchor">
      <BudgetBoard key={`free-${free.number}`} hand={free.hand} title={`Endless hand ${free.number}`} active={active} paths={paths} takeFocus={moved}
        aside={<span className="bud-aside">{average === null ? null : <span>Average {average}%</span>}<button type="button" className="play-text-button" onClick={closeFree}>Back to the daily</button></span>}
        onMove={(move: BudgetMove) => set((hand) => playCard(hand, move))} onBank={() => set(bankHand)} onward={{ label: 'Deal again', go: nextFree }} />
    </div>;
  }

  const status = budgetStatus(play);
  if (!done) {
    const hand = play.hands[play.at];
    return <div ref={root} className="play-anchor">
      <BudgetBoard key={`${day}-${play.at}`} hand={hand} title={`${archive ? 'Archive hand' : 'Hand'} ${play.at + 1} of ${play.hands.length}`} marks={status.marks} current={play.at} active={active}
        intro={play.at === 0} paths={paths} takeFocus={moved} onMove={(move) => change((current) => playCard(current, move))} onBank={() => change(bankHand)}
        onward={{ label: play.at + 1 >= play.hands.length ? 'See your total' : 'Next hand', go: moveOn }} />
    </div>;
  }

  const percent = playPercent(play.hands);
  const shown = play.hands[chosen] ?? play.hands[0];
  return <div ref={root} className="play-anchor">
    <div className="bud-day">
      <div className="bud-day-side">
        <div className="play-round-head">
          <h2 className="play-game-name" data-game="budget">{archive ? 'Archive hands' : `Under budget #${puzzleNumber(day)}`}</h2>
          <Blocks marks={status.marks} size="lg" />
        </div>
        <section className="play-brief">
          <h3 ref={total} tabIndex={-1} className={`play-total${percent === 100 ? ' is-perfect' : ''}`}><Total percent={percent} fresh={finishedHere} /> <small>of the best hands</small></h3>
          {end ? <p className="play-set-line">{end.line}</p> : null}
        </section>
        <ResultActions result={archive ? null : dailyResultText('budget', day, status, url)} picture={archive ? null : dailyPicture('budget', day, status, play.hands.map((hand) => handPercent(hand) / 100))} next={next} end={end}>
          <button type="button" className={`eco-btn ${next || end?.share ? 'eco-btn-secondary' : 'eco-btn-primary'}`} onClick={openFree}>Endless hands</button>
        </ResultActions>
        {!archive && stats && stats.days ? <dl className="play-stats-inline">
          <div><dt>Days</dt><dd>{stats.days}</dd></div>
          <div><dt>Average</dt><dd>{Math.round(stats.total / stats.days)}%</dd></div>
          <div><dt>Best day</dt><dd>{stats.best}%</dd></div>
          <div><dt>Busts</dt><dd>{stats.busts}</dd></div>
        </dl> : null}
      </div>
      <div className="bud-day-main">
        <div className="play-segment bud-hands" role="group" aria-label="Hand">
          {play.hands.map((_, index) => <button key={index} type="button" aria-pressed={index === chosen} onClick={() => setChosen(index)}>
            <Blocks marks={[status.marks[index]]} />Hand {index + 1}
          </button>)}
        </div>
        <BudgetRecap key={chosen} hand={shown} paths={paths} />
      </div>
    </div>
  </div>;
}
