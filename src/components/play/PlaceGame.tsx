import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AXIS_LABELS, dailyPick, placeResultText, placementBlocks, placementError, pointsBefore, puzzleNumber, type GameCandidate, type GameData,
} from '../../lib/daily-game';
import { earlierFromLab } from '../../lib/play-hints';
import { practiceTarget } from '../../lib/practice-game';
import GameChart, { type ChartMark } from './GameChart';
import ResultActions from './ResultActions';
import { formatDay, formatIndex, formatMoney, pinnedAnswer, readJson, readStore, recalledAnswer, writeStore } from './play-utils';
import { shake, showRound, useCountUp } from './use-play';

type PlaceStats = { played: number; totalError: number; best: number | null; lastDay: number | null };
const isPlaceStats = (value: unknown): value is PlaceStats => Boolean(value) && typeof value === 'object' &&
  Number.isInteger((value as PlaceStats).played) && typeof (value as PlaceStats).totalError === 'number';
const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
type Practice = { number: number; target: GameCandidate };

function verdict(error: number): string {
  if (error <= 1) return 'Bullseye, within one point.';
  if (error <= 3) return 'Very close.';
  if (error <= 6) return 'In the right area.';
  if (error <= 10) return 'A fair way off.';
  return 'Way off. This one is a surprise.';
}

type TabProps = { data: GameData; day: number; url: string };

/** Today's release, then as many practice releases as the player wants. */
export default function PlaceGame({ data, day, url }: TabProps) {
  const pool = useMemo(() => data.candidates.filter((candidate) => data.placeable.includes(candidate.key)), [data]);
  const [practice, setPractice] = useState<Practice | null>(null);
  const recent = useRef<string[]>([]);
  const root = useRef<HTMLDivElement>(null);

  const another = () => {
    const today = readStore(`answer:place:${day}`) ?? dailyPick(pool, day, 'place')?.key ?? '';
    const target = practiceTarget(pool, Math.floor(Math.random() * 0x7fffffff), [today, ...recent.current]);
    if (!target) return;
    recent.current = [...recent.current, target.key].slice(-20);
    setPractice({ number: (practice?.number ?? 0) + 1, target });
    showRound(root.current);
  };

  return <div ref={root} className="play-anchor">
    <PlaceRound key={practice ? `practice-${practice.number}` : 'daily'} data={data} pool={pool} day={day} url={url} practice={practice}
      onAnother={another} onDaily={() => setPractice(null)} />
  </div>;
}

type RoundProps = TabProps & { pool: GameCandidate[]; practice: Practice | null; onAnother: () => void; onDaily: () => void };

function PlaceRound({ data, pool, day, url, practice, onAnother, onDaily }: RoundProps) {
  const byKey = useMemo(() => new Map(pool.map((candidate) => [candidate.key, candidate])), [pool]);
  const daily = practice === null;
  const target = useMemo(() => practice?.target ?? pinnedAnswer(`answer:place:${day}`, dailyPick(pool, day, 'place'), byKey), [practice, pool, day, byKey]);
  const earlier = useMemo(() => (target ? pointsBefore(data.points, target) : []), [data.points, target]);
  const saved = () => (daily ? readJson<number | null>(`place:${day}`, null, isNumber) : null);
  const [value, setValue] = useState<number | null>(saved);
  const [locked, setLocked] = useState<number | null>(saved);
  const [hinted, setHinted] = useState(() => daily && readStore(`hints:place:${day}`) === '1');
  const [fresh, setFresh] = useState(false);
  const [yMax, setYMax] = useState(70);
  const [message, setMessage] = useState('');
  const [stats, setStats] = useState<PlaceStats | null>(() => readJson<PlaceStats | null>('stats:place', null, isPlaceStats));
  const onScale = useCallback(({ yMax: max }: { yMax: number }) => setYMax(max), []);
  const result = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const counted = useCountUp(target?.index ?? 0, fresh, locked ?? 0);

  useEffect(() => {
    if (!fresh || locked === null || !target) return;
    heading.current?.focus({ preventScroll: true });
    if (placementError(locked, target.index) > 10) shake(result.current);
  }, [fresh, locked, target]);

  if (!target) return <p className="play-empty">No placement round today: too few models have a recorded release date.</p>;

  const axis = AXIS_LABELS[data.axis];
  const released = formatDay(target.release) ?? 'an unrecorded date';
  const error = locked === null ? null : placementError(locked, target.index);
  const mates = earlierFromLab(data.candidates, target);
  const lock = () => {
    if (value === null || locked !== null) return;
    setLocked(value);
    setFresh(true);
    const off = placementError(value, target.index);
    setMessage(`Locked at ${formatIndex(value)}. ${target.family} landed at ${formatIndex(target.index)}, ${off.toFixed(1)} points off. ${verdict(off)}`);
    if (!daily) return;
    writeStore(`place:${day}`, JSON.stringify(value));
    const previous = readJson<PlaceStats>('stats:place', { played: 0, totalError: 0, best: null, lastDay: null }, isPlaceStats);
    if (previous.lastDay === null || day > previous.lastDay) {
      const next = { played: previous.played + 1, totalError: previous.totalError + off, best: previous.best === null ? off : Math.min(previous.best, off), lastDay: day };
      writeStore('stats:place', JSON.stringify(next));
      setStats(next);
    }
  };
  const choose = (next: number) => { if (locked === null) setValue(Math.min(yMax, Math.max(0, Math.round(next * 10) / 10))); };
  const takeHint = () => {
    if (hinted || !mates.length) return;
    setHinted(true);
    if (daily) writeStore(`hints:place:${day}`, '1');
    setMessage(`Earlier ${target.provider} models: ${mates.slice(0, 3).map((item) => `${item.family} at ${formatIndex(item.index)}`).join(', ')}.`);
  };

  // The hint puts the lab's earlier releases on the chart; only the strongest few are named.
  const lab: ChartMark[] = hinted ? mates.map((item, index) => ({ id: item.key, x: item.cost, y: item.index, label: index < 2 ? `${item.family} ${formatIndex(item.index)}` : undefined, tone: 'known' })) : [];
  const marks: ChartMark[] = locked === null
    ? [...lab, ...(value === null ? [] : [{ id: 'pending', x: target.cost, y: value, label: `Your pick ${formatIndex(value)}`, tone: 'pending' as const }])]
    : [...lab, { id: 'pending', x: target.cost, y: locked, label: `Your pick ${formatIndex(locked)}`, tone: 'pending' },
      { id: 'answer', x: target.cost, y: target.index, label: `${target.family} ${formatIndex(target.index)}`, tone: 'answer', from: fresh ? { y: locked } : undefined }];
  const marked = new Set(hinted ? mates.map((item) => item.pointId) : []);
  const chartLabel = `${earlier.length} models released before ${released}, plotted by ${axis.short} and AA Intelligence Index. A dashed line marks ${target.family}'s ${axis.short}, ${formatMoney(target.cost)}.` +
    (locked === null ? '' : ` Your pick: Index ${formatIndex(locked)}. Actual: ${formatIndex(target.index)}.`);
  const yesterdayTarget = daily && day >= 1 ? recalledAnswer(`answer:place:${day - 1}`, dailyPick(pool, day - 1, 'place'), byKey) : null;

  return <div className="play-game is-place">
    <div className="play-stage">
      <GameChart domain={data.points} background={earlier.filter((point) => !marked.has(point.id))} marks={marks} axis={data.axis} indexVersion={data.indexVersion}
        label={chartLabel} guideX={target.cost} onPickY={locked === null ? choose : undefined} onScale={onScale}
        link={locked === null ? null : { x: target.cost, y1: locked, y2: target.index }} />
      <p className="play-chart-note">Grey dots are the {earlier.length} earlier releases, at today’s measurements.</p>
      {yesterdayTarget ? <p className="play-yesterday">Yesterday {yesterdayTarget.path ? <a href={yesterdayTarget.path}>{yesterdayTarget.family}</a> : <strong>{yesterdayTarget.family}</strong>} landed at {formatIndex(yesterdayTarget.index)}.</p> : null}
    </div>

    <div className="play-side">
      <div className="play-round-head">
        <h2>{daily ? `Daily release #${puzzleNumber(day)}` : `Practice release ${practice.number}`}</h2>
        {daily ? null : <button type="button" className="play-text-button" onClick={onDaily}>Back to today’s</button>}
      </div>
      <section className="play-brief">
        <h3>{target.family}</h3>
        <p>{target.provider}, released {released}, costs <strong className="play-num">{formatMoney(target.cost)}</strong> {axis.unit}. Where did it land on the Index?</p>
      </section>

      {locked === null ? <div className="play-place-controls">
        <label htmlFor="play-place-range">Your pick <strong className="play-num">{value === null ? 'not placed' : formatIndex(value)}</strong></label>
        <input id="play-place-range" type="range" min={0} max={yMax} step={0.5} value={value ?? Math.round(yMax / 2)}
          aria-valuetext={value === null ? 'Not placed yet' : `Index ${formatIndex(value)}`}
          onChange={(event) => choose(Number(event.target.value))}
          // A tap on the resting thumb changes nothing, but it is still a pick.
          onPointerUp={(event) => choose(Number(event.currentTarget.value))}
          onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); lock(); } }} />
        <p className="play-hint-text">Click the chart or drag. Enter locks it.</p>
        <div className="play-place-actions">
          <button type="button" className="eco-btn eco-btn-primary" disabled={value === null} onClick={lock}>Lock it in</button>
          {!mates.length ? null : hinted
            ? <span className="play-hint-done">{target.provider}’s earlier models are marked</span>
            : <button type="button" className="play-hint-button" onClick={takeHint}>Hint: mark {target.provider}’s earlier models</button>}
        </div>
      </div> : null}
      <p className="sr-only" role="status" aria-live="polite">{message}</p>

      {locked !== null && error !== null ? <section ref={result} className={`play-reveal${error <= 3 ? ' is-won' : ''}${fresh ? ' is-fresh' : ''}`} aria-labelledby="play-place-result">
        <p className="play-reveal-kicker">{verdict(error)}</p>
        <h3 id="play-place-result" ref={heading} tabIndex={-1}><span className="play-num">{error.toFixed(1)}</span> Index points off</h3>
        <dl className="play-readouts">
          <div><dt>Your pick</dt><dd>{formatIndex(locked)}</dd></div>
          <div><dt>Actual</dt><dd>{formatIndex(counted)}</dd></div>
          <div><dt>Accuracy</dt><dd className="play-blocks"><span className="sr-only">{placementBlocks(error)} of 5</span><span aria-hidden="true">{'■'.repeat(placementBlocks(error))}<span className="play-blocks-empty">{'□'.repeat(5 - placementBlocks(error))}</span></span></dd></div>
        </dl>
        <ResultActions result={daily ? placeResultText(puzzleNumber(day), error, url, hinted ? 1 : 0) : null} modelPath={target.path} modelName={target.family}>
          <button type="button" className="eco-btn eco-btn-primary" onClick={onAnother}>{daily ? 'Play another' : 'Next round'}</button>
        </ResultActions>
        {daily && stats && stats.played ? <dl className="play-stats-inline">
          <div><dt>Played</dt><dd>{stats.played}</dd></div>
          <div><dt>Average miss</dt><dd>{(stats.totalError / stats.played).toFixed(1)}</dd></div>
          {stats.best !== null ? <div><dt>Best</dt><dd>{stats.best.toFixed(1)}</dd></div> : null}
        </dl> : null}
      </section> : null}
    </div>
  </div>;
}
