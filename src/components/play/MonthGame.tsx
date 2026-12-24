import { useEffect, useMemo, useRef, useState } from 'react';
import { dealFor, releasePool } from '../../lib/daily-deals';
import { PLACE_MAX, puzzleNumber, type GameData } from '../../lib/daily-game';
import { monthOf, monthScore, shortMonth, timelineFor, type Release } from '../../lib/daily-month';
import {
  dailyResultText, emptyPlaceStats, formatScore, isPlaceStats, monthStatus, recordPlaceDay, totalMoment, totalScore, type MonthPlay, type PlaceStats,
} from '../../lib/daily-set';
import { practiceTarget } from '../../lib/practice-game';
import Blocks from './Blocks';
import MonthRound from './MonthRound';
import ResultActions, { type NextDaily, type SetEnd } from './ResultActions';
import { Pins, Years } from './Timeline';
import { loadMonth } from './day-state';
import { announceStore, daySlot, labStyle, readDay, readJson, writeStore } from './play-utils';
import { feel } from './juice';
import { dailyPicture } from './share-picture';
import { prefersReducedMotion, REVEAL_MS, showRound, useCountUp } from './use-play';

type Practice = { number: number; target: Release; pick: number | null };
type Props = { data: GameData; day: number; archive: boolean; url: string; next: NextDaily; end: SetEnd };

/** The day's total, counted up once when the fifth date is behind you. */
function Total({ score, fresh }: { score: number; fresh: boolean }) {
  const shown = useCountUp(score, fresh);
  return <span className="play-num">{formatScore(Math.round(shown))}</span>;
}

/** Five releases to date a day, then as many practice ones as the player wants. */
export default function MonthGame({ data, day, archive, url, next, end }: Props) {
  const pool = releasePool(data);
  const byKey = useMemo(() => new Map(pool.map((item) => [item.key, item])), [pool]);
  const span = useMemo(() => timelineFor(pool), [pool]);
  const quiet = useMemo(() => new Set(dealFor(data, day).lineup), [data, day]);
  // This component only renders in the browser once the day is known, so storage is safe to read here.
  const [play, setPlay] = useState<MonthPlay>(() => loadMonth(data, day, archive));
  /** The release whose date is on screen, until the player moves on. */
  const [showing, setShowing] = useState<number | null>(null);
  const [practice, setPractice] = useState<Practice | null>(null);
  const [stats, setStats] = useState<PlaceStats | null>(() => readJson<PlaceStats | null>('stats:month', null, isPlaceStats));
  /** The best day before this one, so "New best" means beating it. */
  const [bestBefore] = useState(() => stats?.bestTotal ?? 0);
  const [moved, setMoved] = useState(false);
  const [finishedHere, setFinishedHere] = useState(false);
  const finishedNow = useRef(false);
  const recent = useRef<string[]>([]);
  const root = useRef<HTMLDivElement>(null);
  const total = useRef<HTMLHeadingElement>(null);

  const index = showing ?? play.picks.length;
  const done = index >= play.keys.length;

  // Pins the day's five for this browser, so a rebuild cannot swap a release mid-game.
  const [dealt] = useState(play);
  useEffect(() => {
    if (readDay('month', day, archive) === null) writeStore(daySlot('month', day, archive), JSON.stringify(dealt), false);
  }, [day, archive, dealt]);

  const lock = (month: number) => {
    const step = play.picks.length;
    const target = byKey.get(play.keys[step])!;
    const scored = monthScore(Math.abs(month - monthOf(target.date)));
    const nextPlay: MonthPlay = { ...play, picks: [...play.picks, month], scores: [...play.scores, scored] };
    writeStore(daySlot('month', day, archive), JSON.stringify(nextPlay), false);
    setPlay(nextPlay);
    setShowing(step);
    if (nextPlay.picks.length >= nextPlay.keys.length && !archive) {
      const misses = nextPlay.picks.map((pick, position) => Math.abs(pick - monthOf(byKey.get(nextPlay.keys[position])?.date ?? target.date)));
      const record = recordPlaceDay(readJson('stats:month', emptyPlaceStats(), isPlaceStats), day, misses, totalScore(nextPlay.scores));
      writeStore('stats:month', JSON.stringify(record), false);
      setStats(record);
    }
    // The squares turn once the number has landed.
    window.setTimeout(announceStore, prefersReducedMotion() ? 0 : REVEAL_MS);
  };
  const moveOn = () => {
    finishedNow.current = (showing ?? -1) + 1 >= play.keys.length;
    if (finishedNow.current) setFinishedHere(true);
    setShowing(null);
    setMoved(true);
    showRound(root.current);
  };
  useEffect(() => {
    if (!done || !finishedNow.current) return;
    finishedNow.current = false;
    total.current?.focus({ preventScroll: true });
    feel(totalMoment(totalScore(play.scores), PLACE_MAX * play.keys.length), total.current);
  }, [done, play]);

  const another = () => {
    const target = practiceTarget(pool, Math.floor(Math.random() * 0x7fffffff), [...play.keys, ...recent.current]);
    if (!target) return;
    recent.current = [...recent.current, target.key].slice(-20);
    setPractice({ number: (practice?.number ?? 0) + 1, target, pick: null });
    setMoved(true);
    showRound(root.current);
  };

  if (!play.keys.length) return <p className="play-empty">No dates to guess: too few releases have a recorded date.</p>;

  if (practice) {
    return <div ref={root} className="play-anchor">
      <MonthRound key={`practice-${practice.number}`} pool={pool} quiet={quiet} target={practice.target} title={`Practice date ${practice.number}`}
        aside={<button type="button" className="play-text-button" onClick={() => setPractice(null)}>Back to the daily</button>}
        locked={practice.pick} fresh={practice.pick !== null} takeFocus={moved}
        onLock={(month) => setPractice({ ...practice, pick: month })} onward={{ label: 'Next round', go: another }} />
    </div>;
  }

  const target = done ? null : byKey.get(play.keys[index]);
  if (target) {
    return <div ref={root} className="play-anchor">
      <MonthRound key={`${day}-${index}`} pool={pool} quiet={quiet} target={target} title={`${archive ? 'Archive date' : 'Date'} ${index + 1} of ${play.keys.length}`}
        progress={{ marks: monthStatus({ ...play, scores: showing === null ? play.scores : play.scores.slice(0, showing + 1) }).marks, current: index }}
        locked={showing === null ? null : play.picks[showing]} fresh={showing !== null} takeFocus={moved}
        onLock={lock} onward={{ label: index + 1 >= play.keys.length ? 'See your total' : 'Next release', go: moveOn }} />
    </div>;
  }

  const status = monthStatus(play);
  const sum = totalScore(play.scores);
  const max = PLACE_MAX * play.keys.length;
  const newBest = !archive && bestBefore > 0 && sum > bestBefore;
  // A release that has left the data since keeps its score but has nothing to draw.
  const rows = play.keys.map((key, position) => ({ release: byKey.get(key), position })).filter((row): row is { release: Release; position: number } => Boolean(row.release));
  return <div ref={root} className="play-anchor">
    <div className="play-game is-month is-total">
      <div className="play-month-main">
        <ol className="play-lanes" aria-label="Your five releases">
          {rows.map(({ release, position }) => <li key={release.key} style={labStyle(release.name, release.lab)}>
            <p className="play-lane-head">
              <Blocks marks={[status.marks[position]]} />
              {release.path ? <a className="play-lab-name" href={release.path}>{release.name}</a> : <span className="play-lab-name">{release.name}</span>}
              <b>{formatScore(play.scores[position])}</b>
            </p>
            <div className="play-lane" aria-hidden="true"><Pins span={span} pick={play.picks[position]} answer={monthOf(release.date)} /></div>
            <p className="play-lane-note">You said {shortMonth(play.picks[position])}. It came out in {shortMonth(monthOf(release.date))}.</p>
          </li>)}
        </ol>
        <Years span={span} />
      </div>
      <div className="play-side">
        <div className="play-round-head">
          <h2 className="play-game-name" data-game="month">{archive ? 'Archive dates' : `Dates #${puzzleNumber(day)}`}</h2>
          <Blocks marks={status.marks} size="lg" />
        </div>
        <section className="play-brief">
          <h3 ref={total} tabIndex={-1} className={`play-total${sum >= max ? ' is-perfect' : ''}`}><Total score={sum} fresh={finishedHere} /> <small>of {formatScore(max)}</small></h3>
          {newBest ? <p className="play-new-best">New best day</p> : null}
          {end ? <p className="play-set-line">{end.line}</p> : null}
        </section>
        <ResultActions result={archive ? null : dailyResultText('month', day, status, url)} picture={archive ? null : dailyPicture('month', day, status, play.scores.map((score) => score / PLACE_MAX))} next={next} end={end}>
          <button type="button" className={`eco-btn ${next || end?.share ? 'eco-btn-secondary' : 'eco-btn-primary'}`} onClick={another}>Practice</button>
        </ResultActions>
        {!archive && stats && stats.played ? <dl className="play-stats-inline">
          <div><dt>Dates guessed</dt><dd>{stats.played}</dd></div>
          <div><dt>Average miss</dt><dd>{(stats.totalError / stats.played).toFixed(1)} months</dd></div>
          {stats.bestTotal ? <div><dt>Best day</dt><dd>{formatScore(stats.bestTotal)}</dd></div> : null}
        </dl> : null}
      </div>
    </div>
  </div>;
}
