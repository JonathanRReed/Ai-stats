import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent, type PointerEvent } from 'react';
import { formatChartNumber, plotGeometry } from '../../lib/compare-geometry';
import { AXIS_LABELS, type GameAxis, type GamePoint, type Heat } from '../../lib/daily-game';
import { cq, pct, scopeClass } from '../../lib/chart-responsive';
import { placeNames, type Box, type Dot, type Spot } from '../../lib/play-chart-labels';

export type ChartMark = {
  id: string;
  x: number;
  y: number;
  label?: string;
  /** Used instead of `label` where the plot is too narrow for names. */
  shortLabel?: string;
  /** A figure set after the name, in the figures' own type so it never reads as part of it. */
  value?: string;
  /**
   * mystery: the copper target. guess: a wrong guess. answer: the revealed model.
   * pending: the player's placement. known: a model whose values are shown.
   * ghost-pick and ghost-answer: the other rounds on a finished day, drawn small.
   * slot: a numbered dot waiting for a name, or carrying one.
   */
  tone: 'slot' | 'mystery' | 'guess' | 'answer' | 'pending' | 'known' | 'ghost-pick' | 'ghost-answer';
  /** How close a wrong guess came. The label says the word too. */
  heat?: Heat;
  /** Where the dot starts its trip to (x, y). */
  from?: { x?: number; y?: number };
  /** On a slot: its number, whether it is the one picked up, and its lab's color once it is known. */
  number?: number;
  picked?: boolean;
  lab?: CSSProperties;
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
  /** A click or tap on or near a slot reports it. The same slots are buttons beside the chart, so this is never the only way. */
  onPickSlot?: (id: string) => void;
  /** Lines from where the player stood to the true point. */
  links?: ChartLink[];
  onScale?: (scale: { yMax: number }) => void;
};

const money = (value: number) => '$' + formatChartNumber(value);
const order = { 'ghost-pick': 0, 'ghost-answer': 1, guess: 2, slot: 3, known: 3, pending: 4, answer: 5, mystery: 6 } as const;
/** How far from a numbered dot's middle a tap still means that dot, in pixels. */
const SLOT_REACH = 30;
/** Between a name and the figure after it. */
const VALUE_GAP = 6;
/** Each kind of mark's radius, as drawn. */
const RADIUS = { 'ghost-pick': 4, 'ghost-answer': 4, guess: 5.5, slot: 10, known: 6.5, pending: 7, answer: 7, mystery: 7 } as const;

/**
 * The chart's box and margins at a frame size. play.css owns the box (its height follows the viewport) and
 * these margins; the drawing inside is placed in percentages, so it needs no measuring. Keep in step with
 * the .play-chart rules in play.css.
 */
const frame = (width: number, height: number) => {
  const narrow = width < 560, short = height < 300;
  const left = narrow ? 40 : 56, right = width - (narrow ? 14 : 24), top = short ? 10 : 16, bottom = height - (short ? 46 : 66);
  return { narrow, left, right, top, bottom };
};
export default function GameChart({ domain, background, marks, axis, indexVersion, label, guideX, guideY, beatX, beatY, unknown, onPickY, onPickSlot, links, onScale }: Props) {
  const scope = scopeClass(useId());
  const chartEl = useRef<HTMLDivElement>(null);
  const plotBox = useRef<HTMLDivElement>(null);
  const [measured, setMeasured] = useState<{ width: number; height: number; font: string } | null>(null);
  // Before paint, so the names are in place on the first frame. The server draws no named marks.
  useLayoutEffect(() => {
    const node = chartEl.current;
    if (!node) return;
    const sync = () => {
      const width = Math.round(node.clientWidth), height = Math.round(node.clientHeight);
      if (width > 0 && height > 0) setMeasured((was) => (was && was.width === width && was.height === height ? was : { width, height, font: getComputedStyle(node).getPropertyValue('--font-sans') || 'sans-serif' }));
    };
    sync();
    const observer = new ResizeObserver(sync);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  // Positions as 0..1 of the plot box: x from the left, y from the top.
  const geometry = useMemo(() => plotGeometry(domain.map((point) => ({ id: point.id, x: point.x, y: point.y })), 'scatter', 'log', 1000, 1066, 0, 0, 0), [domain]);
  const xTicks = geometry.xTicks.map((tick) => ({ ...tick, position: tick.position / 1000 }));
  const yTicks = geometry.yTicks.map((tick) => ({ ...tick, position: tick.position / 1000 }));

  // Linear Y and log X mappings recovered from the tick positions, so marks at arbitrary values share the grid.
  const [y0, y1] = [yTicks[0], yTicks[yTicks.length - 1]];
  const [x0, x1] = [xTicks[0], xTicks[xTicks.length - 1]];
  const ty = (value: number) => y0 && y1 && y1.value !== y0.value ? y0.position + ((value - y0.value) / (y1.value - y0.value)) * (y1.position - y0.position) : 1;
  const tx = (value: number) => x0 && x1 && x1.value !== x0.value ? x0.position + ((Math.log10(value) - Math.log10(x0.value)) / (Math.log10(x1.value) - Math.log10(x0.value))) * (x1.position - x0.position) : 0;
  const yMax = y1?.value ?? 100;
  useEffect(() => { onScale?.({ yMax }); }, [onScale, yMax]);
  const valueAt = (fraction: number) => {
    if (!y0 || !y1 || y1.position === y0.position) return 0;
    const value = y0.value + ((fraction - y0.position) / (y1.position - y0.position)) * (y1.value - y0.value);
    return Math.min(yMax, Math.max(0, Math.round(value * 10) / 10));
  };
  const pickAt = (event: PointerEvent<HTMLDivElement>, anywhere: boolean) => {
    const rect = plotBox.current?.getBoundingClientRect();
    if (!onPickY || !rect || !rect.height) return;
    // A press on the axis labels is not a pick, but a drag that strays there still follows the finger.
    if (!anywhere && (event.clientY < rect.top - 8 || event.clientY > rect.bottom + 8)) return;
    onPickY(valueAt((event.clientY - rect.top) / rect.height));
  };
  const tapped = (event: MouseEvent<HTMLDivElement>) => {
    const rect = plotBox.current?.getBoundingClientRect();
    if (!onPickSlot || !rect) return;
    const near = marks.filter((mark) => mark.tone === 'slot')
      .map((mark) => ({ id: mark.id, away: Math.hypot(rect.left + tx(mark.x) * rect.width - event.clientX, rect.top + ty(mark.y) * rect.height - event.clientY) }))
      .sort((a, b) => a.away - b.away)[0];
    if (near && near.away <= SLOT_REACH) onPickSlot(near.id);
  };
  const pressed = (event: PointerEvent<HTMLDivElement>) => {
    if (!onPickY) return;
    try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* a click still works */ }
    pickAt(event, false);
  };
  const dragged = (event: PointerEvent<HTMLDivElement>) => {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) pickAt(event, true);
  };

  const travel = (mark: ChartMark): CSSProperties | undefined => {
    if (!mark.from) return undefined;
    const startX = mark.from.x === undefined ? tx(mark.x) : tx(mark.from.x);
    const startY = mark.from.y === undefined ? ty(mark.y) : ty(mark.from.y);
    return { '--play-dx': cq(startX - tx(mark.x), 'w'), '--play-dy': cq(startY - ty(mark.y), 'h') } as CSSProperties;
  };

  // The unknown's name rides the end of its line: the top of a vertical line, the right of a horizontal one.
  const upright = typeof guideX === 'number';
  const flagged = Boolean(unknown && (upright || typeof guideY === 'number'));
  // "higher" and "lower" say which side of the line is which while the answer is hidden.
  const sides = !unknown ? [] : typeof beatY === 'number' ? [
    { text: '↑ higher', at: [0, ty(beatY)], offset: [6, -6], anchor: 'start' as const },
    { text: '↓ lower', at: [0, ty(beatY)], offset: [6, 15], anchor: 'start' as const },
  ] : typeof beatX === 'number' ? [
    { text: '← lower', at: [tx(beatX), 1], offset: [-6, -8], anchor: 'end' as const },
    { text: 'higher →', at: [tx(beatX), 1], offset: [6, -8], anchor: 'start' as const },
  ] : [];
  const labelled = marks.filter((mark) => mark.label);

  const lastSpots = useRef(new Map<string, Spot>());
  /** Where every name goes. The answer and the player's pick choose first. */
  const place = ({ width, height, font }: NonNullable<typeof measured>): Spot[] => {
    const { narrow, left, right, top, bottom } = frame(width, height);
    const px = (fraction: number) => left + fraction * (right - left), py = (fraction: number) => top + fraction * (bottom - top);
    const taken: Box[] = sides.map((side) => {
      const x = px(side.at[0]) + side.offset[0], y = py(side.at[1]) + side.offset[1];
      return { left: side.anchor === 'end' ? x - 56 : x, right: side.anchor === 'end' ? x : x + 56, top: y - 11, bottom: y + 3 };
    });
    if (flagged) {
      const flagWidth = Math.min(right - left, unknown!.length * (narrow ? 6.4 : 7) + 16);
      const x = upright ? Math.min(right - flagWidth, Math.max(left, px(tx(guideX!)) - flagWidth / 2)) : right - flagWidth;
      const y = upright ? top : Math.max(top, py(ty(guideY!)) - 10);
      taken.push({ left: x, right: x + flagWidth, top: y, bottom: y + 20 });
    }
    const dotOf = (mark: ChartMark): Dot => ({ x: px(tx(mark.x)), y: py(ty(mark.y)), r: RADIUS[mark.tone] });
    const others: Dot[] = [
      ...background.map((point) => ({ x: px(tx(point.x)), y: py(ty(point.y)), r: narrow ? 3 : 3.5 })),
      ...marks.filter((mark) => !mark.label).map(dotOf),
    ];
    // The answer, the player's own pick and the model picked out on a finished chart are always named.
    const kept = (mark: ChartMark) => mark.tone === 'answer' || mark.tone === 'pending' || Boolean(mark.picked && mark.lab);
    return placeNames(labelled.map((mark) => ({ dot: dotOf(mark), width: textWidth(mark, narrow, font), room: mark.tone === 'answer' ? 10 : mark.picked ? 7 : 4, keep: kept(mark), rank: order[mark.tone] + (mark.picked ? 1 : 0), last: lastSpots.current.get(mark.id) })),
      others, taken, { left, right: right + 8, top: 2, bottom });
  };

  const layoutKey = JSON.stringify([marks, background.length, guideX, guideY, beatX, beatY, unknown, x0?.value, x1?.value, y0?.value, y1?.value]);
  const labelRules = useMemo(() => {
    if (!measured || !labelled.length) return '';
    const spots = place(measured);
    lastSpots.current = new Map(labelled.map((mark, index) => [mark.id, spots[index]]));
    return labelled.map((mark, index) => {
      const { dx, dy, hidden } = spots[index];
      return `.${scope} [data-label="${index}"]{transform:translate(calc(${cq(tx(mark.x), 'w')} + ${dx}px),calc(${cq(ty(mark.y), 'h')} + ${dy}px))${hidden ? ';display:none' : ''}}`;
    }).join('');
    // The layout depends only on what layoutKey lists and the size of the box.
  }, [layoutKey, scope, measured]);

  return <div ref={chartEl} className={'play-chart ' + scope + (onPickY ? ' is-pickable' : onPickSlot ? ' has-slots' : '')} onPointerDown={pressed} onPointerMove={dragged} onClick={onPickSlot ? tapped : undefined}>
    {labelRules ? <style dangerouslySetInnerHTML={{ __html: labelRules }} /> : null}
    <svg className="play-frame-layer" aria-hidden="true">
      <text className="play-axis-label play-x-title" textAnchor="middle">{AXIS_LABELS[axis].axis}</text>
      <g className="play-y-title">
        <text className="play-axis-label play-y-title-long" textAnchor="middle">{`AA Intelligence Index${indexVersion ? ` v${indexVersion}` : ''}`}</text>
        <text className="play-axis-label play-y-title-short" textAnchor="middle">AA Index</text>
      </g>
    </svg>
    <div className="play-plot" ref={plotBox}>
      <svg role="img" aria-label={label}>
        <g aria-hidden="true">
          {yTicks.map((tick, index) => <g key={'y' + tick.value} className={index % 2 ? 'play-tick-odd' : undefined}>
            <line className="play-grid" x1="0" x2="100%" y1={pct(tick.position)} y2={pct(tick.position)} />
            <text className="play-tick" x="0" dx="-8" y={pct(tick.position)} dy="4" textAnchor="end">{formatChartNumber(tick.value)}</text>
          </g>)}
          {xTicks.map((tick) => <g key={'x' + tick.value}>
            <line className="play-grid" x1={pct(tick.position)} x2={pct(tick.position)} y1="0" y2="100%" />
            <text className="play-tick" x={pct(tick.position)} y="100%" dy="18" textAnchor="middle">{money(tick.value)}</text>
          </g>)}
          <line className="play-axis" x1="0" x2="100%" y1="100%" y2="100%" />
          <line className="play-axis" x1="0" x2="0" y1="0" y2="100%" />
          {typeof guideX === 'number' ? <line className="play-guide" x1={pct(tx(guideX))} x2={pct(tx(guideX))} y1="0" y2="100%" /> : null}
          {typeof guideY === 'number' ? <line className="play-guide" x1="0" x2="100%" y1={pct(ty(guideY))} y2={pct(ty(guideY))} /> : null}
          {typeof beatY === 'number' ? <line className="play-beat" x1="0" x2="100%" y1={pct(ty(beatY))} y2={pct(ty(beatY))} /> : null}
          {typeof beatX === 'number' ? <line className="play-beat" x1={pct(tx(beatX))} x2={pct(tx(beatX))} y1="0" y2="100%" /> : null}
          {background.map((point) => <circle key={point.id} className="play-dot" cx={pct(tx(point.x))} cy={pct(ty(point.y))} />)}
          {links?.map((link) => <line key={`${link.x1}:${link.y1}:${link.x2}:${link.y2}`} className={`play-link${link.faint ? ' is-faint' : ''}${link.draw ? ' is-drawn' : ''}`}
            pathLength={link.draw ? 1 : undefined} x1={pct(tx(link.x1))} x2={pct(tx(link.x2))} y1={pct(ty(link.y1))} y2={pct(ty(link.y2))} />)}
          {[...marks].sort((a, b) => order[a.tone] - order[b.tone]).map((mark) =>
            // The outer svg places the mark; the group inside carries the motion, so neither overrides the other.
            <svg key={mark.id} x={pct(tx(mark.x))} y={pct(ty(mark.y))} overflow="visible">
              <g className={`play-mark is-${mark.tone}${mark.heat ? ` is-${mark.heat}` : ''}${mark.from ? ' is-travelling' : ''}${mark.picked ? ' is-picked' : ''}${mark.lab ? ' is-known-lab' : ''}`} style={mark.lab ? { ...travel(mark), ...mark.lab } : travel(mark)}>
                {mark.tone === 'slot' ? <><circle className="play-slot-ring" r="14" /><circle className="play-slot-dot" r="10" /><text className="play-slot-number" y="4" textAnchor="middle">{mark.number}</text></>
                  : mark.tone === 'mystery' ? <><circle className="play-mystery-ping" r="14" /><circle className="play-mystery-halo" r="14" /><circle className="play-target-dot" r="7" /></>
                  : mark.tone === 'answer' ? <><circle className="play-answer-ring" r="13" /><circle className="play-target-dot" r="7" /></>
                  : mark.tone === 'ghost-pick' ? <circle className="play-ghost-pick" r="4" />
                  : mark.tone === 'ghost-answer' ? <circle className="play-ghost-answer" r="4" />
                  : mark.tone === 'pending' ? <><circle className="play-pending-dot" r="7" /><line className="play-pending-cross" x1="-12" x2="12" y1="0" y2="0" /></>
                  : <circle className={mark.tone === 'known' ? 'play-known-dot' : 'play-guess-dot'} r={mark.tone === 'known' ? 6.5 : 5.5} />}
              </g>
            </svg>)}
          {labelled.map((mark, index) =>
            <text key={'label' + mark.id} data-label={index} className={`play-mark-label is-${mark.tone}${mark.from ? ' is-travelling' : ''}`}>
              {mark.shortLabel ? <><tspan className="play-label-long">{mark.label}</tspan><tspan className="play-label-short">{mark.shortLabel}</tspan></> : mark.label}
              {mark.value ? <tspan className="play-label-value" dx={VALUE_GAP}>{mark.value}</tspan> : null}
            </text>)}
          {sides.map((side) => <text key={side.text} className="play-side-label" x={pct(side.at[0])} dx={side.offset[0]} y={pct(side.at[1])} dy={side.offset[1]} textAnchor={side.anchor}>{side.text}</text>)}
          {flagged ? <g className="play-flag" style={{ '--flag-chars': unknown!.length, transform: upright
            ? `translate(min(calc(100cqw - var(--fw)),max(0px,calc(${cq(tx(guideX!), 'w')} - var(--fw) / 2))),0px)`
            : `translate(calc(100cqw - var(--fw)),max(0px,calc(${cq(ty(guideY!), 'h')} - 10px)))` } as CSSProperties}>
            <rect x="0" y="0" height="20" rx="4" />
            <text y="14" textAnchor="middle">{unknown}</text>
          </g> : null}
        </g>
      </svg>
    </div>
  </div>;
}

let pen: CanvasRenderingContext2D | null | undefined;
/** How wide a name is drawn, in the weights and sizes play.css gives each kind. */
function textWidth(mark: ChartMark, narrow: boolean, family: string): number {
  const text = (narrow ? mark.shortLabel : undefined) ?? mark.label ?? '';
  pen ??= document.createElement('canvas').getContext('2d');
  if (!pen) return text.length * 7;
  const size = mark.tone === 'answer' ? 13 : 12;
  pen.font = `${mark.tone === 'pending' || mark.tone === 'guess' ? 500 : 600} ${size}px ${family}`;
  const named = pen.measureText(text).width + 2;
  if (!mark.value) return named;
  pen.font = `600 ${size}px ui-monospace, monospace`;
  return named + VALUE_GAP + pen.measureText(mark.value).width;
}
