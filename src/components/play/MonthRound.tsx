/** One release to date: its card, the ruler and what the reveal teaches. The daily five and practice both use it. */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { scoreTier, TIER_WORDS, type BlockMark } from '../../lib/daily-game';
import { middleMonth, monthContext, monthName, monthOf, monthScore, shortMonth, timelineFor, type Release } from '../../lib/daily-month';
import { formatScore, placementMoment } from '../../lib/daily-set';
import Blocks from './Blocks';
import Timeline from './Timeline';
import { feel } from './juice';
import { formatDay, formatIndex, formatMoney, labStyle } from './play-utils';
import { useCountUp } from './use-play';

/** A held or doubled Enter must not skip the reveal it just asked for. */
const GUARD_MS = 350;

/** Up to two of a release's numbers, as Artificial Analysis lists them today. */
const releaseNumbers = (release: Release): Array<[label: string, value: string]> => ([
  release.index === null ? null : ['AA Index', formatIndex(release.index)],
  release.price === null ? null : ['Per 1M tokens', formatMoney(release.price)],
  release.speed === null ? null : ['Tokens a second', release.speed.toFixed(0)],
].filter(Boolean) as Array<[string, string]>).slice(0, 2);

const missLine = (pick: number, actual: number): string => {
  const miss = Math.abs(pick - actual);
  return miss === 0 ? 'The right month.' : `${miss} ${miss === 1 ? 'month' : 'months'} too ${pick > actual ? 'late' : 'early'}.`;
};

/** Keep the chosen month across years. Start halfway through the available months on a first pick. */
export function monthInYear(span: { first: number; last: number }, year: number, pick: number | null): number {
  const first = Math.max(span.first, year * 12), last = Math.min(span.last, year * 12 + 11);
  return pick === null ? middleMonth({ first, last }) : Math.min(last, Math.max(first, year * 12 + pick % 12));
}

type Props = {
  pool: Release[];
  /** Keys of releases Line up still asks to date today. The reveal never names one. */
  quiet?: ReadonlySet<string>;
  /** Null in the server HTML: the same boxes, empty, until the browser knows the day. */
  target: Release | null;
  title: string;
  /** The day's five, with this one outlined. */
  progress?: { marks: Array<BlockMark | null>; current: number };
  aside?: ReactNode;
  locked: number | null;
  /** True when the month was locked on this screen, so the reveal plays. */
  fresh: boolean;
  onLock: (month: number) => void;
  onward: { label: string; go: () => void };
  /** Focus the ruler when the round opens from the one before. */
  takeFocus: boolean;
};

export default function MonthRound({ pool, quiet, target, title, progress, aside, locked, fresh, onLock, onward, takeFocus }: Props) {
  const [value, setValue] = useState<number | null>(null);
  const [message, setMessage] = useState('');
  const span = timelineFor(pool);
  const firstYear = Math.floor(span.first / 12), lastYear = Math.floor(span.last / 12);
  const actual = target ? monthOf(target.date) : 0;
  const done = locked !== null;
  const score = done ? monthScore(Math.abs(locked - actual)) : 0;
  const points = useCountUp(score, fresh && done);
  const input = useRef<HTMLInputElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const stamp = useRef<HTMLDivElement>(null);
  const lockedAt = useRef(0);

  useEffect(() => { if (takeFocus) input.current?.focus({ preventScroll: true }); }, [takeFocus]);
  useEffect(() => {
    if (!fresh || locked === null) return;
    button.current?.focus({ preventScroll: true });
    button.current?.scrollIntoView({ block: 'nearest' });
    feel(placementMoment(score), stamp.current);
  }, [fresh, locked, score]);

  const choose = (month: number) => { if (!done) setValue(Math.min(span.last, Math.max(span.first, month))); };
  const step = (by: number) => choose((value ?? middleMonth(span)) + by);
  const lock = () => {
    if (value === null || done || !target) return;
    lockedAt.current = performance.now();
    setMessage(`Locked at ${monthName(value)}. ${target.name} came out in ${monthName(actual)}. ${missLine(value, actual)} ${formatScore(monthScore(Math.abs(value - actual)))} points.`);
    onLock(value);
  };

  const numbers = target ? releaseNumbers(target) : [];
  const context = done && target ? monthContext(pool, target, quiet) : null;
  const mates = done && target ? pool.filter((item) => item.lab === target.lab && item.key !== target.key).map((item) => monthOf(item.date)) : undefined;
  const pick = locked ?? value;

  return <div className="play-game is-month">
    <div className="play-month-main">
      <div className="play-round-head">
        <h2>{title}</h2>
        {progress ? <Blocks marks={progress.marks} current={progress.current} size="lg" /> : null}
        {aside}
      </div>

      <section className={`play-print${done ? ' is-revealed' : ''}`} style={target ? labStyle(target.name, target.lab) : undefined}>
        <div className="play-print-who">
          <h3>{target?.name ?? '\u00a0'}</h3>
          <p className="play-print-lab">{target?.lab ?? '\u00a0'}</p>
        </div>
        <dl className="play-print-numbers">
          {numbers.length ? numbers.map(([label, number]) => <div key={label}><dt>{label}</dt><dd>{number}</dd></div>)
            : target ? <div><dt>Price and speed</dt><dd className="is-missing">Not listed</dd></div>
            : <div><dt>{'\u00a0'}</dt><dd>{'\u00a0'}</dd></div>}
        </dl>
        <dl className="play-dates">
          <div className="is-pick"><dt>Your guess</dt><dd>{pick === null ? <span className="play-dates-empty">Pick a month</span> : shortMonth(pick)}</dd></div>
          <div className="is-answer"><dt>Came out</dt><dd><div ref={stamp} className={`play-stamp${done && fresh ? ' is-fresh' : ''}`}>
            {done ? shortMonth(actual) : <><span aria-hidden="true">?</span><span className="sr-only">hidden</span></>}
          </div></dd></div>
        </dl>
      </section>

      <Timeline span={span} value={pick} answer={done ? actual : null} mates={mates} draw={fresh} onPick={choose} onLock={lock} inputRef={input} />

      <div className="play-month-actions">
        {/* The row keeps its shape after the lock, so the way on appears exactly under the finger. */}
        <button type="button" className="play-step" aria-label="A month earlier" disabled={done || pick === span.first} onClick={() => step(-1)}>−</button>
        {done ? <button key="next" ref={button} type="button" className="eco-btn eco-btn-primary play-month-next" onClick={() => { if (performance.now() - lockedAt.current >= GUARD_MS) onward.go(); }}>{onward.label}</button>
          : <button key="lock" type="button" className="eco-btn eco-btn-primary play-lock" disabled={value === null} onClick={lock}>{value === null ? 'Lock it in' : `Lock in ${shortMonth(value)}`}</button>}
        <button type="button" className="play-step" aria-label="A month later" disabled={done || pick === span.last} onClick={() => step(1)}>+</button>
      </div>
    </div>
    <p className="sr-only" role="status" aria-live="polite">{message}</p>

    <div className="play-side">
      {done && context && target ? <section className={`play-reveal${fresh ? ' is-fresh' : ''}`} aria-label="Your score">
        <h3 className={`play-points is-${scoreTier(score)}`}><span className="play-num">{formatScore(Math.round(points))}</span> <em>{TIER_WORDS[scoreTier(score)]}</em></h3>
        <p className="play-month-verdict">{missLine(locked, actual)} It came out on {formatDay(target.date)}.</p>
        {context.before || context.after ? <p className="play-fact">
          <span className="play-lab-dot" style={labStyle(target.name, target.lab)} aria-hidden="true" />
          {[context.before, context.after].filter(Boolean).join('. ')}.
        </p> : null}
        {context.same.length ? <p className="play-fact">Also out in {monthName(actual)}: {context.same.map((item, index) => <span key={item.key}>
          {index ? ', ' : ''}<span className="play-lab-name" style={labStyle(item.name, item.lab)}>{item.name}</span>
        </span>)}.</p> : null}
        {target.path ? <p className="play-fact"><a href={target.path}>{target.name} page</a></p> : null}
      </section> : <>
        {lastYear > firstYear ? <div className="play-year-picks" role="group" aria-label="Choose a release year">
          {Array.from({ length: lastYear - firstYear + 1 }, (_, index) => {
            const year = firstYear + index;
            const month = monthInYear(span, year, pick);
            return <button key={year} type="button" aria-pressed={pick === month} aria-label={monthName(month)}
              onClick={() => choose(month)}>{year}</button>;
          })}
        </div> : null}
        <p className="play-month-help">Drag the line or use + and − to adjust the month.<span className="play-key-hint"> Press Enter to lock it in.</span> Within a month scores 1,000.</p>
      </>}
    </div>
  </div>;
}
