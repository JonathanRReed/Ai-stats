import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { candidatesByKey } from '../../lib/daily-deals';
import { type GameData } from '../../lib/daily-game';
import { dailyResultText, emptyPairsStats, isPairsStats, PAIR_COUNT, totalMoment, pairsStatus, recordPairsDay, type PairsPlay, type PairsStats } from '../../lib/daily-set';
import { challengeText, friendOnPair, friendPairs, versusLine } from '../../lib/friend-picks';
import { correctAnswer, type Answer } from '../../lib/higher-lower';
import Blocks from './Blocks';
import FactLine from './FactLine';
import { answerFor, AnswerButtons, enterIsFree, followFocus, gapLine, PairCards, PairChart, pairQuestion, readout, useGameKeys } from './PairBoard';
import { CopyResult, NextLabel, type NextDaily, type SetEnd } from './ResultActions';
import { loadPairs, savePairs } from './day-state';
import { announceStore, readJson, writeStore } from './play-utils';
import { feel } from './juice';
import SharePicture from './SharePicture';
import Versus from './Versus';
import { dailyPicture } from './share-picture';
import { prefersReducedMotion, REVEAL_MS } from './use-play';

/** How long a right answer stays up. A miss waits to be read. */
const HOLD_MS = 900;
/** Time to read how a friend did on the pair as well. */
const HOLD_FRIEND_MS = 1600;
/** A tap meant for "Lower" can arrive after the buttons have turned into "Next pair". */
const GUARD_MS = 250;

type Props = { data: GameData; day: number | null; archive: boolean; url: string; active: boolean;
  /** A friend's picks on these pairs. Each shows only once this player has answered the same pair. */
  friend: number[] | null; next: NextDaily; end: SetEnd; onEndless: () => void };
/** Right answers in a row up to and including `step`. */
const runAt = (marks: PairsPlay['marks'], step: number) => step - marks.slice(0, step + 1).lastIndexOf('miss');

/** Ten pairs a day, the same for everyone. A miss does not end it. */
export default function DailyPairsGame({ data, day, archive, url, active, friend, next, end, onEndless }: Props) {
  const byKey = useMemo(() => candidatesByKey(data), [data]);
  // Null in the server HTML: the day is only known in the browser. A day opened later is dealt before its first frame.
  const [play, setPlay] = useState<PairsPlay | null>(() => (day === null ? null : loadPairs(data, day, archive)));
  /** The pair whose answer is on screen, until the player moves on. */
  const [showing, setShowing] = useState<number | null>(null);
  const [judged, setJudged] = useState(false);
  /** The pair under review once all ten are answered. */
  const [chosen, setChosen] = useState<number | null>(null);
  const [stats, setStats] = useState<PairsStats | null>(null);
  const [message, setMessage] = useState('');
  /** True once the player has left the first pair, so only later pairs animate in. */
  const [moved, setMoved] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const controls = useRef<HTMLDivElement>(null);
  const judgedAt = useRef(0);
  /** When a press last moved on, so the second half of a double tap lands on nothing. */
  const movedOnAt = useRef(0);
  const refocus = useRef(false);

  useEffect(() => {
    if (day === null) return;
    setPlay(loadPairs(data, day, archive));
    setStats(readJson('stats:pairs', null, isPairsStats));
  }, [data, day, archive]);

  const total = play?.pairs.length ?? PAIR_COUNT;
  const answered = play?.marks.length ?? 0;
  const done = Boolean(play) && showing === null && answered >= total;
  const score = play?.marks.filter((mark) => mark === 'hit').length ?? 0;
  const firstMiss = play?.marks.indexOf('miss') ?? -1;
  const index = done ? chosen ?? (firstMiss >= 0 ? firstMiss : 0) : showing ?? Math.min(answered, total - 1);
  const pair = play?.pairs[index];
  const left = pair ? byKey.get(pair.left) ?? null : null;
  const right = pair ? byKey.get(pair.right) ?? null : null;
  const question = pair?.question ?? 'index';
  const revealed = done || showing !== null;
  const correct = done || (showing !== null && judged) ? play!.marks[index] === 'hit' : null;
  const status = pairsStatus(play);
  // The squares do not turn before the number lands.
  const marks = showing !== null && !judged ? status.marks.map((mark, step) => (step === showing ? null : mark)) : status.marks;
  const friendMarks = useMemo(() => (friend && play ? friendPairs(play.pairs, friend, byKey) : null), [friend, play, byKey]);
  const friendShown = friendMarks?.slice(0, marks.filter(Boolean).length) ?? null;
  const friendScore = friendMarks?.filter((mark) => mark === 'hit').length ?? 0;

  const answer = useCallback((pick: Answer) => {
    if (!play || day === null || showing !== null || play.marks.length >= play.pairs.length) return;
    if (performance.now() - movedOnAt.current < GUARD_MS) return;
    const step = play.marks.length;
    const current = play.pairs[step];
    const hit = pick === correctAnswer(byKey.get(current.left)!, byKey.get(current.right)!, current.question);
    const played: PairsPlay = { pairs: play.pairs, marks: [...play.marks, hit ? 'hit' : 'miss'], picks: [...play.picks, pick] };
    // Saved before the reveal, so a reload cannot take the pick back.
    if (!savePairs(day, archive, played)) {
      setPlay(loadPairs(data, day, archive));
      setStats(readJson('stats:pairs', null, isPairsStats));
      announceStore();
      return;
    }
    if (!archive && played.marks.length >= played.pairs.length) {
      const record = recordPairsDay(readJson('stats:pairs', emptyPairsStats(), isPairsStats), day, played.marks.filter((mark) => mark === 'hit').length);
      writeStore('stats:pairs', JSON.stringify(record), false);
      setStats(record);
    }
    setPlay(played);
    setShowing(step);
    setJudged(false);
  }, [play, data, day, archive, showing, byKey]);

  const advance = useCallback(() => {
    if (showing === null || !judged) return;
    if (play?.marks[showing] === 'miss' && performance.now() - judgedAt.current < GUARD_MS) return;
    refocus.current = Boolean(root.current?.contains(document.activeElement));
    movedOnAt.current = performance.now();
    setShowing(null);
    setJudged(false);
    setMoved(true);
  }, [showing, judged, play]);

  // The reveal counts up, then the answer is judged.
  useEffect(() => {
    if (!play || day === null || showing === null || judged) return;
    const timer = window.setTimeout(() => {
      const hit = play.marks[showing] === 'hit';
      const current = play.pairs[showing];
      const model = byKey.get(current.right)!;
      const hits = play.marks.filter((mark) => mark === 'hit').length;
      judgedAt.current = performance.now();
      setJudged(true);
      announceStore();
      // Every fifth in a row gets the bigger answer.
      feel(!hit ? 'miss' : runAt(play.marks, showing) % 5 === 0 ? 'medium' : 'small', root.current?.querySelector(hit ? '.play-card.is-asked' : '.play-cards'));
      setMessage(`${hit ? 'Right' : 'Miss'}. ${model.family} is ${readout(model, current.question)}. ${hits} of ${play.marks.length} right.${friendMarks ? ` ${friendOnPair(hit, friendMarks[showing] === 'hit')}` : ''}`);
    }, prefersReducedMotion() ? 0 : REVEAL_MS);
    return () => window.clearTimeout(timer);
  }, [play, day, showing, judged, byKey, friendMarks]);

  // A right answer moves on by itself.
  useEffect(() => {
    if (!play || showing === null || !judged) return;
    if (play.marks[showing] === 'miss') { followFocus(root.current, controls.current); return; }
    const timer = window.setTimeout(() => { setShowing(null); setJudged(false); setMoved(true); }, friend ? HOLD_FRIEND_MS : HOLD_MS);
    return () => window.clearTimeout(timer);
  }, [play, showing, judged, friend]);
  /** While a right answer is up, a press moves on instead of being swallowed. */
  const pickOrMoveOn = useCallback((pick: Answer) => { if (showing !== null) advance(); else answer(pick); }, [showing, advance, answer]);

  // A keyboard player who pressed "Next pair" lands back on Higher.
  useEffect(() => {
    if (showing !== null || !refocus.current) return;
    refocus.current = false;
    controls.current?.querySelector('button')?.focus({ preventScroll: true });
  }, [showing]);

  const finishedNow = useRef(false);
  useEffect(() => {
    if (showing !== null) { finishedNow.current = true; return; }
    if (!done || !finishedNow.current) return;
    finishedNow.current = false;
    feel(totalMoment(score, total), root.current?.querySelector('.play-hl-question span'));
    setMessage(`Finished. ${score} of ${total} right.${friendMarks ? ` ${versusLine(score, friendScore)}` : ''}`);
    followFocus(root.current, controls.current);
  }, [done, showing, score, total, friendMarks, friendScore]);

  /** The ways out of the end screen sit where "See your score" was. */
  const leave = (go: () => void) => () => { if (performance.now() - movedOnAt.current >= GUARD_MS) go(); };

  const review = useCallback((step: number) => { setChosen((step + total) % total); setMoved(true); }, [total]);

  const onKey = useCallback((key: string, target: HTMLElement | null) => {
    if (done) {
      if (key !== 'arrowleft' && key !== 'arrowright') return false;
      review(index + (key === 'arrowleft' ? -1 : 1));
      return true;
    }
    const pick = answerFor(key);
    // While an answer is up, either key moves on rather than being swallowed.
    if (showing !== null) {
      if (!pick && !enterIsFree(key, target)) return false;
      advance();
      return true;
    }
    if (!pick) return false;
    answer(pick);
    return true;
  }, [done, showing, index, review, advance, answer]);
  useGameKeys({ active, controls, onKey });

  const heading = !right || !left ? 'Dealing today’s pairs…'
    : done ? (score === total ? `All ${total} right` : `${score} of ${total} right`)
    : pairQuestion(left!, right, question);
  const share = done && day !== null && !archive ? dailyResultText('pairs', day, status, url) : null;
  const picture = done && day !== null && !archive ? end?.picture ?? dailyPicture('pairs', day, status) : null;
  const challenge = done && day !== null && play
    ? challengeText({ game: 'pairs', day, cards: play.pairs, picks: play.picks.map((pick) => (pick === 'higher' ? 1 : 0)), dealt: data.dealt?.pairs }, url) : null;
  const missed = showing !== null && judged && play?.marks[showing] === 'miss';
  /** The fact stays on from the last reveal while the next pair is asked. */
  const taught = revealed && (done || judged) ? right : play && answered ? byKey.get(play.pairs[answered - 1].right) ?? null : null;

  return <div className={`play-hl is-daily${done ? ' is-over' : ''}`} ref={root} data-question={question}>
    <div className="play-hl-hud">
      <p className={`play-tag${done ? ' play-game-name' : ''}`} data-game={done ? 'pairs' : undefined}>{archive ? 'Archive' : done ? 'Final' : question === 'index' ? 'Index' : 'Cost'}</p>
      {friendShown ? <Versus mine={marks} theirs={friendShown} current={done ? undefined : index}>{done ? <>You <b>{score}</b><span className="sr-only"> right</span></> : `Pair ${index + 1} of ${total}`}</Versus> : <div className="play-progress">
        <Blocks marks={marks} current={done ? undefined : index} size="lg" />
        <p>{done ? (archive ? `${score}/${total}` : stats && stats.played > 1 ? `Average ${(stats.right / stats.played).toFixed(1)}, best ${stats.best}` : 'Your first set') : `Pair ${index + 1} of ${total}`}</p>
      </div>}
    </div>
    <h2 className="play-hl-question"><span>{heading}</span>{done && friendMarks ? <small className={score > friendScore ? undefined : 'is-behind'}>{versusLine(score, friendScore)}</small> : done && end ? <small>{end.line}</small> : null}</h2>

    <PairCards data={data} left={left} right={right} question={question} revealed={revealed} correct={correct} enter={moved ? 'arrive' : null} linked={done} />

    <div className="play-hl-controls" ref={controls}>
      {done ? <>
        {end?.share ? <CopyResult result={end.share} className="play-answer is-primary" label="Copy today" />
          : next ? <button type="button" className="play-answer is-primary" onClick={leave(next.go)}><NextLabel next={next} /></button> : null}
        {share && !end?.share ? <CopyResult result={share} className="play-answer" />
          : <button type="button" className={`play-answer${next || end?.share ? '' : ' is-primary is-wide'}`} onClick={leave(onEndless)}>Play endless</button>}
        {challenge ? <CopyResult result={challenge} className="play-answer" label={friend ? 'Send yours back' : 'Challenge a friend'} /> : null}
        {picture && share ? <SharePicture picture={picture} text={end?.share ?? share} className="play-answer" /> : null}
      </> : missed ? <button type="button" className="play-answer is-primary is-wide" aria-keyshortcuts="Enter" onClick={advance}>
        {answered >= total ? 'See your score' : 'Next pair'}<kbd aria-hidden="true">Enter</kbd>
      </button> : <AnswerButtons pick={showing === null ? null : play?.picks[showing] ?? null} disabled={!play || (showing !== null && !judged)} onPick={pickOrMoveOn} />}
    </div>

    <div className="play-hl-note">
      {done ? <div className="play-pair-recap">
        <ol className="play-review" aria-label="Review the pairs">
          {play!.pairs.map((item, step) => <li key={step}>
            <button type="button" className={`is-${play!.marks[step]}`} aria-pressed={step === index} onClick={() => review(step)}>
              {step + 1}<b aria-hidden="true">{play!.marks[step] === 'hit' ? '✓' : '✗'}</b>
              <span className="sr-only">, {play!.marks[step] === 'hit' ? 'right' : 'missed'}: {byKey.get(item.right)?.family}{friendMarks ? `. ${friendOnPair(play!.marks[step] === 'hit', friendMarks[step] === 'hit')}` : ''}</span>
            </button>
          </li>)}
        </ol>
        {left && right ? <p role="status"><strong>You picked {play!.picks[index]}{friend ? `, your friend ${friend[index] ? 'higher' : 'lower'}` : ''}.</strong> {gapLine(left, right, question)}</p> : null}
      </div> : showing !== null && judged && left && right ? <p>{missed ? gapLine(left, right, question) : runAt(play!.marks, showing) > 1 ? `Right, ${runAt(play!.marks, showing)} in a row.` : 'Right.'}{friendMarks ? <> <strong>{friendOnPair(!missed, friendMarks[showing] === 'hit')}</strong></> : null}</p>
        : play && !answered ? <p>{friend ? 'Your friend played these ten. You’ll see each of their picks after yours.' : 'Everyone gets these ten. A miss doesn’t end it.'}</p> : null}
    </div>
    <div className="play-hl-fact">{taught ? <FactLine data={data} model={taught} /> : null}</div>
    <p className="sr-only" role="status" aria-live="polite">{message}</p>

    <PairChart data={data} left={left} right={right} question={question} revealed={revealed} />
  </div>;
}
