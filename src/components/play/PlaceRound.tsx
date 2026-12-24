/** One release to place: the chart, the slider and what the pick scored. Both the daily five and practice use it. */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AXIS_LABELS, placementError, placementScore, pointsBefore, scoreTier, TIER_WORDS, type BlockMark, type GameCandidate, type GameData } from '../../lib/daily-game';
import { formatScore, placementMoment } from '../../lib/daily-set';
import { earlierFromLab } from '../../lib/play-hints';
import Blocks from './Blocks';
import FactLine from './FactLine';
import GameChart, { type ChartMark } from './GameChart';
import { formatDay, formatIndex, formatMoney, labStyle } from './play-utils';
import { feel } from './juice';
import { useCountUp } from './use-play';

/** A held or doubled Enter must not skip the reveal it just asked for. */
const GUARD_MS = 250;

/** The chart of one release: what was out before it, the pick, and where it landed. */
export function PlaceChart({ data, target, locked, value, hinted, fresh, others, onPick, onScale }: {
  data: GameData; target: GameCandidate; locked: number | null; value?: number | null; hinted?: boolean; fresh?: boolean;
  /** The day's other releases, once all five are placed: where each was put and where it landed. */
  others?: Array<{ target: GameCandidate; pick: number }>;
  onPick?: (value: number) => void; onScale?: (scale: { yMax: number }) => void;
}) {
  const earlier = useMemo(() => pointsBefore(data.points, target), [data.points, target]);
  const mates = useMemo(() => (hinted ? earlierFromLab(data.candidates, target) : []), [hinted, data.candidates, target]);
  const axis = AXIS_LABELS[data.axis];
  // The hint puts the lab's earlier releases on the chart; only the strongest few are named.
  const lab: ChartMark[] = mates.map((item, index) => ({ id: item.key, x: item.cost, y: item.index, label: index < 2 ? item.family : undefined, value: formatIndex(item.index), tone: 'known' }));
  const rest = (others ?? []).flatMap(({ target: model, pick }): ChartMark[] => [
    { id: `pick-${model.key}`, x: model.cost, y: pick, tone: 'ghost-pick' },
    { id: `ghost-${model.key}`, x: model.cost, y: model.index, tone: 'ghost-answer' },
  ]);
  const marks: ChartMark[] = locked === null
    ? [...lab, ...(value === null || value === undefined ? [] : [{ id: 'pending', x: target.cost, y: value, label: 'Your pick', value: formatIndex(value), tone: 'pending' as const }])]
    : [...rest, ...lab, { id: 'pending', x: target.cost, y: locked, label: 'Your pick', value: formatIndex(locked), tone: 'pending' },
      { id: 'answer', x: target.cost, y: target.index, label: target.family, value: formatIndex(target.index), tone: 'answer', from: fresh ? { y: locked } : undefined }];
  const marked = new Set(mates.map((item) => item.pointId));
  const label = `${earlier.length} models released before ${formatDay(target.release) ?? 'this one'}, plotted by ${axis.short} and AA Intelligence Index. A dashed line marks ${target.family}'s ${axis.short}, ${formatMoney(target.cost)}.` +
    (locked === null ? '' : ` Your pick: Index ${formatIndex(locked)}. Actual: ${formatIndex(target.index)}.`);
  return <GameChart domain={data.points} background={earlier.filter((point) => !marked.has(point.id))} marks={marks} axis={data.axis} indexVersion={data.indexVersion}
    label={label} guideX={target.cost} unknown={locked === null && (value === null || value === undefined) ? `${target.family} ?` : null} onPickY={onPick} onScale={onScale}
    links={locked === null ? undefined : [
      ...(others ?? []).map(({ target: model, pick }) => ({ x1: model.cost, y1: pick, x2: model.cost, y2: model.index, faint: true })),
      { x1: target.cost, y1: locked, x2: target.cost, y2: target.index, draw: fresh },
    ]} />;
}

type Props = {
  data: GameData;
  /** Null in the server HTML: the same boxes, empty, until the browser knows the day. */
  target: GameCandidate | null;
  title: string;
  /** The day's five, with this one outlined. */
  progress?: { marks: Array<BlockMark | null>; current: number };
  aside?: ReactNode;
  locked: number | null;
  hinted: boolean;
  /** True when the pick was made on this screen, so the reveal plays. */
  fresh: boolean;
  onLock: (value: number) => void;
  onHint: () => void;
  /** What moves on after the reveal. */
  onward: { label: string; go: () => void };
  /** Focus the slider when the round opens from the one before. */
  takeFocus: boolean;
};

export default function PlaceRound({ data, target, title, progress, aside, locked, hinted, fresh, onLock, onHint, onward, takeFocus }: Props) {
  const [value, setValue] = useState<number | null>(null);
  const [yMax, setYMax] = useState(70);
  const [message, setMessage] = useState('');
  const onScale = useCallback(({ yMax: max }: { yMax: number }) => setYMax(max), []);
  const reveal = useRef<HTMLElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const slider = useRef<HTMLInputElement>(null);
  const lockedAt = useRef(0);

  const error = locked === null || !target ? null : placementError(locked, target.index);
  const score = error === null ? 0 : placementScore(error);
  const actual = useCountUp(target?.index ?? 0, fresh && locked !== null, locked ?? 0);
  const points = useCountUp(score, fresh && locked !== null);
  const mates = target ? earlierFromLab(data.candidates, target) : [];
  const axis = AXIS_LABELS[data.axis];
  const released = formatDay(target?.release ?? null) ?? 'an unrecorded date';

  useEffect(() => { if (takeFocus) slider.current?.focus({ preventScroll: true }); }, [takeFocus]);
  useEffect(() => {
    if (!fresh || locked === null) return;
    button.current?.focus({ preventScroll: true });
    // The reveal is below the chart on a phone; bring its button into view.
    button.current?.scrollIntoView({ block: 'nearest' });
    feel(placementMoment(score), reveal.current?.querySelector('h3'));
  }, [fresh, locked, score]);

  // Picks move in the smallest unit the answers come in, so an exact hit is always possible.
  const unit = data.candidates.every((item) => Number.isInteger(item.index)) ? 1 : 0.1;
  const nudge = unit === 1 ? 1 : 0.5;
  const choose = (next: number) => { if (locked === null) setValue(Math.min(yMax, Math.max(0, unit === 1 ? Math.round(next) : Math.round(next * 10) / 10))); };
  const lock = () => {
    if (value === null || locked !== null || !target) return;
    lockedAt.current = performance.now();
    const off = placementError(value, target.index);
    setMessage(`Locked at ${formatIndex(value)}. ${target.family} landed at ${formatIndex(target.index)}, ${formatIndex(off)} ${off === 1 ? 'point' : 'points'} off. ${formatScore(placementScore(off))} points.`);
    onLock(value);
  };
  const takeHint = () => {
    if (hinted || !mates.length || !target) return;
    onHint();
    setMessage(`Earlier ${target.provider} models: ${mates.slice(0, 3).map((item) => `${item.family} at ${formatIndex(item.index)}`).join(', ')}.`);
  };

  return <div className="play-game is-place">
    <div className="play-stage">
      {target ? <PlaceChart data={data} target={target} locked={locked} value={value} hinted={hinted} fresh={fresh} onPick={locked === null ? choose : undefined} onScale={onScale} />
        : <GameChart domain={data.points} background={[]} marks={[]} axis={data.axis} indexVersion={data.indexVersion} label="Today’s release is loading." />}
      <p className="play-chart-note">Gray dots are earlier releases, at today’s measurements.</p>
    </div>

    <div className="play-side">
      <div className="play-round-head">
        <h2>{title}</h2>
        {progress ? <Blocks marks={progress.marks} current={progress.current} size="lg" /> : null}
        {aside}
      </div>
      <section className={`play-brief${locked !== null ? ' is-revealed' : ''}`} style={target ? labStyle(target.family, target.provider) : undefined}>
        <h3>{target?.family ?? '\u00a0'}</h3>
        <p>{target ? <>{target.provider}, released {released}, costs <strong className="play-num">{formatMoney(target.cost)}</strong> {axis.unit}.</> : <>{'\u00a0'}<br /></>} Where did it land on the Index?</p>
      </section>

      {locked === null ? <div className="play-place-controls">
        <label htmlFor="play-place-range">Your pick <strong className={`play-num${value === null ? ' play-unknown' : ''}`}>{value === null ? <><span aria-hidden="true">?</span><span className="sr-only">not placed</span></> : formatIndex(value)}</strong></label>
        <div className="play-slider">
        <button type="button" aria-label={unit === 1 ? 'A point lower' : 'Half a point lower'} disabled={value === 0} onClick={() => choose((value ?? Math.round(yMax / 2)) - nudge)}>−</button>
        <input ref={slider} id="play-place-range" type="range" min={0} max={yMax} step={unit} value={value ?? Math.round(yMax / 2)}
          aria-valuetext={value === null ? 'Not placed yet' : `Index ${formatIndex(value)}`}
          onChange={(event) => choose(Number(event.target.value))}
          // A tap on the resting thumb changes nothing, but it is still a pick.
          onPointerUp={(event) => choose(Number(event.currentTarget.value))}
          onKeyDown={(event) => { if (event.key === 'Enter' && !event.repeat) { event.preventDefault(); lock(); } }} />
        <button type="button" aria-label={unit === 1 ? 'A point higher' : 'Half a point higher'} disabled={value === yMax} onClick={() => choose((value ?? Math.round(yMax / 2)) + nudge)}>+</button>
        </div>
        <p className="play-hint-text">Drag on the chart or the slider.<span className="play-key-hint"> Enter locks it.</span></p>
        <div className="play-place-actions">
          <button type="button" className="eco-btn eco-btn-primary play-lock" disabled={value === null} onClick={lock}>{value === null ? 'Lock it in' : `Lock in ${formatIndex(value)}`}</button>
          {!mates.length || !target ? null : hinted
            ? <div className="play-benchmarks" role="group" aria-label={`Set your pick to an earlier ${target.provider} Index`}>
              {mates.slice(0, 3).map((model) => <button type="button" key={model.key}
                aria-pressed={value === Number(formatIndex(model.index))} onClick={() => choose(model.index)}>
                {model.family}<strong className="play-num">{formatIndex(model.index)}</strong>
              </button>)}
            </div>
            : <button type="button" className="play-hint-button" onClick={takeHint}>Hint: mark {target.provider}’s models</button>}
        </div>
      </div> : null}
      <p className="sr-only" role="status" aria-live="polite">{message}</p>

      {locked !== null && error !== null && target ? <section ref={reveal} className={`play-reveal${scoreTier(score) !== 'far' ? ' is-won' : ''}${fresh ? ' is-fresh' : ''}`} aria-label="Your score">
        <h3 className={`play-points is-${scoreTier(score)}`}><span className="play-num">{formatScore(Math.round(points))}</span> <em>{TIER_WORDS[scoreTier(score)]}</em></h3>
        <dl className="play-readouts">
          <div><dt>Your pick</dt><dd>{formatIndex(locked)}</dd></div>
          <div><dt>Actual</dt><dd>{formatIndex(actual)}</dd></div>
          <div><dt>{error === 0 ? 'Off by' : locked > target.index ? 'Too high' : 'Too low'}</dt><dd>{formatIndex(error)}</dd></div>
        </dl>
        <div className="play-result-actions">
          <button ref={button} type="button" className="eco-btn eco-btn-primary" onClick={() => { if (performance.now() - lockedAt.current >= GUARD_MS) onward.go(); }}>{onward.label}</button>
        </div>
        <FactLine data={data} model={target} />
      </section> : null}
    </div>
  </div>;
}
