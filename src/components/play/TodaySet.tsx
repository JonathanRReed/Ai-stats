import { useEffect, useRef, useState } from 'react';
import { dayDate, formatCountdown, MAX_GUESSES, msUntilNextUtcDay, puzzleNumber } from '../../lib/daily-game';
import { LINEUP_CARDS } from '../../lib/daily-lineup';
import { MONTH_ROUNDS } from '../../lib/daily-month';
import { HAND_COUNT } from '../../lib/budget-game';
import { archiveDays, DAILY_IDS, DAILY_NAMES, DAILY_SHORT, PAIR_COUNT, PLACE_ROUNDS, type DailyId, type DailyStatus } from '../../lib/daily-set';
import { daysToFreeze, FREEZE_MAX, type SetStreak } from '../../lib/daily-streak';
import Blocks from './Blocks';
import { CopyResult } from './ResultActions';
import { feel } from './juice';
import { formatShortDay } from './play-utils';

export type Mode = DailyId | 'endless';

/** Before a game is started: how long it is. */
const LENGTH: Record<DailyId, { text: string; steps: number }> = {
  pairs: { text: `${PAIR_COUNT} pairs`, steps: PAIR_COUNT },
  name: { text: `${MAX_GUESSES} guesses`, steps: MAX_GUESSES },
  place: { text: `${PLACE_ROUNDS} releases`, steps: PLACE_ROUNDS },
  month: { text: `${MONTH_ROUNDS} dates`, steps: MONTH_ROUNDS },
  lineup: { text: `${LINEUP_CARDS} cards`, steps: LINEUP_CARDS },
  budget: { text: `${HAND_COUNT} hands`, steps: HAND_COUNT },
};

function Countdown() {
  const [remaining, setRemaining] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setRemaining(msUntilNextUtcDay(new Date()));
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, []);
  return <>Next set <time>{remaining === null ? '--:--:--' : formatCountdown(remaining)}</time></>;
}

/** Said once, on the day the freeze was spent. */
const frozenLine = (days: number[]): string =>
  days.length === 1 ? `Freeze covered ${formatShortDay(dayDate(days[0]))}` : `${days.length} freezes used`;

type Props = {
  modes: Mode[];
  mode: Mode;
  onMode: (mode: Mode) => void;
  /** Null on the server and until mount. */
  today: number | null;
  /** The day on screen: today, or an earlier one from the archive. */
  day: number | null;
  onDay: (day: number) => void;
  statuses: Partial<Record<DailyId, DailyStatus>>;
  streak: SetStreak | null;
  endlessBest: number;
  share: string | null;
  /** A newer day has started while the page was open. */
  newDay: number | null;
  onLoadNewDay: () => void;
};

/** Today's dailies as one unit: where the set stands, and the way into each game. */
export default function TodaySet({ modes, mode, onMode, today, day, onDay, statuses, streak, endlessBest, share, newDay, onLoadNewDay }: Props) {
  const archive = today !== null && day !== today;
  const dailies = DAILY_IDS.filter((id) => modes.includes(id));
  const done = dailies.filter((id) => statuses[id]?.state === 'done').length;
  const allDone = done === dailies.length;
  const next = streak ? daysToFreeze(streak) : null;
  // The streak number answers the moment a day is counted, never on a plain page load.
  const count = useRef<HTMLElement>(null);
  const counted = useRef<number | null>(null);
  useEffect(() => {
    if (!streak) return;
    if (counted.current !== null && streak.current > counted.current) feel('medium', count.current);
    counted.current = streak.current;
  }, [streak]);

  // A no-break space holds the line's height until the day is known.
  const line = today === null ? '\u00a0'
    : archive ? 'Archive, no stats'
    : newDay !== null ? 'New puzzles are out'
    : allDone ? <Countdown />
    : streak?.frozen ? frozenLine(streak.frozen.days)
    : `${done} of ${dailies.length} done`;

  return <section className={`play-today${archive ? ' is-archive' : ''}`} aria-label={archive ? 'Archive puzzles' : 'Today’s puzzles'}>
    <div className="play-today-top">
      <h1>Play the model chart</h1>
      <div className="play-today-day">
        <p aria-hidden="true" className="play-day-name">
          {today === null || day === null ? 'Today' : `${archive ? formatShortDay(dayDate(day)) : 'Today'}, #${puzzleNumber(day)}`}<span>▾</span>
        </p>
        {/* The native picker covers both lines, so the whole block is one 44px target. */}
        <select aria-label="Puzzle day" value={day ?? ''} disabled={today === null} onChange={(event) => onDay(Number(event.target.value))}>
          {today === null ? <option value="">Today</option> : [today, ...archiveDays(today)].map((value) =>
            <option key={value} value={value}>{value === today ? 'Today' : `Archive: ${formatShortDay(dayDate(value))}`}, #{puzzleNumber(value)}</option>)}
        </select>
        <p className={`play-today-line${streak?.frozen && !archive && !allDone ? ' is-frozen' : ''}`}>{line}</p>
      </div>
      <div className="play-streak" title={next === null ? 'Both freezes held' : `Next freeze in ${next} ${next === 1 ? 'day' : 'days'}`}>
        <p><span>Streak</span><b ref={count} className={streak?.current ? 'is-on' : undefined}>{streak?.current ?? 0}</b><span className="play-streak-best">best {streak?.best ?? 0}</span></p>
        <p className="play-freezes">
          <span aria-hidden="true">Freezes</span>
          <span aria-hidden="true" className="play-freeze-slots">{Array.from({ length: FREEZE_MAX }, (_, index) => <i key={index} className={index < (streak?.freezes ?? 0) ? 'is-held' : undefined} />)}</span>
          <span className="sr-only">{streak?.freezes ?? 0} of {FREEZE_MAX} freezes held.{next === null ? '' : ` Next freeze in ${next} ${next === 1 ? 'day' : 'days'}.`}</span>
        </p>
      </div>
      <div className="play-today-act">
        {archive ? <button type="button" className="eco-btn eco-btn-secondary" onClick={() => onDay(today)}>Back to today</button>
          : newDay !== null ? <button type="button" className="eco-btn eco-btn-primary" onClick={onLoadNewDay}>Load #{puzzleNumber(newDay)}</button>
          : share ? <CopyResult result={share} label="Copy today" className={`eco-btn ${allDone ? 'eco-btn-primary' : 'eco-btn-secondary'}`} /> : null}
      </div>
    </div>

    <div className="play-modes" role="group" aria-label="Game">
      {modes.map((id) => {
        if (id === 'endless') {
          return <button key={id} type="button" className="is-endless" aria-pressed={mode === id} onClick={() => onMode(id)}>
            <span className="play-mode-name">Endless</span>
            <span className="play-mode-state">{endlessBest ? <><span className="is-word">Best </span><b>{endlessBest}</b></> : <><span className="is-word">No limit</span><span className="is-glyph" aria-hidden="true">∞</span></>}</span>
          </button>;
        }
        const status = statuses[id];
        const state = status?.state ?? 'new';
        // A finished game that never hit gets no tick.
        const lost = id === 'name' && state === 'done' && !status!.marks.includes('hit');
        return <button key={id} type="button" data-game={id} className={`is-${state}${lost ? ' is-lost' : ''}`} aria-pressed={mode === id} onClick={() => onMode(id)}>
          {/* A phone shows the short name; a screen reader always hears the whole one. */}
          <span className="play-mode-name"><span className="is-full">{DAILY_NAMES[id]}</span><span className="is-short" aria-hidden="true">{DAILY_SHORT[id]}</span></span>
          <span className="play-mode-state">
            {state === 'done' ? <>{lost ? null : <span aria-hidden="true">✓ </span>}<span className="sr-only">, done, </span>{status!.score}</> : state === 'playing' ? <><span className="sr-only">, in progress, </span>{status!.score}</> : LENGTH[id].text}
          </span>
          <Blocks marks={status?.marks ?? Array.from({ length: LENGTH[id].steps }, () => null)} />
        </button>;
      })}
    </div>
  </section>;
}
