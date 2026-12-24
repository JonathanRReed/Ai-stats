import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { type GameCandidate, type GameData } from '../../lib/daily-game';
import {
  challengeLink, challengeSeed, challengeTarget, correctAnswer, firstRound, nextRound, parseBest, streakResultText, tierFor,
  type Answer, type Question, type Round,
} from '../../lib/higher-lower';
import { HINTS_AT_START, HINTS_MAX, HINT_EVERY, hintsEarned, pairHint } from '../../lib/play-hints';
import FactLine from './FactLine';
import { answerFor, AnswerButtons, enterIsFree, followFocus, gapLine, PairCards, PairChart, pairQuestion, readout, useGameKeys } from './PairBoard';
import { CopyResult } from './ResultActions';
import { readStore, STORE_PREFIX, writeStore } from './play-utils';
import { feel } from './juice';
import SharePicture from './SharePicture';
import { PLAY_ADDRESS } from './share-picture';
import { prefersReducedMotion, REVEAL_MS } from './use-play';

/** `frame` draws the empty boxes for the server HTML and deals nothing. */
type Props = { data: GameData; url: string; active: boolean; frame?: boolean };
type Phase = 'ask' | 'reveal' | 'right' | 'over';

/** How long a right answer stays on screen before the next pair. */
const HOLD_MS = 800;
/** A tap meant for "Higher" can arrive after the buttons have turned into "Play again". */
const RESTART_GUARD_MS = 300;
const BEST_KEY = 'stats:streak';

type Run = {
  seed: number; round: Round; phase: Phase; pick: Answer | null; streak: number; hints: number; hintsUsed: number; hint: string[] | null;
  /** The best streak before this run, so "New best" means beating it. */
  bestBefore: number;
  /** Dealt from a friend's link. */
  challenge?: boolean;
  /** The friend's run on the same pairs, when the link says. */
  target?: number;
};

const newRun = (pool: GameCandidate[], bestBefore: number, from: number | null = null, target = 0): Run | null => {
  const seed = from ?? Math.floor(Math.random() * 0x7fffffff);
  const round = firstRound(pool, seed);
  return round ? { seed, round, phase: 'ask', pick: null, streak: 0, hints: HINTS_AT_START, hintsUsed: 0, hint: null, bestBefore, challenge: from !== null, target } : null;
};

/** A run in progress, kept for this tab only so a reload or a Back from a model page resumes it. */
const RUN_KEY = STORE_PREFIX + 'run';
const savedRun = (byKey: ReadonlyMap<string, GameCandidate>): Run | null => {
  try {
    const value = JSON.parse(window.sessionStorage.getItem(RUN_KEY) ?? 'null') as Run | null;
    const usable = value && value.round && value.phase !== 'over' && Number.isInteger(value.streak) && Number.isInteger(value.hints) &&
      byKey.has(value.round.left) && byKey.has(value.round.right) && Array.isArray(value.round.seen);
    return usable ? value : null;
  } catch { return null; }
};
const keepRun = (run: Run | null) => {
  try {
    if (run && run.phase !== 'over') window.sessionStorage.setItem(RUN_KEY, JSON.stringify(run));
    else window.sessionStorage.removeItem(RUN_KEY);
  } catch { /* storage blocked: the run lasts until the page closes */ }
};

/** Endless Higher or lower: one miss ends the run. */
export default function HigherLowerGame({ data, url, active, frame }: Props) {
  const byKey = useMemo(() => new Map(data.candidates.map((candidate) => [candidate.key, candidate])), [data.candidates]);
  // Null until mount: the run is random, so only the browser can deal it.
  const [run, setRun] = useState<Run | null>(null);
  const [best, setBest] = useState(0);
  const [message, setMessage] = useState('');
  /** The model the last reveal showed, whose fact stays on while the next pair is asked. */
  const [taught, setTaught] = useState<string | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const controls = useRef<HTMLDivElement>(null);
  const overAt = useRef(0);
  const refocus = useRef(false);

  useEffect(() => {
    if (frame) return;
    const deal = () => {
      const stored = parseBest(readStore(BEST_KEY));
      const seed = challengeSeed(window.location.hash);
      // A run already under way is kept, unless the link asks for a different one.
      const kept = savedRun(byKey);
      const saved = seed === null || kept?.seed === seed ? kept : null;
      setRun(saved ?? newRun(data.candidates, stored, seed, challengeTarget(window.location.hash)));
      setTaught(saved && saved.round.number > 1 ? saved.round.left : null);
      setBest(stored);
    };
    deal();
    window.addEventListener('hashchange', deal);
    return () => window.removeEventListener('hashchange', deal);
  }, [data.candidates, byKey, frame]);

  useEffect(() => { if (run) keepRun(run); }, [run]);

  const left = run ? byKey.get(run.round.left) ?? null : null;
  const right = run ? byKey.get(run.round.right) ?? null : null;
  const question: Question = run?.round.question ?? 'index';
  const phase = run?.phase ?? 'ask';
  const revealed = phase !== 'ask';
  const judged = phase === 'right' || phase === 'over';
  const correct = run && left && right && run.pick && judged ? run.pick === correctAnswer(left, right, question) : null;

  const answer = useCallback((pick: Answer) => {
    setRun((current) => (current && current.phase === 'ask' ? { ...current, phase: 'reveal', pick } : current));
  }, []);

  const deal = useCallback((current: Run) => {
    const round = nextRound(data.candidates, current.round, current.seed);
    setRun(round ? { ...current, round, phase: 'ask', pick: null, hint: null } : newRun(data.candidates, current.bestBefore));
  }, [data.candidates]);

  const restart = useCallback(() => {
    if (performance.now() - overAt.current < RESTART_GUARD_MS) return;
    refocus.current = Boolean(root.current?.contains(document.activeElement));
    // A new run is the player's own, so the friend's seed leaves the address bar.
    if (challengeSeed(window.location.hash) !== null) window.history.replaceState(null, '', '#endless');
    setRun(newRun(data.candidates, best));
    setTaught(null);
    setMessage('');
  }, [data.candidates, best]);

  // The two timed beats: count up then judge, and hold a right answer before dealing the next pair.
  useEffect(() => {
    if (!run || !left || !right) return;
    if (run.phase === 'reveal') {
      const timer = window.setTimeout(() => {
        const hit = run.pick === correctAnswer(left, right, run.round.question);
        const fact = `${right.family} is ${readout(right, run.round.question)}.`;
        setTaught(right.key);
        if (!hit) {
          overAt.current = performance.now();
          setRun({ ...run, phase: 'over' });
          setMessage(`Wrong. ${fact} Game over at ${run.streak} in a row.`);
          feel('miss', root.current?.querySelector('.play-cards'));
          return;
        }
        const streak = run.streak + 1;
        if (streak > best) { setBest(streak); writeStore(BEST_KEY, JSON.stringify({ best: streak })); }
        setRun({ ...run, phase: 'right', streak, hints: hintsEarned(run.hints, streak) });
        setMessage(`Right. ${fact} ${streak} in a row.`);
        const broke = (run.bestBefore > 0 && streak === run.bestBefore + 1) || (Boolean(run.target) && streak === run.target! + 1);
        feel(broke ? 'medium' : 'small', root.current?.querySelector(broke ? '.play-hl-hud dl div:last-child' : '.play-card.is-asked'));
      }, prefersReducedMotion() ? 0 : REVEAL_MS);
      return () => window.clearTimeout(timer);
    }
    if (run.phase === 'right') {
      const timer = window.setTimeout(() => deal(run), HOLD_MS);
      return () => window.clearTimeout(timer);
    }
  }, [run, left, right, best, deal]);

  useEffect(() => {
    if (phase === 'over') followFocus(root.current, controls.current);
    if (phase === 'ask' && refocus.current) { refocus.current = false; controls.current?.querySelector('button')?.focus({ preventScroll: true }); }
  }, [phase, run?.round]);

  const takeHint = useCallback(() => {
    if (!run || !left || !right || run.phase !== 'ask' || run.hint || run.hints < 1) return;
    const lines = pairHint(data.candidates, left, right, run.round.question);
    if (!lines.length) { setMessage('No hint is recorded for this pair.'); return; }
    setRun({ ...run, hint: lines, hints: run.hints - 1, hintsUsed: run.hintsUsed + 1 });
    setMessage(lines.join(' '));
  }, [run, left, right, data.candidates]);

  /** While a right answer is up, a press moves on instead of being swallowed. */
  const pickOrMoveOn = useCallback((pick: Answer) => {
    if (run?.phase === 'right') deal(run);
    else answer(pick);
  }, [run, deal, answer]);

  const onKey = useCallback((key: string, target: HTMLElement | null) => {
    const pick = answerFor(key);
    if (pick) {
      if (phase === 'over') return false;
      pickOrMoveOn(pick);
      return true;
    }
    if (phase === 'over' && enterIsFree(key, target)) { restart(); return true; }
    if (key === 'i') takeHint();
    return false;
  }, [phase, pickOrMoveOn, restart, takeHint]);
  useGameKeys({ active, controls, onKey });

  const streak = run?.streak ?? 0;
  const untilHint = HINT_EVERY - streak % HINT_EVERY;
  const newBest = Boolean(run && run.bestBefore > 0 && streak > run.bestBefore);
  const shareText = streakResultText(streak, run ? challengeLink(url, run.seed, streak) : url, run?.hintsUsed ?? 0);
  const rival = run?.target ?? 0;
  const heading = !right ? 'Dealing the first pair…'
    : phase === 'over' ? (streak ? `Out at ${streak} in a row` : 'Out on the first pair')
    : pairQuestion(left!, right, question);

  // Your own best is the target: say how close the run came, and mark the moment it falls.
  const brokeBest = Boolean(run && run.bestBefore > 0 && streak === run.bestBefore + 1);
  const standing = (() => {
    if (rival) return streak > rival ? ` You beat their ${rival}.` : streak === rival ? ` That ties their ${rival}.` : ` Their run was ${rival}.`;
    if (!run || run.bestBefore < 1) return '';
    if (newBest) return ' New best.';
    return streak === run.bestBefore ? ' That ties your best.' : ` Your best is ${run.bestBefore}.`;
  })();

  const note = (() => {
    if (phase === 'over') return left && right ? gapLine(left, right, question) + standing : '';
    if (phase === 'right') {
      if (rival && streak === rival + 1) return `Right. You beat their ${rival}.`;
      if (brokeBest) return 'Right. New best.';
      if (streak % HINT_EVERY === 0) return `Right. You earned a hint.`;
      return tierFor(streak + 1) > tierFor(streak) ? 'Right. The next pairs are closer.' : 'Right.';
    }
    if (run?.hint) return run.hint.join(' ');
    return null;
  })();
  const fact = taught ? byKey.get(taught) ?? null : null;

  return <div className={`play-hl${phase === 'over' ? ' is-over' : ''}`} ref={root} data-question={question}>
    <div className="play-hl-hud">
      <p className="play-tag">{!run ? 'Endless' : phase === 'over' ? 'Game over' : `${run.challenge ? 'Challenge, ' : ''}${question === 'index' ? 'Index' : 'Cost'}`}</p>
      <dl>
        <div><dt>Streak</dt><dd className={streak ? 'is-on' : undefined}><span key={streak} className={streak ? 'play-bump' : undefined}>{streak}</span></dd></div>
        {rival ? <div><dt>{streak > rival ? 'Beat' : 'To beat'}</dt><dd className={streak > rival ? 'is-new' : undefined}>{rival}</dd></div>
          : <div><dt>{newBest ? 'New best' : 'Best'}</dt><dd className={newBest ? 'is-new' : undefined}>{best}</dd></div>}
      </dl>
    </div>
    <h2 className="play-hl-question"><span>{heading}</span></h2>

    <PairCards data={data} left={left} right={right} question={question} revealed={revealed} correct={correct}
      enter={run && run.round.number > 1 ? 'handoff' : null} linked={phase === 'over'} />

    <div className="play-hl-controls" ref={controls}>
      {phase === 'over' ? <>
        <button key="again" type="button" className={`play-answer is-primary${streak ? '' : ' is-wide'}`} aria-keyshortcuts="Enter" onClick={restart}>Play again<kbd aria-hidden="true">Enter</kbd></button>
        {/* A run of nothing is nothing to send anyone. */}
        {streak ? <CopyResult key="copy" result={shareText} className="play-answer" label="Challenge a friend" /> : null}
        {streak ? <SharePicture className="play-answer is-wide" text={shareText}
          picture={{ rows: [{ name: 'Endless higher or lower', accent: '--play-game-pairs', score: String(streak), marks: [...Array.from({ length: Math.min(streak, 19) }, () => 'hit' as const), 'miss'] }], address: PLAY_ADDRESS, file: `ai-stats-endless-${streak}` }} /> : null}
      </> : <AnswerButtons pick={run?.pick ?? null} disabled={!run || phase === 'reveal'} onPick={pickOrMoveOn} />}
    </div>

    <div className="play-hl-note">
      {note !== null ? <p className={run?.hint && phase === 'ask' ? 'is-hint' : undefined}>{note}
        {phase === 'over' && streak ? <span className="play-share-row" aria-hidden="true">{shareText.split('\n')[1]}</span> : null}</p>
        : <button type="button" className="play-hint-button" disabled={!run || run.hints < 1} aria-keyshortcuts="I" onClick={takeHint}>
          {run && run.hints < 1 ? `Next hint in ${untilHint} correct ${untilHint === 1 ? 'pick' : 'picks'}` : <>Hint ({run?.hints ?? HINTS_AT_START} left)<kbd aria-hidden="true">I</kbd></>}
        </button>}
      {run && note === null && run.hints < HINTS_MAX && (
        <span className="play-hint-meter" role="meter" aria-label="Progress to next hint" aria-valuemin={0} aria-valuemax={HINT_EVERY}
          aria-valuenow={HINT_EVERY - untilHint} title={`Next hint in ${untilHint} correct ${untilHint === 1 ? 'pick' : 'picks'}`}>
          {Array.from({ length: HINT_EVERY }, (_, i) => <i key={i} className={i < HINT_EVERY - untilHint ? 'earned' : undefined} />)}
        </span>
      )}
    </div>
    {/* A hint takes the fact's place, so the two never push the page around together. */}
    <div className="play-hl-fact">{fact && !(run?.hint && phase === 'ask') ? <FactLine data={data} model={fact} /> : null}</div>
    <p className="sr-only" role="status" aria-live="polite">{message}</p>

    <PairChart data={data} left={left} right={right} question={question} revealed={revealed} />
  </div>;
}
