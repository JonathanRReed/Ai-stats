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
   * ghost-pick and ghost-answer: the other rounds on a finished day, drawn small.
   */
  tone: 'mystery' | 'guess' | 'answer' | 'pending' | 'known' | 'ghost-pick' | 'ghost-answer';
  /** How close a wrong guess came. The label says the word too. */
  heat?: Heat;
  /** Where the dot starts its trip to (x, y). */
  from?: { x?: number; y?: number };
};

export type ChartLink = { x1: number; y1: number; x2: number; y2: number; faint?: boolean; draw?: boolean };

type Props = {
  /** Every record in the game, so every mode and round shares one pair of axes. */
  domain: GamePoint[];
  /** Grey, unlabelled records actually drawn. */
  background: GamePoint[];
  marks: ChartMark[];
  axis: GameAxis;
  indexVersion: string | null;
  label: string;
  /** Dashed copper line at what is known about the hidden model: its cost (vertical) or its Index (horizontal). */
  guideX?: number | null;
  guideY?: number | null;
  /** The value to beat in Higher or lower, drawn as a line the answer falls to one side of. */
  beatX?: number | null;
  beatY?: number | null;
  /**
   * Names the guide line while one of its coordinates is unknown. It sits at the end of the line,
   * with no dot, so it never reads as a value.
   */
  unknown?: string | null;
  /** Dragging or clicking the plot reports an Index value (Place the release). */
  onPickY?: (value: number) => void;
  /** Lines from where the player stood to the true point. */
  links?: ChartLink[];
  onScale?: (scale: { yMax: number }) => void;
};

const money = (value: number) => '$' + formatChartNumber(value);
const r = (value: number) => Math.round(value * 100) / 100;
const order = { 'ghost-pick': 0, 'ghost-answer': 1, guess: 2, known: 3, pending: 4, answer: 5, mystery: 6 } as const;
type Box = { left: number; right: number; top: number; bottom: number };

export default function GameChart({ domain, background, marks, axis, indexVersion, label, guideX, guideY, beatX, beatY, unknown, onPickY, links, onScale }: Props) {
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
  const pickAt = (event: PointerEvent<SVGSVGElement>, anywhere: boolean) => {
    if (!onPickY || !svg.current) return;
    const rect = svg.current.getBoundingClientRect();
    const y = ((event.clientY - rect.top) / rect.height) * height;
    // A press on the axis labels is not a pick, but a drag that strays there still follows the finger.
    if (!anywhere && (y < top - 8 || y > bottom + 8)) return;
    onPickY(valueAt(y));
  };
  const pressed = (event: PointerEvent<SVGSVGElement>) => {
    if (!onPickY) return;
    try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* a click still works */ }
    pickAt(event, false);
  };
  const dragged = (event: PointerEvent<SVGSVGElement>) => {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) pickAt(event, true);
  };

  const cxOf = (mark: ChartMark) => px(mark.x);
  const cyOf = (mark: ChartMark) => py(mark.y);
  const travel = (mark: ChartMark): CSSProperties | undefined => {
    if (!mark.from) return undefined;
    const startX = mark.from.x === undefined ? px(mark.x) : px(mark.from.x);
    const startY = mark.from.y === undefined ? py(mark.y) : py(mark.from.y);
    return { '--play-dx': `${r(startX - px(mark.x))}px`, '--play-dy': `${r(startY - py(mark.y))}px` } as CSSProperties;
  };

  // The unknown's name rides the end of its line: the top of a vertical line, the right of a horizontal one.
  const upright = typeof guideX === 'number';
  const flag = unknown && (upright || typeof guideY === 'number') ? (() => {
    const flagWidth = Math.min(right - left, unknown.length * (narrow ? 6.4 : 7) + 16);
    const x = upright ? Math.min(right - flagWidth, Math.max(left, px(guideX) - flagWidth / 2)) : right - flagWidth;
    const y = upright ? top : Math.max(top, py(guideY!) - 10);
    return { x: r(x), y: r(y), width: r(flagWidth) };
  })() : null;
  // "higher" and "lower" say which side of the line is which while the answer is hidden.
  const sides = !unknown ? [] : typeof beatY === 'number' ? [
    { text: '↑ higher', x: left + 6, y: py(beatY) - 6, anchor: 'start' as const },
    { text: '↓ lower', x: left + 6, y: py(beatY) + 15, anchor: 'start' as const },
  ] : typeof beatX === 'number' ? [
    { text: '← lower', x: px(beatX) - 6, y: bottom - 8, anchor: 'end' as const },
    { text: 'higher →', x: px(beatX) + 6, y: bottom - 8, anchor: 'start' as const },
  ] : [];

  // Greedy label placement: try a few spots around each mark, keep the first that covers no other label or marked dot.
  const placed: Box[] = [
    ...marks.filter((mark) => !mark.tone.startsWith('ghost')).map((mark) => ({ left: cxOf(mark) - 8, right: cxOf(mark) + 8, top: cyOf(mark) - 8, bottom: cyOf(mark) + 8 })),
    ...(flag ? [{ left: flag.x, right: flag.x + flag.width, top: flag.y, bottom: flag.y + 20 }] : []),
    ...sides.map((side) => ({ left: side.anchor === 'end' ? side.x - 56 : side.x, right: side.anchor === 'end' ? side.x : side.x + 56, top: side.y - 11, bottom: side.y + 3 })),
  ];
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
      className={[size ? '' : 'is-unmeasured', onPickY ? 'is-pickable' : ''].join(' ').trim() || undefined} onPointerDown={pressed} onPointerMove={dragged}>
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
        {typeof beatY === 'number' ? <line className="play-beat" x1={left} x2={right} y1={py(beatY)} y2={py(beatY)} /> : null}
        {typeof beatX === 'number' ? <line className="play-beat" x1={px(beatX)} x2={px(beatX)} y1={top} y2={bottom} /> : null}
        {background.map((point) => <circle key={point.id} className="play-dot" cx={px(point.x)} cy={py(point.y)} r={narrow ? 3 : 3.5} />)}
        {links?.map((link) => <line key={`${link.x1}:${link.y1}:${link.x2}:${link.y2}`} className={`play-link${link.faint ? ' is-faint' : ''}${link.draw ? ' is-drawn' : ''}`}
          pathLength={link.draw ? 1 : undefined} x1={px(link.x1)} x2={px(link.x2)} y1={py(link.y1)} y2={py(link.y2)} />)}
        {[...marks].sort((a, b) => order[a.tone] - order[b.tone]).map((mark) =>
          // The outer group places the mark; the inner one carries the motion, so neither overrides the other.
          <g key={mark.id} transform={`translate(${cxOf(mark)} ${cyOf(mark)})`}>
            <g className={`play-mark is-${mark.tone}${mark.heat ? ` is-${mark.heat}` : ''}${mark.from ? ' is-travelling' : ''}`} style={travel(mark)}>
              {mark.tone === 'mystery' ? <><circle className="play-mystery-ping" r="14" /><circle className="play-mystery-halo" r="14" /><circle className="play-target-dot" r="7" /></>
                : mark.tone === 'answer' ? <><circle className="play-answer-ring" r="13" /><circle className="play-target-dot" r="7" /></>
                : mark.tone === 'ghost-pick' ? <circle className="play-ghost-pick" r="4" />
                : mark.tone === 'ghost-answer' ? <circle className="play-ghost-answer" r="4" />
                : mark.tone === 'pending' ? <><circle className="play-pending-dot" r="7" /><line className="play-pending-cross" x1="-12" x2="12" y1="0" y2="0" /></>
                : <circle className={mark.tone === 'known' ? 'play-known-dot' : 'play-guess-dot'} r={mark.tone === 'known' ? 6.5 : 5.5} />}
            </g>
          </g>)}
        {labels.map(({ mark, x, y, anchor, text }) =>
          <text key={'label' + mark.id} className={`play-mark-label is-${mark.tone}${mark.from ? ' is-travelling' : ''}`} x={x} y={y} textAnchor={anchor}>{text}</text>)}
        {sides.map((side) => <text key={side.text} className="play-side-label" x={side.x} y={side.y} textAnchor={side.anchor}>{side.text}</text>)}
        {flag ? <g className="play-flag">
          <rect x={flag.x} y={flag.y} width={flag.width} height="20" rx="4" />
          <text x={flag.x + flag.width / 2} y={flag.y + 14} textAnchor="middle">{unknown}</text>
        </g> : null}
      </g> : null}
    </svg>
  </div>;
}
