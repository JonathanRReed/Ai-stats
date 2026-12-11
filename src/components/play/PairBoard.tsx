/** What both Higher or lower games draw: the two cards, the chart under them and the answer keys. */
import { useEffect, type RefObject } from 'react';
import { AXIS_LABELS, type GameCandidate, type GameData } from '../../lib/daily-game';
import { correctAnswer, gapBetween, type Answer, type Question } from '../../lib/higher-lower';
import GameChart, { type ChartMark } from './GameChart';
import { formatIndex, formatMoney, labStyle } from './play-utils';
import { useCountUp } from './use-play';

export const readout = (model: GameCandidate, question: Question): string => (question === 'index' ? formatIndex(model.index) : formatMoney(model.cost));

/** The question carries the number to beat, so it reads on its own. */
export const pairQuestion = (left: GameCandidate, right: GameCandidate, question: Question): string =>
  question === 'index' ? `Is ${right.family}’s Index higher or lower than ${readout(left, question)}?` : `Is ${right.family}’s cost higher or lower than ${readout(left, question)}?`;

/** How far apart the two values turned out to be. */
export function gapLine(left: GameCandidate, right: GameCandidate, question: Question): string {
  const direction = correctAnswer(left, right, question);
  const gap = gapBetween(left, right, question);
  const value = readout(right, question), base = readout(left, question);
  if (question === 'index') return `${value} is ${gap} ${gap === 1 ? 'point' : 'points'} ${direction} than ${base}.`;
  if (direction === 'higher' && gap >= 2) return `${value} is ${gap.toFixed(1)} times as much as ${base}.`;
  // gapBetween always divides the larger cost by the smaller one.
  const percent = Math.round((direction === 'lower' ? 1 - 1 / gap : gap - 1) * 100);
  const change = percent === 0 ? 'less than 1%' : percent === 100 ? 'nearly 100%' : `${percent}%`;
  return `${value} is ${change} ${direction} than ${base}.`;
}

type CardsProps = {
  data: GameData;
  left: GameCandidate | null;
  right: GameCandidate | null;
  question: Question;
  revealed: boolean;
  /** Null until the answer has been judged. */
  correct: boolean | null;
  /** How a new pair arrives: the revealed model slides across, or both fade in. */
  enter: 'handoff' | 'arrive' | null;
  /** The names link to their pages once nothing is hidden behind them. */
  linked?: boolean;
};

export function PairCards({ data, left, right, question, revealed, correct, enter, linked }: CardsProps) {
  const axis = AXIS_LABELS[data.axis];
  const hiddenValue = right ? (question === 'index' ? right.index : right.cost) : 0;
  const counted = useCountUp(hiddenValue, revealed);
  const counting = question === 'index' ? formatIndex(counted) : formatMoney(counted);

  const card = (model: GameCandidate | null, asked: boolean) => {
    const other = !model ? ' ' : question === 'index' ? `${formatMoney(model.cost)} ${axis.unit}` : `Index ${formatIndex(model.index)}`;
    const state = asked && correct !== null ? (correct ? ' is-right' : ' is-wrong') : '';
    // A lab's colour arrives with the model's value.
    const known = Boolean(model) && (!asked || revealed);
    return <div className={`play-card${asked ? ' is-asked' : ''}${known ? ' is-known' : ''}${state}`} style={model ? labStyle(model.family, model.provider) : undefined} key={`${asked ? 'asked' : 'shown'}-${model?.key ?? ''}`}>
      <p className="play-card-name">{model ? (linked && model.path ? <a href={model.path}>{model.family}</a> : model.family) : ' '}</p>
      <p className="play-card-lab">{model?.provider ?? ' '}</p>
      <p className="play-card-value">
        {!model ? ' ' : asked && !revealed ? <><span aria-hidden="true" className="play-unknown">?</span><span className="sr-only">hidden</span></> : asked ? counting : readout(model, question)}
      </p>
      <p className="play-card-measure">{question === 'index' ? 'AA Index' : `Cost ${axis.unit}`}
        {asked && correct !== null ? <strong>{correct ? '✓ Right' : '✗ Miss'}</strong> : null}</p>
      <p className="play-card-other">{other}</p>
    </div>;
  };

  return <div className={`play-cards${enter ? ` is-${enter}` : ''}`}>
    {card(left, false)}
    {card(right, true)}
  </div>;
}

export function PairChart({ data, left, right, question, revealed }: Pick<CardsProps, 'data' | 'left' | 'right' | 'question' | 'revealed'>) {
  const axis = AXIS_LABELS[data.axis];
  const byIndex = question === 'index';
  // While hidden, the asked model is only a line: its known value, with nothing said about the other.
  const marks: ChartMark[] = left && right ? [
    { id: left.key, x: left.cost, y: left.index, label: left.family, tone: 'known' },
    ...(revealed ? [{ id: right.key, x: right.cost, y: right.index, label: right.family, tone: 'answer' as const, from: byIndex ? { y: left.index } : { x: left.cost } }] : []),
  ] : [];
  // The pair's own dots stay off the backdrop, or the hidden value could be read straight off it.
  const background = left && right ? data.points.filter((point) => point.family !== left.key && point.family !== right.key) : data.points;
  const label = !left || !right ? `${data.points.length} models plotted by ${axis.short} and AA Intelligence Index.`
    : `${left.family} is at Index ${formatIndex(left.index)} and ${formatMoney(left.cost)} ${axis.unit}. ` + (revealed
      ? `${right.family} is at Index ${formatIndex(right.index)} and ${formatMoney(right.cost)}.`
      : byIndex ? `${right.family} costs ${formatMoney(right.cost)}. Its Index is hidden.` : `${right.family} has Index ${formatIndex(right.index)}. Its cost is hidden.`);

  // Once revealed, a line runs from the value to beat to where the model really sits.
  const links = revealed && left && right ? [byIndex
    ? { x1: right.cost, y1: left.index, x2: right.cost, y2: right.index, draw: true }
    : { x1: left.cost, y1: right.index, x2: right.cost, y2: right.index, draw: true }] : undefined;

  return <div className="play-hl-chart">
    <GameChart domain={data.points} background={background} marks={marks} axis={data.axis} indexVersion={data.indexVersion} label={label} links={links}
      guideX={right && byIndex ? right.cost : null} guideY={right && !byIndex ? right.index : null}
      beatX={left && !byIndex ? left.cost : null} beatY={left && byIndex ? left.index : null}
      unknown={right && left && !revealed ? `${right.family} ?` : null} />
  </div>;
}

type Keys = {
  active: boolean;
  /** The answer buttons. Once they are scrolled away, the arrows go back to scrolling the page. */
  controls: RefObject<HTMLElement | null>;
  /** Returns true when the key did something. */
  onKey: (key: string, target: HTMLElement | null) => boolean;
};

export function useGameKeys({ active, controls, onKey }: Keys): void {
  useEffect(() => {
    if (!active) return;
    const listen = (event: KeyboardEvent) => {
      if (event.repeat || event.metaKey || event.ctrlKey || event.altKey || event.isComposing) return;
      const target = event.target instanceof HTMLElement ? event.target : null;
      // Typing, the day picker and the site header's own menus keep their keys.
      if (target?.closest('input, textarea, select, [contenteditable="true"], header')) return;
      if (document.querySelector('dialog[open], [role="dialog"], [aria-modal="true"]')) return;
      const box = controls.current?.getBoundingClientRect();
      if (!box || box.bottom <= 0 || box.top >= window.innerHeight) return;
      if (onKey(event.key.toLowerCase(), target)) event.preventDefault();
    };
    window.addEventListener('keydown', listen);
    return () => window.removeEventListener('keydown', listen);
  }, [active, controls, onKey]);
}

export const answerFor = (key: string): Answer | null => (key === 'arrowup' || key === 'h' ? 'higher' : key === 'arrowdown' || key === 'l' ? 'lower' : null);
/** Enter on a link or a button already does that control's job. */
export const enterIsFree = (key: string, target: HTMLElement | null): boolean => key === 'enter' && !target?.closest('a, summary, button:not(.play-modes button)');

export function AnswerButtons({ pick, disabled, onPick }: { pick: Answer | null; disabled: boolean; onPick: (answer: Answer) => void }) {
  return <>{(['higher', 'lower'] as const).map((choice) =>
    <button key={choice} type="button" className={`play-answer${pick === choice ? ' is-picked' : ''}`}
      aria-disabled={disabled} aria-keyshortcuts={choice === 'higher' ? 'ArrowUp H' : 'ArrowDown L'} onClick={() => onPick(choice)}>
      <b aria-hidden="true">{choice === 'higher' ? '↑' : '↓'}</b>{choice === 'higher' ? 'Higher' : 'Lower'}<kbd aria-hidden="true">{choice === 'higher' ? 'H' : 'L'}</kbd>
    </button>)}</>;
}

/** Focus follows the game to its next button, unless the player has put it somewhere else on the page. */
export function followFocus(root: HTMLElement | null, controls: HTMLElement | null): void {
  const focus = document.activeElement;
  if (!focus || focus === document.body || root?.contains(focus) || focus.closest('.play-modes')) controls?.querySelector('button')?.focus({ preventScroll: true });
}
