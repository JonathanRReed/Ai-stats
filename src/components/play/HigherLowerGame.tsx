import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AXIS_LABELS, type GameCandidate, type GameData } from '../../lib/daily-game';
import {
  correctAnswer, firstRound, gapBetween, nextRound, parseBest, streakResultText, tierFor,
  type Answer, type Question, type Round,
} from '../../lib/higher-lower';
import { HINTS_AT_START, HINT_EVERY, hintsEarned, pairHint } from '../../lib/play-hints';
import GameChart, { type ChartMark } from './GameChart';
import { CopyResult } from './ResultActions';
import { formatIndex, formatMoney, readStore, STORE_PREFIX, writeStore } from './play-utils';
import { prefersReducedMotion, REVEAL_MS, useCountUp } from './use-play';

type Props = { data: GameData; url: string; active: boolean };
type Phase = 'ask' | 'reveal' | 'right' | 'over';

/** How long a right answer stays on screen before the next pair. */
const HOLD_MS = 800;
/** A tap meant for "Higher" can arrive after the buttons have turned into "Play again". */
const RESTART_GUARD_MS = 450;
const BEST_KEY = 'stats:streak';

type Run = {
  seed: number; round: Round; phase: Phase; pick: Answer | null; streak: number; hints: number; hintsUsed: number; hint: string[] | null;
  /** The best streak before this run, so "New best" means beating it. */
  bestBefore: number;
};

const newRun = (pool: GameCandidate[], bestBefore: number): Run | null => {
  const seed = Math.floor(Math.random() * 0x7fffffff);
  const round = firstRound(pool, seed);
  return round ? { seed, round, phase: 'ask', pick: null, streak: 0, hints: HINTS_AT_START, hintsUsed: 0, hint: null, bestBefore } : null;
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

const readout = (model: GameCandidate, question: Question) => (question === 'index' ? formatIndex(model.index) : formatMoney(model.cost));

export default function HigherLowerGame({ data, url, active }: Props) {
  const byKey = useMemo(() => new Map(data.candidates.map((candidate) => [candidate.key, candidate])), [data.candidates]);
  // Null on the server and until mount: the run is random, so only the browser can deal it.
  const [run, setRun] = useState<Run | null>(null);
  const [best, setBest] = useState(0);
  const [message, setMessage] = useState('');
  const root = useRef<HTMLDivElement>(null);
  const controls = useRef<HTMLDivElement>(null);
  const overAt = useRef(0);
  const refocus = useRef(false);

  useEffect(() => {
    const stored = parseBest(readStore(BEST_KEY));
    setRun(savedRun(byKey) ?? newRun(data.candidates, stored));
    setBest(stored);
  }, [data.candidates, byKey]);

  useEffect(() => { if (run) keepRun(run); }, [run]);

  const left = run ? byKey.get(run.round.left) ?? null : null;
  const right = run ? byKey.get(run.round.right) ?? null : null;
  const question: Question = run?.round.question ?? 'index';
  const phase = run?.phase ?? 'ask';
  const revealed = phase !== 'ask';

  const answer = useCallback((pick: Answer) => {
    setRun((current) => (current && current.phase === 'ask' ? { ...current, phase: 'reveal', pick } : current));
  }, []);

  const restart = useCallback(() => {
    if (performance.now() - overAt.current < RESTART_GUARD_MS) return;
    refocus.current = Boolean(root.current?.contains(document.activeElement));
    setRun(newRun(data.candidates, best));
    setMessage('');
  }, [data.candidates, best]);

  // The two timed beats: count up then judge, and hold a right answer before dealing the next pair.
  useEffect(() => {
    if (!run || !left || !right) return;
    if (run.phase === 'reveal') {
      const timer = window.setTimeout(() => {
        const correct = run.pick === correctAnswer(left, right, run.round.question);
        const fact = `${right.family} is ${readout(right, run.round.question)}.`;
        if (!correct) {
          overAt.current = performance.now();
          setRun({ ...run, phase: 'over' });
          setMessage(`Wrong. ${fact} Game over at ${run.streak} in a row.`);
          return;
        }
        const streak = run.streak + 1;
        if (streak > best) { setBest(streak); writeStore(BEST_KEY, JSON.stringify({ best: streak })); }
        setRun({ ...run, phase: 'right', streak, hints: hintsEarned(run.hints, streak) });
        setMessage(`Right. ${fact} ${streak} in a row.`);
      }, prefersReducedMotion() ? 0 : REVEAL_MS);
      return () => window.clearTimeout(timer);
    }
    if (run.phase === 'right') {
      const timer = window.setTimeout(() => {
        const round = nextRound(data.candidates, run.round, run.seed);
        if (round) setRun({ ...run, round, phase: 'ask', pick: null, hint: null });
        else setRun(newRun(data.candidates, best));
      }, HOLD_MS);
      return () => window.clearTimeout(timer);
    }
  }, [run, left, right, best, data.candidates]);

  useEffect(() => {
    // Focus follows the game to "Play again" unless the player has moved it somewhere else on the page.
    const focus = document.activeElement;
    const followed = !focus || focus === document.body || root.current?.contains(focus) || Boolean(focus.closest('.play-modes'));
    if (phase === 'over' && followed) controls.current?.querySelector('button')?.focus({ preventScroll: true });
    if (phase === 'ask' && refocus.current) { refocus.current = false; controls.current?.querySelector('button')?.focus({ preventScroll: true }); }
  }, [phase, run?.round]);

  const takeHint = useCallback(() => {
    if (!run || !left || !right || run.phase !== 'ask' || run.hint || run.hints < 1) return;
    const lines = pairHint(data.candidates, left, right, run.round.question);
    if (!lines.length) { setMessage('No hint is recorded for this pair.'); return; }
    setRun({ ...run, hint: lines, hints: run.hints - 1, hintsUsed: run.hintsUsed + 1 });
    setMessage(lines.join(' '));
  }, [run, left, right, data.candidates]);

  useEffect(() => {
    if (!active) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.repeat || event.metaKey || event.ctrlKey || event.altKey || event.isComposing) return;
      const target = event.target instanceof HTMLElement ? event.target : null;
      // Typing, and the site header's own menus, keep their keys.
      if (target?.closest('input, textarea, select, [contenteditable="true"], header')) return;
      if (document.querySelector('dialog[open], [role="dialog"], [aria-modal="true"]')) return;
      // Once the buttons are scrolled away, the arrows go back to scrolling the page.
      const box = controls.current?.getBoundingClientRect();
      if (!box || box.bottom <= 0 || box.top >= window.innerHeight) return;
      const key = event.key.toLowerCase();
      const pick: Answer | null = key === 'arrowup' || key === 'h' ? 'higher' : key === 'arrowdown' || key === 'l' ? 'lower' : null;
      if (pick) {
        if (phase === 'over') return;
        event.preventDefault();
        answer(pick);
      } else if (key === 'enter' && phase === 'over' && !target?.closest('a, button:not(.play-modes button), summary')) {
        event.preventDefault();
        restart();
      } else if (key === 'i') {
        takeHint();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [active, phase, answer, restart, takeHint]);

  const hiddenValue = right ? (question === 'index' ? right.index : right.cost) : 0;
  const counted = useCountUp(hiddenValue, revealed);
  const counting = right ? (question === 'index' ? formatIndex(counted) : formatMoney(counted)) : '';

  const axis = AXIS_LABELS[data.axis];
  const correct = run && left && right && run.pick ? run.pick === correctAnswer(left, right, question) : null;
  const judged = phase === 'right' || phase === 'over';
  const streak = run?.streak ?? 0;
  const newBest = Boolean(run && run.bestBefore > 0 && streak > run.bestBefore);
  const shareText = streakResultText(streak, url, run?.hintsUsed ?? 0);

  const marks: ChartMark[] = left && right ? [
    { id: left.key, x: left.cost, y: left.index, label: `${left.family}`, tone: 'known' },
    revealed
      ? { id: right.key, x: right.cost, y: right.index, label: right.family, tone: 'answer', from: question === 'index' ? { y: 'axis' } : { x: 'axis' } }
      : { id: right.key, x: right.cost, y: right.index, label: '?', tone: 'waiting', from: question === 'index' ? { y: 'axis' } : { x: 'axis' } },
  ] : [];
  // The pair's own dots stay off the backdrop, or the hidden value could be read straight off it.
  const background = left && right ? data.points.filter((point) => point.family !== left.key && point.family !== right.key) : data.points;
  const chartLabel = !left || !right ? `${data.points.length} models plotted by ${axis.short} and AA Intelligence Index.`
    : `${left.family} is at Index ${formatIndex(left.index)} and ${formatMoney(left.cost)} ${axis.unit}. ` + (revealed
      ? `${right.family} is at Index ${formatIndex(right.index)} and ${formatMoney(right.cost)}.`
      : question === 'index' ? `${right.family} costs ${formatMoney(right.cost)}. Its Index is hidden.` : `${right.family} has Index ${formatIndex(right.index)}. Its cost is hidden.`);

  const gapLine = () => {
    if (!left || !right) return '';
    const direction = correctAnswer(left, right, question);
    const gap = gapBetween(left, right, question);
    return question === 'index'
      ? `${readout(right, question)} is ${Number(gap.toFixed(1))} ${gap === 1 ? 'point' : 'points'} ${direction} than ${readout(left, question)}.`
      : `${readout(right, question)} is ${direction} than ${readout(left, question)}, by ${gap >= 2 ? `${gap.toFixed(1)} times` : `${Math.round((gap - 1) * 100)}%`}.`;
  };

  const heading = !right ? 'Dealing the first pair…'
    : phase === 'over' ? (streak ? `Out at ${streak} in a row` : 'Out on the first pair')
    : question === 'index' ? `Is ${right.family} higher or lower on the AA Index?`
    : `Is ${right.family} higher or lower on cost per task?`;

  // Your own best is the target: say how close the run came, and mark the moment it falls.
  const brokeBest = Boolean(run && run.bestBefore > 0 && streak === run.bestBefore + 1);
  const target = (() => {
    if (!run || run.bestBefore < 1) return '';
    if (newBest) return ' New best.';
    const short = run.bestBefore - streak;
    return short === 0 ? ' That ties your best.' : ` ${short} short of your best.`;
  })();

  const note = (() => {
    if (phase === 'over') return gapLine() + target;
    if (phase === 'right') {
      if (brokeBest) return 'Right. New best.';
      if (streak % HINT_EVERY === 0) return `Right. You earned a hint.`;
      return tierFor(streak + 1) > tierFor(streak) ? 'Right. The next pairs are closer.' : 'Right.';
    }
    if (run?.hint) return run.hint.join(' ');
    return null;
  })();

  const card = (model: GameCandidate | null, hidden: boolean) => {
    const other = !model ? '\u00a0' : question === 'index' ? `${formatMoney(model.cost)} ${axis.unit}` : `Index ${formatIndex(model.index)}`;
    const state = hidden && judged ? (correct ? ' is-right' : ' is-wrong') : '';
    return <div className={`play-card${hidden ? ' is-asked' : ''}${state}`} key={`${hidden ? 'asked' : 'shown'}-${model?.key ?? ''}`}>
      <p className="play-card-name">{model ? (phase === 'over' && model.path ? <a href={model.path}>{model.family}</a> : model.family) : ' '}</p>
      <p className="play-card-lab">{model?.provider ?? ' '}</p>
      <p className="play-card-value">
        {!model ? ' ' : hidden && !revealed ? <><span aria-hidden="true" className="play-unknown">?</span><span className="sr-only">hidden</span></> : hidden ? counting : readout(model, question)}
      </p>
      <p className="play-card-measure">{question === 'index' ? 'AA Index' : `Cost ${axis.unit}`}</p>
      <p className="play-card-other">{other}</p>
    </div>;
  };

  return <div className={`play-hl${phase === 'over' ? ' is-over' : ''}`} ref={root} data-question={question}>
    <div className="play-hl-hud">
      <p className="play-tag">{!run ? 'Endless' : phase === 'over' ? 'Game over' : question === 'index' ? 'Index round' : 'Cost round'}</p>
      <dl>
        <div><dt>Streak</dt><dd key={streak} className={streak ? 'play-bump' : undefined}>{streak}</dd></div>
        <div><dt>{newBest ? 'New best' : 'Best'}</dt><dd key={newBest ? `new-${best}` : 'best'} className={newBest ? `is-new${brokeBest && phase === 'right' ? ' play-bump' : ''}` : undefined}>{best}</dd></div>
      </dl>
    </div>
    <h2 className="play-hl-question">{heading}</h2>

    <div className={`play-cards${run && run.round.number > 1 ? ' is-dealt' : ''}${judged && correct === false ? ' play-shake' : ''}${phase === 'right' ? ' play-hit' : ''}`}>
      {card(left, false)}
      {card(right, true)}
    </div>

    <div className="play-hl-controls" ref={controls}>
      {phase === 'over' ? <>
        <button key="again" type="button" className="play-answer is-primary" aria-keyshortcuts="Enter" onClick={restart}>Play again<kbd aria-hidden="true">Enter</kbd></button>
        <CopyResult key="copy" result={shareText} className="play-answer" />
      </> : (['higher', 'lower'] as const).map((choice) =>
        <button key={choice} type="button" className={`play-answer${run?.pick === choice ? ' is-picked' : ''}`}
          aria-disabled={!run || phase !== 'ask'} aria-keyshortcuts={choice === 'higher' ? 'ArrowUp H' : 'ArrowDown L'} onClick={() => answer(choice)}>
          <b aria-hidden="true">{choice === 'higher' ? '↑' : '↓'}</b>{choice === 'higher' ? 'Higher' : 'Lower'}<kbd aria-hidden="true">{choice === 'higher' ? 'H' : 'L'}</kbd>
        </button>)}
    </div>

    <div className="play-hl-note">
      {note !== null ? <p className={run?.hint && phase === 'ask' ? 'is-hint' : undefined}>{note}
        {phase === 'over' ? <span className="play-share-row" aria-hidden="true">{shareText.split('\n')[1]}</span> : null}</p>
        : <button type="button" className="play-hint-button" disabled={!run || run.hints < 1} aria-keyshortcuts="I" onClick={takeHint}>
          {run && run.hints < 1 ? `No hints left. You get one every ${HINT_EVERY} right.` : <>Hint ({run?.hints ?? HINTS_AT_START} left)<kbd aria-hidden="true">I</kbd></>}
        </button>}
    </div>
    <p className="sr-only" role="status" aria-live="polite">{message}</p>

    <div className="play-hl-chart">
      <GameChart domain={data.points} background={background} marks={marks} axis={data.axis} indexVersion={data.indexVersion} label={chartLabel}
        guideX={right && question === 'index' ? right.cost : null} guideY={right && question === 'cost' ? right.index : null} />
    </div>
  </div>;
}
