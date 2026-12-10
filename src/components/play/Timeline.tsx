/**
 * The month ruler for "Guess the month". Everything is placed by percentage, so the server and any
 * width draw it the same way and nothing is measured. A hidden range input carries the keyboard and
 * screen reader; a finger or mouse anywhere on the ruler places the month.
 */
import { useRef, type CSSProperties, type KeyboardEvent, type PointerEvent, type RefObject } from 'react';
import { middleMonth, monthName, type Timeline as Span } from '../../lib/daily-month';

const share = (span: Span, months: number): number => (months / (span.last - span.first + 1)) * 100;
/** The middle of a month's own slot. */
const monthAt = (span: Span, month: number): string => `${share(span, Math.min(span.last, Math.max(span.first, month)) - span.first + 0.5)}%`;

/** Year names under the ruler. A year with only a sliver on it goes unnamed. */
export function Years({ span }: { span: Span }) {
  const first = Math.floor(span.first / 12), last = Math.floor(span.last / 12);
  return <div className="play-years" aria-hidden="true">
    {Array.from({ length: last - first + 1 }, (_, index) => {
      const year = first + index;
      const from = Math.max(year * 12, span.first), to = Math.min(year * 12 + 11, span.last);
      return <span key={year} style={{ left: `${share(span, from - span.first)}%`, width: `${share(span, to - from + 1)}%` }}>{to - from >= 4 ? year : ''}</span>;
    })}
  </div>;
}

/** The player's month, the true one and the gap between them. */
export function Pins({ span, pick, answer, draw }: { span: Span; pick: number | null; answer: number | null; draw?: boolean }) {
  return <>
    {pick !== null && answer !== null && pick !== answer ? <i className={`play-gap${pick > answer ? ' is-late' : ''}${draw ? ' is-drawn' : ''}`}
      style={{ left: monthAt(span, Math.min(pick, answer)), width: `${share(span, Math.abs(pick - answer))}%` }} /> : null}
    {pick !== null ? <i className="play-pin is-pick" style={{ left: monthAt(span, pick) }} /> : null}
    {answer !== null ? <i className={`play-pin is-answer${draw ? ' is-drawn' : ''}`} style={{ left: monthAt(span, answer) }} /> : null}
  </>;
}

type Props = {
  span: Span;
  value: number | null;
  /** Set once the month is locked in. */
  answer: number | null;
  /** The months the same lab released something else, shown with the answer. */
  mates?: number[];
  draw?: boolean;
  onPick: (month: number) => void;
  onLock: () => void;
  inputRef: RefObject<HTMLInputElement | null>;
};

/** A finger that moves this far sideways is dragging; less than that may be the start of a scroll. */
const DRAG_PX = 6;

export default function Timeline({ span, value, answer, mates, draw, onPick, onLock, inputRef }: Props) {
  const rail = useRef<HTMLDivElement>(null);
  const press = useRef<{ x: number; dragging: boolean } | null>(null);
  const locked = answer !== null;
  const months = span.last - span.first + 1;

  const at = (clientX: number) => {
    const box = rail.current!.getBoundingClientRect();
    const part = Math.min(1, Math.max(0, (clientX - box.left) / box.width));
    return span.first + Math.min(months - 1, Math.floor(part * months));
  };
  const down = (event: PointerEvent<HTMLDivElement>) => {
    if (locked || event.button > 0) return;
    press.current = { x: event.clientX, dragging: event.pointerType === 'mouse' };
    try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* a click still places it */ }
    if (event.pointerType === 'mouse') onPick(at(event.clientX));
  };
  const move = (event: PointerEvent<HTMLDivElement>) => {
    const current = press.current;
    if (!current) return;
    if (!current.dragging && Math.abs(event.clientX - current.x) < DRAG_PX) return;
    current.dragging = true;
    onPick(at(event.clientX));
  };
  const up = (event: PointerEvent<HTMLDivElement>) => {
    if (!press.current) return;
    press.current = null;
    onPick(at(event.clientX));
    // Arrows and Enter carry on from where the finger left off.
    inputRef.current?.focus({ preventScroll: true });
  };
  const keys = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter' && !event.repeat) { event.preventDefault(); onLock(); }
    else if (event.key === 'PageUp' || event.key === 'PageDown') {
      event.preventDefault();
      onPick((value ?? middleMonth(span)) + (event.key === 'PageUp' ? 12 : -12));
    }
  };

  return <div className={`play-time${locked ? ' is-locked' : ''}`} style={{ '--months': months } as CSSProperties}
    onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { press.current = null; }}>
    <input ref={inputRef}
      type="range" className="play-time-input" min={span.first} max={span.last} step={1} value={value ?? middleMonth(span)} disabled={locked}
      aria-label="The month it came out" aria-valuetext={value === null ? 'Not placed yet' : monthName(value)}
      onChange={(event) => onPick(Number(event.target.value))} onKeyDown={keys} />
    <div ref={rail} className="play-rail" aria-hidden="true">
      {mates?.map((month, index) => <i key={index} className="play-mate" style={{ left: monthAt(span, month) }} />)}
      <Pins span={span} pick={value} answer={answer} draw={draw} />
    </div>
    <Years span={span} />
  </div>;
}
