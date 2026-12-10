import { useId, useMemo, useState, type KeyboardEvent, type MouseEvent } from 'react';
import { axisScale } from '../../lib/market-axis';
import { labFamilyColor } from '../../lib/family-color';

import '../../styles/compare-explorer.css';
import '../../styles/market.css';
import { cq, pct, stepLength } from '../../lib/chart-responsive';

export type MarketPoint = {
  id: string; label: string; family: string; provider: string; x: number; y: number;
  /** Model page on AI Stats. */
  path: string;
  sourceUrl: string; source: string;
  /** Label and preformatted value, in display order. */
  facts: [string, string][];
};

type Props = {
  points: MarketPoint[];
  xLabel: string; yLabel: string;
  logX: boolean; logY: boolean;
  label: string;
};

const tickLabel = (value: number) => value >= 1000
  ? new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 }).format(value)
  : new Intl.NumberFormat('en-US', { maximumSignificantDigits: 3 }).format(value);

/**
 * Scatter with an independent log or linear scale per axis. Hover previews, click or Enter pins, the panel links to the model page.
 * The frame and its margins come from market.css; points sit at percentages of the plot box, so the server drawing is final at any width.
 */
export default function MarketScatter({ points, xLabel, yLabel, logX, logY, label }: Props) {
  const maskId = useId() + 'guide';
  const [activeId, setActiveId] = useState<string | null>(null);
  const [pinned, setPinned] = useState<string | null>(null);
  const currentId = pinned ?? activeId;
  const active = points.find((point) => point.id === currentId) ?? null;

  const xScale = useMemo(() => axisScale(points.map((point) => point.x), logX), [points, logX]);
  const yScale = useMemo(() => axisScale(points.map((point) => point.y), logY), [points, logY]);
  const tx = (value: number) => xScale.fraction(value) ?? 0;
  const ty = (value: number) => 1 - (yScale.fraction(value) ?? 0);
  const drawn = points.filter((point) => xScale.fraction(point.x) !== null && yScale.fraction(point.y) !== null);
  // Sparse tick labels on narrow screens so they never collide; market.css hides the rest below 600px.
  const decade = (value: number) => Math.abs(Math.log10(value) - Math.round(Math.log10(value))) < 1e-9;
  const sparse = (value: number) => xScale.ticks.length <= 6 || (logX && decade(value));
  const families = useMemo(() => {
    const counts = new Map<string, number>();
    points.forEach((point) => counts.set(point.family, (counts.get(point.family) ?? 0) + 1));
    return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }, [points]);
  const providerOf = useMemo(() => new Map(points.map((point) => [point.family, point.provider])), [points]);

  // A tap that lands beside a dot picks the nearest one within reach; a tap on empty plot clears.
  const pickNearest = (event: MouseEvent<HTMLDivElement>) => {
    if ((event.target as Element).closest('.market-point')) return;
    const box = event.currentTarget.querySelector('.market-plot-layer')?.getBoundingClientRect();
    if (!box || !box.width || !box.height) return;
    const x = event.clientX - box.left, y = event.clientY - box.top;
    let best: string | null = null, reach = 28;
    for (const point of drawn) {
      const distance = Math.hypot(tx(point.x) * box.width - x, ty(point.y) * box.height - y);
      if (distance <= reach) { best = point.id; reach = distance; }
    }
    setPinned(best);
    if (!best) setActiveId(null);
  };
  const move = (event: KeyboardEvent<SVGGElement>, id: string) => {
    if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setPinned(pinned === id ? null : id); return; }
    if (event.key === 'Escape') { setPinned(null); setActiveId(null); return; }
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
    event.preventDefault();
    const nodes = [...event.currentTarget.ownerSVGElement!.querySelectorAll<SVGGElement>('.market-point')];
    nodes[Math.max(0, Math.min(nodes.length - 1, nodes.indexOf(event.currentTarget) + (event.key === 'ArrowRight' ? 1 : -1)))]?.focus();
  };

  // The name sits right of the point, or left of it once the point is past 65% of the frame's width.
  // Both are drawn; CSS sizes the one that does not apply down to nothing.
  const pastLine = active ? `var(--ml) + ${cq(tx(active.x), 'w')} - 0.65 * (100cqw + var(--ml) + 20px)` : '';

  return <div className="market-scatter compare-explorer">
    <div className="market-scatter-plot" data-chart-frame>
      <div className="market-canvas" data-chart-canvas onClick={pickNearest}>
        <svg className="market-frame-layer" aria-hidden="true">
          <text className="plot-label" x={8} y={14}>{yLabel}{logY ? ' · log scale' : ''}</text>
          <text className="plot-label market-x-title" textAnchor="middle">{xLabel}{logX ? ' · log scale' : ''}</text>
        </svg>
        <div className="market-plot-box">
          <svg className="market-plot-layer" role="group" aria-label={`${label}. Enter pins a point, arrow keys move between points.`} data-inspecting={active ? 'true' : undefined}>
            <title>{label}</title>
            {active ? <defs><mask id={maskId} maskUnits="userSpaceOnUse" x="-10%" y="-10%" width="120%" height="120%">
              <rect x="-10%" y="-10%" width="120%" height="120%" fill="white" /><circle cx={pct(tx(active.x))} cy={pct(ty(active.y))} r="8" fill="black" /></mask></defs> : null}
            {yScale.ticks.map((tick) => <g key={'y' + tick.value}><line className="plot-grid" x1="0" x2="100%" y1={pct(1 - tick.fraction)} y2={pct(1 - tick.fraction)} />
              <text className="plot-tick" x="0" dx="-8" y={pct(1 - tick.fraction)} dy="4" textAnchor="end">{tickLabel(tick.value)}</text></g>)}
            {xScale.ticks.map((tick) => <g key={'x' + tick.value}><line className="plot-grid market-grid-x" x1={pct(tick.fraction)} x2={pct(tick.fraction)} y1="0" y2="100%" />
              <text className={'plot-tick' + (sparse(tick.value) ? '' : ' market-tick-dense')} x={pct(tick.fraction)} y="100%" dy="18" textAnchor="middle">{tickLabel(tick.value)}</text></g>)}
            <line className="plot-axis" x1="0" x2="100%" y1="100%" y2="100%" />
            {active ? <g className="point-guide" aria-hidden="true" mask={`url(#${maskId})`}>
              <line x1={pct(tx(active.x))} x2={pct(tx(active.x))} y1={pct(ty(active.y))} y2="100%" />
              <line x1="0" x2={pct(tx(active.x))} y1={pct(ty(active.y))} y2={pct(ty(active.y))} />
            </g> : null}
            {drawn.map((point) => {
              const isActive = point.id === active?.id, cx = pct(tx(point.x)), cy = pct(ty(point.y));
              return <g key={point.id} className={'market-point' + (isActive ? ' is-active' : '')} role="button" tabIndex={0}
                aria-label={`${point.label}, ${point.provider}. ${point.facts.map(([name, value]) => `${name} ${value}`).join(', ')}`}
                aria-pressed={pinned === point.id}
                data-dim={active && !isActive ? 'true' : undefined}
                onPointerEnter={() => setActiveId(point.id)} onPointerLeave={() => setActiveId(null)}
                onFocus={() => setActiveId(point.id)} onBlur={() => setActiveId(null)}
                onClick={() => setPinned(pinned === point.id ? null : point.id)} onKeyDown={(event) => move(event, point.id)}>
                <circle cx={cx} cy={cy} r="10" fill="transparent" />
                <circle className="point-mark" cx={cx} cy={cy} r={isActive ? 6.5 : 4} fill={labFamilyColor(point.family, point.provider)} />
              </g>;
            })}
            {active ? <>
              <text className="point-label" x={pct(tx(active.x))} dx="12" y={pct(ty(active.y))} dy="-10" textAnchor="start" style={{ fontSize: stepLength(`-1 * (${pastLine})`, '12px', '0px') }}>{active.label}</text>
              <text className="point-label" x={pct(tx(active.x))} dx="-12" y={pct(ty(active.y))} dy="-10" textAnchor="end" style={{ fontSize: stepLength(pastLine, '12px', '0px') }}>{active.label}</text>
            </> : null}
          </svg>
        </div>
      </div>
    </div>
    <aside className="market-point-panel" aria-live="polite">
      {active ? <section aria-label="Selected point">
        <div className="market-point-head">
          <strong>{active.label}</strong>
          <div className="market-point-actions">
            <button type="button" aria-pressed={Boolean(pinned)} onClick={() => setPinned(pinned ? null : active.id)}>{pinned ? 'Unpin' : 'Pin'}</button>
            <button type="button" onClick={() => { setPinned(null); setActiveId(null); }}>Clear</button>
          </div>
        </div>
        <p className="market-point-lab"><i style={{ background: labFamilyColor(active.family, active.provider) }} aria-hidden="true" />{active.provider} · {active.family}</p>
        <dl>{active.facts.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>
        <p className="market-point-links">
          <a href={active.path}>Model page</a>
          <a href={active.sourceUrl} rel="noopener noreferrer">{active.source}</a>
        </p>
      </section> : <p className="market-point-hint">Hover or tap a point.</p>}
      <details className="market-family-key">
        <summary>Colour key ({families.length})</summary>
        <ul>{families.map(([family, count]) => <li key={family}><i style={{ background: labFamilyColor(family, providerOf.get(family)) }} aria-hidden="true" />{family} <span>{count}</span></li>)}</ul>
      </details>
    </aside>
  </div>;
}
