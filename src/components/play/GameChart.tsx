import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { formatChartNumber, plotGeometry } from '../../lib/compare-geometry';
import { AXIS_LABELS, type GameAxis, type GamePoint, type Heat } from '../../lib/daily-game';

export type ChartMark = {
  id: string;
  x: number;
  y: number;
  label?: string;
  /** Used instead of `label` where the plot is too narrow for names. */
  shortLabel?: string;
  /**
   * mystery: the copper target. guess: a wrong guess. answer: the revealed model.
   * pending: the player's placement. known: a model whose values are shown.
   * waiting: a dot parked on the axis until its hidden value is revealed.
   */
  tone: 'mystery' | 'guess' | 'answer' | 'pending' | 'known' | 'waiting';
  /** How close a wrong guess came. The label says the word too. */
  heat?: Heat;
  /** Where the dot starts its trip to (x, y). 'axis' is the bottom edge for y and the left edge for x. */
  from?: { x?: number | 'axis'; y?: number | 'axis' };
};

type Props = {
  /** Every record in the game, so every mode and round shares one pair of axes. */
  domain: GamePoint[];
  /** Grey, unlabelled records actually drawn. */
  background: GamePoint[];
  marks: ChartMark[];
  axis: GameAxis;
  indexVersion: string | null;
  label: string;
  /** Dashed line at a known cost (vertical) or a known Index (horizontal). */
  guideX?: number | null;
  guideY?: number | null;
  /** Clicking the plot reports an Index value (Place the release). */
  onPickY?: (value: number) => void;
  /** Lines from where the player stood to the true point. */
  links?: Array<{ x1: number; y1: number; x2: number; y2: number }>;
  onScale?: (scale: { yMax: number }) => void;
};

const money = (value: number) => '$' + formatChartNumber(value);
const r = (value: number) => Math.round(value * 100) / 100;
const order = { guess: 0, known: 1, pending: 2, answer: 3, waiting: 4, mystery: 5 } as const;

export default function GameChart({ domain, background, marks, axis, indexVersion, label, guideX, guideY, onPickY, links, onScale }: Props) {
  const wrap = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  // CSS owns the box (so the server and the browser reserve the same space); the drawing follows it.
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  useEffect(() => {
    const element = wrap.current;
    if (!element || typeof ResizeObserver === 'undefined') { setSize({ width: 960, height: 520 }); return; }
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      // A hidden tab measures zero; keep the last real size.
      if (width > 0 && height > 0) setSize({ width: Math.max(300, Math.round(width)), height: Math.round(height) });
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const width = size?.width ?? 960, height = size?.height ?? 520;
  const narrow = width < 560;
  const short = height < 300;
  const bottomRoom = short ? 46 : 66;
  const geometry = plotGeometry(domain.map((point) => ({ id: point.id, x: point.x, y: point.y })), 'scatter', 'log', width, height + 66 - bottomRoom, short ? 10 : 16, narrow ? 14 : 24, narrow ? 40 : 56);
  const { left, right, top, bottom } = geometry;
  const xTicks = geometry.xTicks.map((tick) => ({ ...tick, position: r(tick.position) }));
  const allYTicks = geometry.yTicks.map((tick) => ({ ...tick, position: r(tick.position) }));

  // Linear Y and log X mappings recovered from the tick positions, so marks at arbitrary values share the grid.
  const [y0, y1] = [allYTicks[0], allYTicks[allYTicks.length - 1]];
  const [x0, x1] = [xTicks[0], xTicks[xTicks.length - 1]];
  const py = (value: number) => r(y0 && y1 && y1.value !== y0.value ? y0.position + ((value - y0.value) / (y1.value - y0.value)) * (y1.position - y0.position) : bottom);
  const px = (value: number) => r(x0 && x1 && x1.value !== x0.value ? x0.position + ((Math.log10(value) - Math.log10(x0.value)) / (Math.log10(x1.value) - Math.log10(x0.value))) * (x1.position - x0.position) : left);
  const yMax = y1?.value ?? 100;
  useEffect(() => { onScale?.({ yMax }); }, [onScale, yMax]);
  const valueAt = (svgY: number) => {
    if (!y0 || !y1 || y1.position === y0.position) return 0;
    const value = y0.value + ((svgY - y0.position) / (y1.position - y0.position)) * (y1.value - y0.value);
    return Math.min(yMax, Math.max(0, Math.round(value * 10) / 10));
  };
  const pick = (event: PointerEvent<SVGSVGElement>) => {
    if (!onPickY || !svg.current) return;
    const rect = svg.current.getBoundingClientRect();
    const y = ((event.clientY - rect.top) / rect.height) * height;
    if (y < top - 8 || y > bottom + 8) return;
    onPickY(valueAt(y));
  };

  // A mark parked on an axis has no value there yet.
  const cxOf = (mark: ChartMark) => (mark.tone === 'waiting' && mark.from?.x === 'axis' ? left : px(mark.x));
  const cyOf = (mark: ChartMark) => (mark.tone === 'waiting' && mark.from?.y === 'axis' ? bottom : py(mark.y));
  const travel = (mark: ChartMark): CSSProperties | undefined => {
    if (!mark.from || mark.tone === 'waiting') return undefined;
    const startX = mark.from.x === undefined ? px(mark.x) : mark.from.x === 'axis' ? left : px(mark.from.x);
    const startY = mark.from.y === undefined ? py(mark.y) : mark.from.y === 'axis' ? bottom : py(mark.from.y);
    return { '--play-dx': `${r(startX - px(mark.x))}px`, '--play-dy': `${r(startY - py(mark.y))}px` } as CSSProperties;
  };

  // Greedy label placement: try a few spots around each mark, keep the first that covers no other label or marked dot.
  const placed: Array<{ left: number; right: number; top: number; bottom: number }> =
    marks.map((mark) => ({ left: cxOf(mark) - 8, right: cxOf(mark) + 8, top: cyOf(mark) - 8, bottom: cyOf(mark) + 8 }));
  const labels = marks.filter((mark) => mark.label).map((mark) => {
    const cx = cxOf(mark), cy = cyOf(mark);
    const text = (narrow ? mark.shortLabel : undefined) ?? mark.label!;
    // The answer's label is bold, so it runs wider.
    const textWidth = text.length * ((narrow ? 6.2 : 6.8) + (mark.tone === 'answer' ? 0.6 : 0)) + 4;
    const spot = (dy: number, x: number, anchor: 'start' | 'middle' | 'end') => {
      const boxLeft = anchor === 'start' ? x : anchor === 'end' ? x - textWidth : x - textWidth / 2;
      return { x, y: cy + dy, anchor, box: { left: boxLeft, right: boxLeft + textWidth, top: cy + dy - 12, bottom: cy + dy + 3 } };
    };
    // Prefer the side with room, then the other side if the label still fits inside the plot there.
    const first = cx + 12 + textWidth > right;
    const sides = [first, !first].filter((end) => (end ? cx - 12 - textWidth >= left : cx + 12 + textWidth <= right));
    // A name too long for either side sits above or below its dot, held inside the plot.
    const middle = Math.min(right - textWidth / 2, Math.max(left + textWidth / 2, cx));
    const spots = sides.length
      ? [-10, 18, -26, 34, -42, 50].flatMap((dy) => sides.map((end) => spot(dy, end ? cx - 12 : cx + 12, end ? 'end' : 'start')))
      : [-20, 28, -36, 44].map((dy) => spot(dy, middle, 'middle'));
    const chosen = spots.find(({ box }) => box.top >= 2 && box.bottom <= bottom &&
      !placed.some((other) => box.left < other.right && box.right > other.left && box.top < other.bottom && box.bottom > other.top)) ?? spots[0];
    placed.push(chosen.box);
    return { mark, x: chosen.x, y: chosen.y, anchor: chosen.anchor, text };
  });
  const yTicks = short ? allYTicks.filter((_, index) => index % 2 === 0) : allYTicks;

  return <div className="play-chart" ref={wrap}>
    <svg ref={svg} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label}
      className={[size ? '' : 'is-unmeasured', onPickY ? 'is-pickable' : ''].join(' ').trim() || undefined} onPointerDown={pick}>
      {size ? <g aria-hidden="true">
        {yTicks.map((tick) => <g key={'y' + tick.value}>
          <line className="play-grid" x1={left} x2={right} y1={tick.position} y2={tick.position} />
          <text className="play-tick" x={left - 8} y={tick.position + 4} textAnchor="end">{formatChartNumber(tick.value)}</text>
        </g>)}
        {xTicks.map((tick) => <g key={'x' + tick.value}>
          <line className="play-grid" x1={tick.position} x2={tick.position} y1={top} y2={bottom} />
          <text className="play-tick" x={tick.position} y={bottom + 18} textAnchor="middle">{money(tick.value)}</text>
        </g>)}
        <line className="play-axis" x1={left} x2={right} y1={bottom} y2={bottom} />
        <line className="play-axis" x1={left} x2={left} y1={top} y2={bottom} />
        <text className="play-axis-label" x={(left + right) / 2} y={bottom + bottomRoom - 10} textAnchor="middle">{AXIS_LABELS[axis].axis}</text>
        <text className="play-axis-label" transform={`translate(12 ${(top + bottom) / 2}) rotate(-90)`} textAnchor="middle">
          {short ? 'AA Index' : `AA Intelligence Index${indexVersion ? ` v${indexVersion}` : ''}`}
        </text>
        {typeof guideX === 'number' ? <line className="play-guide" x1={px(guideX)} x2={px(guideX)} y1={top} y2={bottom} /> : null}
        {typeof guideY === 'number' ? <line className="play-guide" x1={left} x2={right} y1={py(guideY)} y2={py(guideY)} /> : null}
        {background.map((point) => <circle key={point.id} className="play-dot" cx={px(point.x)} cy={py(point.y)} r={narrow ? 3 : 3.5} />)}
        {links?.map((link) => <line key={`${link.x1}:${link.y1}:${link.x2}:${link.y2}`} className="play-link" x1={px(link.x1)} x2={px(link.x2)} y1={py(link.y1)} y2={py(link.y2)} />)}
        {[...marks].sort((a, b) => order[a.tone] - order[b.tone]).map((mark) =>
          // The outer group places the mark; the inner one carries the motion, so neither overrides the other.
          <g key={mark.id} transform={`translate(${cxOf(mark)} ${cyOf(mark)})`}>
            <g className={`play-mark is-${mark.tone}${mark.heat ? ` is-${mark.heat}` : ''}${mark.from && mark.tone !== 'waiting' ? ' is-travelling' : ''}`} style={travel(mark)}>
              {mark.tone === 'mystery' ? <><circle className="play-mystery-halo" r="14" /><circle className="play-target-dot" r="7" /></>
                : mark.tone === 'answer' ? <><circle className="play-answer-ring" r="13" /><circle className="play-target-dot" r="7" /></>
                : mark.tone === 'waiting' ? <circle className="play-waiting-dot" r="7" />
                : mark.tone === 'pending' ? <><circle className="play-pending-dot" r="7" /><line className="play-pending-cross" x1="-12" x2="12" y1="0" y2="0" /></>
                : <circle className={mark.tone === 'known' ? 'play-known-dot' : 'play-guess-dot'} r={mark.tone === 'known' ? 6.5 : 5.5} />}
            </g>
          </g>)}
        {labels.map(({ mark, x, y, anchor, text }) =>
          <text key={'label' + mark.id} className={`play-mark-label is-${mark.tone}${mark.from && mark.tone !== 'waiting' ? ' is-travelling' : ''}`} x={x} y={y} textAnchor={anchor}>{text}</text>)}
      </g> : null}
    </svg>
  </div>;
}
