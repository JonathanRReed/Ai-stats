import { useCallback, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent } from 'react';
import { axisScale } from '../../lib/market-axis';
import { bestScores, fastestAtEachWait, LABEL_LINE, labKey, marketSearch, placeLabels, plotSizes, standing, type MarketKind, type MarketPoint, type MarketView, type PlacedLabel } from '../../lib/market-chart';
import { ANSWER_WAIT_LABEL } from '../../lib/compare-measures';
import { formatPoints } from '../../lib/format-utils';
import { drawn, takeOver } from '../../lib/kept-choice';
import { TOP_LEVELS } from '../../lib/levels';
import { isChoice } from '../../lib/max-reasoning-setting';
import { maxState, useLevelsOff } from '../../lib/use-max-reasoning';
import MaxReasoningButton from '../MaxReasoningButton';
import { cq, pct, round3, stepLength } from '../../lib/chart-responsive';

import '../../styles/compare-explorer.css';
import '../../styles/market.css';

const compactFmt = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });
const sigFmt = new Intl.NumberFormat('en-US', { maximumSignificantDigits: 3 });
const tickLabel = (value: number) => (value >= 1000 ? compactFmt.format(value) : sigFmt.format(value));

type Axis = { title: string; log: boolean; fact: string; format: (value: number) => string };
const AXES: Record<MarketKind, { label: string; x: Axis; y: Axis }> = {
  latency: {
    label: 'Wait for the answer against output speed',
    x: { title: `${ANSWER_WAIT_LABEL} (seconds)`, log: true, fact: ANSWER_WAIT_LABEL, format: (value) => (value < 1 ? `${Math.round(value * 1000)} ms` : `${sigFmt.format(value)} s`) },
    y: { title: 'Output speed (tokens/s)', log: true, fact: 'Tokens/s', format: formatPoints },
  },
  usage: {
    label: 'OpenRouter usage against AA Intelligence Index',
    x: { title: 'OpenRouter tokens in 7 days', log: true, fact: 'OpenRouter tokens', format: (value) => compactFmt.format(value) },
    y: { title: 'AA Intelligence Index', log: false, fact: 'AA Index', format: formatPoints },
  },
};
/** Every plot size each set of names is shown at. Keep in step with the container widths in market.css. */
const WIDE = plotSizes(702, 1000, 460), MID = plotSizes(522, 702, 340), NARROW = plotSizes(254, 534, 300);

type Entry = { point: MarketPoint; fx: number; fy: number; cx: string; cy: string; color: string | undefined };

/** Every model by two measures. Hover reads one, click or Enter pins it, a second click compares, and the key picks out a lab. */
export default function MarketScatter({ points: records, kind }: { points: MarketPoint[]; kind: MarketKind }) {
  const { label, x: xAxis, y: yAxis } = AXES[kind];
  const [hovered, setHovered] = useState<string | null>(null);
  const [pinnedId, setPinned] = useState<string | null>(null);
  const [comparisonId, setComparison] = useState<string | null>(null);
  const [focusId, setFocusId] = useState<string | null>(null);
  const [lab, setLab] = useState<string | null>(null);
  const plot = useRef<SVGSVGElement>(null);
  // One record for each current model, at the level Home shows for it. The Levels menu is not on this page, so only the
  // two levels "Max reasoning" stands for count here.
  const off = useLevelsOff();
  const models = useMemo(() => standing(records, [...off].filter((row) => TOP_LEVELS.has(row))), [records, off]);
  const [every, setEvery] = useState(false);
  const single = models.length > 0 && !every;
  const points = single ? models : records;
  /** Hundreds of latency records are one press away. Usage is counted for a whole model, so its other levels say nothing more. */
  const scoped = kind === 'latency' && models.length > 0;
  const hasMax = useMemo(() => records.some(({ model, level }) => model && level?.includes(' ')), [records]);

  const pin = useCallback((id: string | null) => { setPinned(id); setComparison(null); setHovered(null); }, []);
  const choose = (id: string) => {
    if (!pinned || pinned === id) pin(pinned ? null : id);
    else { setHovered(null); setComparison(comparison === id ? null : id); }
  };

  const key = useMemo(() => labKey(points, kind === 'usage' || single ? 1 : undefined), [points, kind, single]);
  const xScale = useMemo(() => axisScale(points.map((point) => point.x), xAxis.log), [points, xAxis]);
  const yScale = useMemo(() => axisScale(points.map((point) => point.y), yAxis.log), [points, yAxis]);
  const plotted = useMemo(() => {
    const colors = new Map(key.labs.map((item) => [item.lab, item.color]));
    return points.flatMap((point): Entry[] => {
      const fx = xScale.fraction(point.x), up = yScale.fraction(point.y);
      if (fx === null || up === null) return [];
      return [{ point, fx, fy: 1 - up, cx: pct(fx), cy: pct(1 - up), color: colors.get(point.provider) }];
    }).sort((a, b) => a.point.x - b.point.x || b.point.y - a.point.y);
  }, [points, key, xScale, yScale]);
  const byId = useMemo(() => new Map(plotted.map((entry) => [entry.point.id, entry])), [plotted]);
  /** A pinned model stays pinned when "Max reasoning" puts another of its levels in its place. */
  const current = (id: string | null) => {
    if (!id || byId.has(id)) return id;
    const was = records.find((point) => point.id === id);
    return points.find((point) => point.model === was?.model && point.provider === was?.provider)?.id ?? null;
  };
  const pinned = current(pinnedId), comparison = current(comparisonId);
  const shown = useMemo(() => (lab ? plotted.filter(({ point }) => point.provider === lab) : plotted), [plotted, lab]);

  // The address holds the lab and "All records", so a view can be shared. An unknown value is ignored.
  // The page holds the chart until then, so the default never shows first.
  const [restored, setRestored] = useState(false);
  useLayoutEffect(() => {
    takeOver(plot.current);
    const search = new URLSearchParams(location.search), asked = search.get('lab');
    const known = records.some((point) => point.provider === asked);
    if (known) setLab(asked);
    if (scoped && (search.get('records') === 'all' || (known && !records.some((point) => point.model && point.provider === asked)))) setEvery(true);
    setRestored(true);
  }, [records, scoped]);
  useLayoutEffect(() => { if (restored && isChoice(off)) drawn(plot.current); }, [restored, off]);
  const save = (next: MarketView) => {
    const url = new URL(location.href);
    url.search = marketSearch(url.search, { lab, every }, next);
    try { history.replaceState(history.state, '', url.pathname + url.search + url.hash); } catch { /* history unavailable */ }
  };
  const pickScope = (next: boolean) => {
    const known = next || models.some(({ provider }) => provider === lab) ? lab : null;
    setEvery(next);
    setLab(known);
    setFocusId(null);
    if (!next && pinned && !models.some(({ id }) => id === pinned)) pin(null);
    save({ lab: known, every: next });
  };
  const pickLab = (next: string | null) => {
    setLab(next);
    setFocusId(null);
    if (next && pinned && byId.get(pinned)?.point.provider !== next) pin(null);
    save({ lab: next, every });
  };

  const active = byId.get(pinned ?? hovered ?? '');
  const secondId = pinned ? (comparison ?? hovered) : null;
  const second = secondId && secondId !== pinned ? byId.get(secondId) : undefined;
  const tabId = focusId ?? (pinned && shown.some(({ point }) => point.id === pinned) ? pinned : shown[0]?.point.id);

  const options = useMemo(() => shown.map(({ point }) => point).sort((a, b) => a.label.localeCompare(b.label, 'en')), [shown]);
  const optionNodes = useMemo(() => options.map((point) => <option key={point.id} value={point.id}>{point.label}</option>), [options]);

  // The names worth printing: the fastest at each wait, then the best AA Index of each lab in the key.
  const marks = useMemo(() => {
    const at = (list: MarketPoint[]) => list.map((point) => byId.get(point.id)!);
    const inView = shown.map(({ point }) => point);
    const front = kind === 'latency' ? at(fastestAtEachWait(inView)) : [];
    // Usage has few enough models to name nearly all: first those no model beats on both use and score, then the most used.
    let top = -Infinity;
    const byUse = kind === 'usage' ? [...shown].sort((a, b) => b.point.x - a.point.x || b.point.y - a.point.y) : null;
    // Current models are few enough too: the fastest at each wait, then the highest scores.
    const byScore = single ? [...front, ...[...shown].sort((a, b) => b.point.index! - a.point.index!)] : null;
    const all = byUse ? [...byUse.filter(({ point }) => point.y > top && ((top = point.y), true)), ...byUse] : byScore;
    const best = all ? [] : at(bestScores(inView, lab ? [lab] : key.labs.map((item) => item.lab)));
    const line = front.flatMap((entry, i) => i ? [{ fx: entry.fx, fy: front[i - 1].fy }, entry] : [entry]);
    if (line.length) line.push({ fx: 1, fy: line[line.length - 1].fy });
    const names = (list: Entry[], sizes: typeof WIDE, most?: number) => placeLabels([...new Set(list)].map(({ point, fx, fy }) => ({ id: point.id, label: (single && point.model) || point.label, fx, fy })), sizes, { all: shown, line, most });
    // On a phone the best scores of a full chart sit deep among the others, so they are named once a lab is picked out.
    const narrowBest = lab ? best.slice(0, 4) : [];
    const few = all ?? [...front.slice(-3), ...narrowBest];
    return { front, best, line, wide: names(all ?? [...front, ...best], WIDE), mid: names(few, MID), narrow: names(few, NARROW, 12), narrowBest };
  }, [shown, byId, key, lab, kind, single]);
  const frontPath = marks.line.map(({ fx, fy }, i) => `${i ? 'L' : 'M'}${round3(fx * 100)} ${round3(fy * 100)}`).join('');

  const gridNodes = useMemo(() => {
    const decade = (value: number) => Math.abs(Math.log10(value) - Math.round(Math.log10(value))) < 1e-9;
    const sparse = (value: number) => xScale.ticks.length <= 6 || (xAxis.log && decade(value));
    return <g aria-hidden="true">
      {yScale.ticks.map((tick) => <g key={'y' + tick.value}><line className="plot-grid" x1="0" x2="100%" y1={pct(1 - tick.fraction)} y2={pct(1 - tick.fraction)} />
        <text className="plot-tick" x="0" dx="-8" y={pct(1 - tick.fraction)} dy="4" textAnchor="end">{tickLabel(tick.value)}</text></g>)}
      {xScale.ticks.map((tick) => <g key={'x' + tick.value}><line className="plot-grid market-grid-x" x1={pct(tick.fraction)} x2={pct(tick.fraction)} y1="0" y2="100%" />
        <text className={'plot-tick' + (sparse(tick.value) ? '' : ' market-tick-dense')} x={pct(tick.fraction)} y="100%" dy="18" textAnchor="middle">{tickLabel(tick.value)}</text></g>)}
      <line className="plot-axis" x1="0" x2="100%" y1="100%" y2="100%" />
    </g>;
  }, [xScale, yScale, xAxis]);

  /** The point under the pointer, or the nearest one a fingertip away. Points of a lab that is not picked out don't answer. */
  const nearest = (event: MouseEvent, reach: number): string | null => {
    const box = plot.current!.getBoundingClientRect();
    const x = event.clientX - box.left, y = event.clientY - box.top;
    let best: string | null = null;
    for (const entry of shown) {
      const distance = Math.hypot(entry.fx * box.width - x, entry.fy * box.height - y);
      if (distance <= reach) { best = entry.point.id; reach = distance; }
    }
    return best;
  };
  const hover = (event: PointerEvent) => { if (event.pointerType === 'mouse') setHovered(nearest(event, 16)); };
  const press = (event: MouseEvent) => { const id = nearest(event, 28); if (id) choose(id); else pin(null); };
  const move = (event: KeyboardEvent<SVGCircleElement>) => {
    const id = event.currentTarget.dataset.id!, at = shown.findIndex(({ point }) => point.id === id);
    if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); choose(id); return; }
    if (event.key === 'Escape') { pin(null); return; }
    const to = { ArrowRight: at + 1, ArrowDown: at + 1, ArrowLeft: at - 1, ArrowUp: at - 1, Home: 0, End: shown.length - 1 }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    const next = shown[Math.max(0, Math.min(shown.length - 1, to))].point.id;
    plot.current!.querySelector<SVGElement>(`[data-id="${CSS.escape(next)}"]`)?.focus();
  };

  // The read-out name sits right of its point, or left of it once the point is past 65% of the frame's width.
  // Both are drawn; CSS sizes the one that does not apply down to nothing.
  const pastLine = active ? `var(--ml) + ${cq(active.fx, 'w')} - 0.65 * (100cqw + var(--ml) + 20px)` : '';
  const names = (labels: PlacedLabel[], when: string) => <g className={when} aria-hidden="true">
    {/* The ground goes under every name first, so no line's ground cuts into the line above it. */}
    {['market-name market-ground', 'market-name'].flatMap((part) => labels.filter(({ id }) => id !== active?.point.id).flatMap(({ id, lines, dx, dy, anchor }) => lines.map((line, i) => <text key={`${part}-${id}-${i}`} className={part} x={byId.get(id)!.cx} y={byId.get(id)!.cy} dx={dx} dy={dy + i * LABEL_LINE} textAnchor={anchor}>{line}</text>)))}
  </g>;
  const otherPicked = key.others.some((item) => item.lab === lab);
  const others = key.others.reduce((sum, { count }) => sum + count, 0);

  return <div className="market-scatter compare-explorer">
    <div className="market-scatter-plot" data-chart-frame>
      {/* The points inside are the keyboard and screen reader route; this adds a wider reach for a pointer. */}
      <div className="market-canvas" data-chart-canvas onClick={press} onPointerMove={hover} onPointerLeave={() => setHovered(null)}>
        <svg className="market-frame-layer" aria-hidden="true">
          <text className="plot-label" x={8} y={14}>{yAxis.title}{yAxis.log ? ' · log scale' : ''}</text>
          <text className="plot-label market-x-title" textAnchor="middle">{xAxis.title}{xAxis.log ? ' · log scale' : ''}</text>
        </svg>
        <div className="market-plot-box" data-lab={lab ? '' : undefined} data-reading={active ? '' : undefined}>
          <svg className="market-plot-layer" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            <path className="market-front" d={frontPath} />
          </svg>
          <svg ref={plot} className="market-plot-layer" role="group" aria-label={`${label}. Arrow keys move between models, Enter pins one, Enter on another compares, Escape clears.`}>
            {gridNodes}
            {plotted.map(({ point, cx, cy, color }) => lab && point.provider !== lab
              ? <circle key={point.id} className="market-point" cx={cx} cy={cy} r="3.5" />
              : <circle key={point.id} className="market-point" cx={cx} cy={cy} r="4" style={color ? { fill: color } : undefined} data-on={color ? '' : undefined}
                role="button" tabIndex={tabId === point.id ? 0 : -1} data-id={point.id}
                aria-label={`${point.label}, ${point.provider}, ${xAxis.fact} ${xAxis.format(point.x)}, ${yAxis.fact} ${yAxis.format(point.y)}`}
                aria-pressed={pinned === point.id || comparison === point.id || undefined}
                onFocus={() => { setFocusId(point.id); setHovered(point.id); }} onBlur={() => setHovered(null)} onKeyDown={move} />)}
            <g aria-hidden="true">{marks.best.map(({ point, cx, cy }) => <circle key={point.id} className={marks.narrow.some(({ id }) => id === point.id) && marks.narrowBest.length ? 'market-best' : 'market-best market-wide'} cx={cx} cy={cy} r="7" />)}</g>
            {names(marks.wide, 'market-wide')}
            {names(marks.mid, 'market-mid')}
            {names(marks.narrow, 'market-narrow')}
            {active ? <g className="market-read" aria-hidden="true">
              <g className="point-guide">
                <line x1={active.cx} x2={active.cx} y1={active.cy} y2="100%" />
                <line x1="0" x2={active.cx} y1={active.cy} y2={active.cy} />
              </g>
              {second ? <line className="market-comparison-link" x1={active.cx} y1={active.cy} x2={second.cx} y2={second.cy} /> : null}
              {[active, second].map((entry) => entry && <circle key={entry.point.id} className={entry === second ? 'market-comparison-ring' : 'market-ring'} cx={entry.cx} cy={entry.cy} r="9" />)}
              <text className="point-label" x={active.cx} dx="14" y={active.cy} dy="-12" textAnchor="start" style={{ fontSize: stepLength(`-1 * (${pastLine})`, '12px', '0px') }}>{active.point.label}</text>
              <text className="point-label" x={active.cx} dx="-14" y={active.cy} dy="-12" textAnchor="end" style={{ fontSize: stepLength(pastLine, '12px', '0px') }}>{active.point.label}</text>
            </g> : null}
          </svg>
        </div>
      </div>
    </div>
    <aside className="market-panel">
      {hasMax ? <div className="market-max"><MaxReasoningButton pressed={maxState(off)} disabled={every} /></div> : null}
      {scoped ? <div className="scale-buttons" role="group" aria-label="Records shown">
        <button type="button" aria-pressed={single} onClick={() => pickScope(false)}>Current models <small>{models.length}</small></button>
        <button type="button" aria-pressed={every} onClick={() => pickScope(true)}>All records <small>{records.length}</small></button>
      </div> : null}
      <div className="market-key" role="group" aria-label="Labs">
        {key.labs.map((item) => <button key={item.lab} type="button" aria-pressed={lab === item.lab} onClick={() => pickLab(lab === item.lab ? null : item.lab)}>
          <i style={{ background: item.color }} aria-hidden="true" />{item.lab}<span>{item.count}</span></button>)}
        {key.others.length ? <label data-on={otherPicked ? '' : undefined}><i className="is-other" aria-hidden="true" />
          <select aria-label="Other labs" value={otherPicked ? lab! : ''} onChange={(event) => pickLab(event.target.value || null)}>
            <option value="">Other labs</option>
            {key.others.map((item) => <option key={item.lab} value={item.lab}>{item.lab} ({item.count})</option>)}
          </select><span>{others}</span></label> : null}
      </div>
      <ul className="market-legend">
        {single ? <li>Each at its best level{hasMax && maxState(off) === false ? ' below Max, if it has one' : ''}</li> : null}
        {marks.front.length ? <li><svg aria-hidden="true"><path className="market-front" d="M0 11H8V5H22" /></svg>Fastest at each wait</li> : null}
        {marks.best.length ? <li className={marks.narrowBest.length ? undefined : 'market-wide'}><svg aria-hidden="true"><circle className="market-best" cx="11" cy="8" r="6" /></svg>{lab ? 'Best' : 'Lab’s best'} AA Index plotted</li> : null}
      </ul>
      <select aria-label="Pinned model" value={pinned ?? ''} onChange={(event) => pin(event.target.value || null)}>
        <option value="">Pin a model</option>
        {optionNodes}
      </select>
      {pinned ? <select aria-label="Compare with" value={comparison ?? ''} onChange={(event) => setComparison(event.target.value || null)}>
        <option value="">Compare with</option>
        {options.filter((point) => point.id !== pinned).map((point) => <option key={point.id} value={point.id}>{point.label}</option>)}
      </select> : null}
      <div className="market-readout" aria-live="polite">
        {active ? <table>
          <thead><tr><td />{[active, second].map((entry) => entry && <th key={entry.point.id} scope="col">
            <a href={`/models/${entry.point.id}`}>{entry.point.label}</a><small>{entry.point.provider}</small></th>)}</tr></thead>
          <tbody>
            {[xAxis, yAxis].map((axis, i) => <tr key={axis.fact}><th scope="row">{axis.fact}</th>
              {[active, second].map((entry) => entry && <td key={entry.point.id}>{axis.format(i ? entry.point.y : entry.point.x)}</td>)}</tr>)}
            {kind === 'latency' ? <tr><th scope="row">AA Index</th>
              {[active, second].map((entry) => entry && <td key={entry.point.id}>{entry.point.index === null ? <span aria-label="not recorded">–</span> : formatPoints(entry.point.index)}</td>)}</tr> : null}
          </tbody>
        </table> : null}
      </div>
      {pinned ? <button type="button" onClick={() => pin(null)}>Clear</button> : null}
    </aside>
  </div>;
}
