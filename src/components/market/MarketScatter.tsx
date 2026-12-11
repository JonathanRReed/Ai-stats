import { useMemo, useState, type KeyboardEvent, type MouseEvent } from 'react';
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

const compactFmt = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });
const sigFmt = new Intl.NumberFormat('en-US', { maximumSignificantDigits: 3 });
const tickLabel = (value: number) => (value >= 1000 ? compactFmt.format(value) : sigFmt.format(value));

/**
 * Scatter with an independent log or linear scale per axis. Hover previews, click or Enter pins, the panel links to the model page.
 * The frame and its margins come from market.css; points sit at percentages of the plot box, so the server drawing is final at any width.
 */
export default function MarketScatter({ points, xLabel, yLabel, logX, logY, label }: Props) {
  const [activeId, setActiveId] = useState<string | null>(null);
  const [pinned, setPinned] = useState<string | null>(null);
  const [comparison, setComparison] = useState<string | null>(null);
  const [focusId, setFocusId] = useState<string | null>(null);
  const pin = (id: string | null) => {
    setPinned(id);
    setComparison(null);
    setActiveId(null);
  };
  const choose = (id: string) => {
    if (!pinned || pinned === id) pin(pinned ? null : id);
    else { setActiveId(null); setComparison(comparison === id ? null : id); }
  };

  const xScale = useMemo(() => axisScale(points.map((point) => point.x), logX), [points, logX]);
  const yScale = useMemo(() => axisScale(points.map((point) => point.y), logY), [points, logY]);
  const plotted = useMemo(() => {
    const out: Array<{ point: MarketPoint; fx: number; fy: number; cx: string; cy: string; color: string; ariaLabel: string }> = [];
    for (const point of points) {
      const fx = xScale.fraction(point.x);
      const fyRaw = yScale.fraction(point.y);
      if (fx === null || fyRaw === null) continue;
      const fy = 1 - fyRaw;
      out.push({
        point, fx, fy, cx: pct(fx), cy: pct(fy),
        color: labFamilyColor(point.family, point.provider),
        ariaLabel: `${point.label}, ${point.provider}. ${point.facts.map(([name, value]) => `${name} ${value}`).join(', ')}`,
      });
    }
    return out;
  }, [points, xScale, yScale]);
  const byId = useMemo(() => new Map(plotted.map((entry) => [entry.point.id, entry])), [plotted]);
  const activeEntry = byId.get(pinned ?? activeId ?? '');
  const active = activeEntry?.point;
  const secondId = pinned ? (comparison ?? activeId) : null;
  const secondEntry = pinned && secondId && secondId !== pinned ? byId.get(secondId) : undefined;
  const second = secondEntry?.point;
  const options = useMemo(() => [...plotted].map((entry) => entry.point).sort((a, b) => a.label.localeCompare(b.label, 'en')), [plotted]);
  const pinOptions = useMemo(() => options.map(point => <option key={point.id} value={point.id}>{point.label}</option>), [options]);
  const compareOptions = useMemo(() => pinned ? options.filter(point => point.id !== pinned).map(point => <option key={point.id} value={point.id}>{point.label}</option>) : null, [options, pinned]);
  const tabId = focusId ?? pinned ?? plotted[0]?.point.id;
  // Sparse tick labels on narrow screens so they never collide; market.css hides the rest below 600px.
  const gridNodes = useMemo(() => {
    const decade = (value: number) => Math.abs(Math.log10(value) - Math.round(Math.log10(value))) < 1e-9;
    const sparse = (value: number) => xScale.ticks.length <= 6 || (logX && decade(value));
    return <>
      {yScale.ticks.map((tick) => <g key={'y' + tick.value}><line className="plot-grid" x1="0" x2="100%" y1={pct(1 - tick.fraction)} y2={pct(1 - tick.fraction)} />
        <text className="plot-tick" x="0" dx="-8" y={pct(1 - tick.fraction)} dy="4" textAnchor="end">{tickLabel(tick.value)}</text></g>)}
      {xScale.ticks.map((tick) => <g key={'x' + tick.value}><line className="plot-grid market-grid-x" x1={pct(tick.fraction)} x2={pct(tick.fraction)} y1="0" y2="100%" />
        <text className={'plot-tick' + (sparse(tick.value) ? '' : ' market-tick-dense')} x={pct(tick.fraction)} y="100%" dy="18" textAnchor="middle">{tickLabel(tick.value)}</text></g>)}
      <line className="plot-axis" x1="0" x2="100%" y1="100%" y2="100%" />
    </>;
  }, [xScale, yScale, logX]);
  const families = useMemo(() => {
    const counts = new Map<string, number>();
    points.forEach((point) => counts.set(point.family, (counts.get(point.family) ?? 0) + 1));
    return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }, [points]);
  const providerOf = useMemo(() => new Map(points.map((point) => [point.family, point.provider])), [points]);
  const familyKeyItems = useMemo(() => families.map(([family, count]) => <li key={family}><i style={{ background: labFamilyColor(family, providerOf.get(family)) }} aria-hidden="true" />{family} <span>{count}</span></li>), [families, providerOf]);

  // A tap that lands beside a dot picks the nearest one within reach; a tap on empty plot clears.
  const pickNearest = (event: MouseEvent<HTMLDivElement>) => {
    if ((event.target as Element).closest('.market-point')) return;
    const box = event.currentTarget.querySelector('.market-plot-layer')?.getBoundingClientRect();
    if (!box || !box.width || !box.height) return;
    const x = event.clientX - box.left, y = event.clientY - box.top;
    let best: string | null = null, reach = 28;
    for (const entry of plotted) {
      const distance = Math.hypot(entry.fx * box.width - x, entry.fy * box.height - y);
      if (distance <= reach) { best = entry.point.id; reach = distance; }
    }
    if (best) choose(best); else pin(null);
  };
  const move = (event: KeyboardEvent<SVGGElement>, id: string) => {
    if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); choose(id); return; }
    if (event.key === 'Escape') { pin(null); return; }
    if (!['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const nodes = [...event.currentTarget.ownerSVGElement!.querySelectorAll<SVGGElement>('.market-point')];
    if (event.key === 'Home') return nodes[0]?.focus();
    if (event.key === 'End') return nodes.at(-1)?.focus();
    nodes[Math.max(0, Math.min(nodes.length - 1, nodes.indexOf(event.currentTarget) + (event.key === 'ArrowRight' ? 1 : -1)))]?.focus();
  };

  // The name sits right of the point, or left of it once the point is past 65% of the frame's width.
  // Both are drawn; CSS sizes the one that does not apply down to nothing.
  const pastLine = activeEntry ? `var(--ml) + ${cq(activeEntry.fx, 'w')} - 0.65 * (100cqw + var(--ml) + 20px)` : '';

  return <div className="market-scatter compare-explorer">
    <div className="market-scatter-plot" data-chart-frame>
      <div className="market-canvas" data-chart-canvas onClick={pickNearest}>
        <svg className="market-frame-layer" aria-hidden="true">
          <text className="plot-label" x={8} y={14}>{yLabel}{logY ? ' · log scale' : ''}</text>
          <text className="plot-label market-x-title" textAnchor="middle">{xLabel}{logX ? ' · log scale' : ''}</text>
        </svg>
        <div className="market-plot-box">
          <svg className="market-plot-layer" role="group" aria-label={`${label}. Arrow keys move between points. Enter pins the first model and compares a second. Escape clears both.`} data-inspecting={active ? 'true' : undefined}>
            <title>{label}</title>
            {gridNodes}
            {activeEntry ? <g className="point-guide" aria-hidden="true">
              <line x1={activeEntry.cx} x2={activeEntry.cx} y1={activeEntry.cy} y2="100%" />
              <line x1="0" x2={activeEntry.cx} y1={activeEntry.cy} y2={activeEntry.cy} />
            </g> : null}
            {activeEntry && secondEntry && <line className="market-comparison-link" aria-hidden="true"
              x1={activeEntry.cx} y1={activeEntry.cy} x2={secondEntry.cx} y2={secondEntry.cy} />}
            {plotted.map(({ point, cx, cy, color, ariaLabel }) => {
              const isActive = point.id === active?.id || point.id === second?.id;
              return <g key={point.id} className={'market-point' + (isActive ? ' is-active' : '')} role="button" tabIndex={tabId === point.id ? 0 : -1}
                aria-label={ariaLabel}
                aria-pressed={pinned === point.id || comparison === point.id}
                data-dim={active && !isActive ? 'true' : undefined}
                onPointerEnter={() => setActiveId(point.id)} onPointerLeave={() => setActiveId(null)}
                onFocus={() => { setFocusId(point.id); setActiveId(point.id); }} onBlur={() => setActiveId(null)}
                onClick={() => choose(point.id)} onKeyDown={(event) => move(event, point.id)}>
                <circle cx={cx} cy={cy} r="10" fill="transparent" />
                {point.id === second?.id && <circle cx={cx} cy={cy} r="10" className="market-comparison-ring" />}
                <circle className="point-mark" cx={cx} cy={cy} r={isActive ? 6.5 : 4} fill={color} />
              </g>;
            })}
            {activeEntry ? <>
              <text className="point-label" x={activeEntry.cx} dx="12" y={activeEntry.cy} dy="-10" textAnchor="start" style={{ fontSize: stepLength(`-1 * (${pastLine})`, '12px', '0px') }}>{activeEntry.point.label}</text>
              <text className="point-label" x={activeEntry.cx} dx="-12" y={activeEntry.cy} dy="-10" textAnchor="end" style={{ fontSize: stepLength(pastLine, '12px', '0px') }}>{activeEntry.point.label}</text>
            </> : null}
          </svg>
        </div>
      </div>
    </div>
    <aside className="market-point-panel" aria-live="polite">
      <select aria-label="Pinned model" value={pinned ?? ''} onChange={event => pin(event.target.value || null)}>
        <option value="">Pin a model</option>
        {pinOptions}
      </select>
      {pinned && <select aria-label="Compare with" value={comparison ?? ''} onChange={event => setComparison(event.target.value || null)}>
        <option value="">Compare with</option>
        {compareOptions}
      </select>}
      {[active, second].map(point => point && <section key={point.id} aria-label={point === second ? 'Comparison model' : 'Selected point'}>
        <div className="market-point-head"><strong>{point === second && <i className="market-comparison-ring" aria-hidden="true" />}{point.label}</strong></div>
        <p className="market-point-lab"><i style={{ background: labFamilyColor(point.family, point.provider) }} aria-hidden="true" />{point.provider} · {point.family}</p>
        <dl>{point.facts.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>
        <p className="market-point-links">
          <a href={point.path}>Model page</a>
          <a href={point.sourceUrl} rel="noopener noreferrer">{point.source}</a>
        </p>
      </section>)}
      {pinned && <button type="button" onClick={() => pin(null)}>Clear selection</button>}
      <details className="market-family-key">
        <summary>Colour key ({families.length})</summary>
        <ul>{familyKeyItems}</ul>
      </details>
    </aside>
  </div>;
}
