import { useEffect, useId, useMemo, useRef, useState, type CSSProperties, type MouseEvent, type PointerEvent } from 'react';
import { formatChartNumber, plotGeometry } from '../../lib/compare-geometry';
import { AXIS_LABELS, type GameAxis, type GamePoint, type Heat } from '../../lib/daily-game';
import { cq, pct, round3, scopeClass } from '../../lib/chart-responsive';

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
type Box = { left: number; right: number; top: number; bottom: number };
type Spot = { dy: number; anchor: 'start' | 'middle' | 'end'; hidden?: boolean };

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
/** Frame sizes the label layout is worked out for on SSR. Once mounted on the client, ResizeObserver solves for the exact box size in one pass. */
const WIDTHS = { min: 240, max: 1400, step: 24 };
const HEIGHTS = { min: 120, max: 560, step: 24 };

export default function GameChart({ domain, background, marks, axis, indexVersion, label, guideX, guideY, beatX, beatY, unknown, onPickY, onPickSlot, links, onScale }: Props) {
  const scope = scopeClass(useId());
  const chartEl = useRef<HTMLDivElement>(null);
  const plotBox = useRef<HTMLDivElement>(null);
  const [measured, setMeasured] = useState<{ width: number; height: number } | null>(null);
  useEffect(() => {
    const node = chartEl.current;
    if (!node) return;
    const sync = () => {
      const rect = node.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        const width = Math.round(rect.width), height = Math.round(rect.height);
        setMeasured((prev) => (prev && prev.width === width && prev.height === height ? prev : { width, height }));
      }
    };
    sync();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(sync);
    ro.observe(node);
    return () => ro.disconnect();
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

  /**
   * Greedy label placement at one frame size: the answer and the player's pick choose first, and each label takes
   * the spot that covers least and still reads as its own. Covering another label or a marked dot is far worse than
   * covering a grey one, and distance from the mark counts more the further it goes. The spots are offsets from the mark, so only the choice depends on the size.
   */
  const placeAt = (width: number, height: number) => {
    const { narrow, left, right, top, bottom } = frame(width, height);
    const px = (fraction: number) => left + fraction * (right - left), py = (fraction: number) => top + fraction * (bottom - top);
    const flag = flagged ? (() => {
      const flagWidth = Math.min(right - left, unknown!.length * (narrow ? 6.4 : 7) + 16);
      const x = upright ? Math.min(right - flagWidth, Math.max(left, px(tx(guideX!)) - flagWidth / 2)) : right - flagWidth;
      const y = upright ? top : Math.max(top, py(ty(guideY!)) - 10);
      return { left: x, right: x + flagWidth, top: y, bottom: y + 20 };
    })() : null;
    const placed: Box[] = [
      ...marks.filter((mark) => !mark.tone.startsWith('ghost')).map((mark) => { const reach = mark.tone === 'slot' ? 11 : 8; return { left: px(tx(mark.x)) - reach, right: px(tx(mark.x)) + reach, top: py(ty(mark.y)) - reach, bottom: py(ty(mark.y)) + reach }; }),
      ...(flag ? [flag] : []),
      ...sides.map((side) => {
        const x = px(side.at[0]) + side.offset[0], y = py(side.at[1]) + side.offset[1];
        return { left: side.anchor === 'end' ? x - 56 : x, right: side.anchor === 'end' ? x : x + 56, top: y - 11, bottom: y + 3 };
      }),
    ];
    const dots: Box[] = background.map((point) => ({ left: px(tx(point.x)) - 5, right: px(tx(point.x)) + 5, top: py(ty(point.y)) - 5, bottom: py(ty(point.y)) + 5 }));
    const covers = (box: Box, others: Box[]) => others.filter((other) => box.left < other.right && box.right > other.left && box.top < other.bottom && box.bottom > other.top).length;
    const result: Spot[] = [];
    const turns = labelled.map((mark, index) => ({ mark, index })).sort((a, b) => order[b.mark.tone] - order[a.mark.tone]);
    for (const { mark, index } of turns) {
      const cx = px(tx(mark.x)), cy = py(ty(mark.y));
      const textWidth = textWidthOf(mark, narrow);
      const spot = (dy: number, x: number, anchor: Spot['anchor']) => {
        const boxLeft = anchor === 'start' ? x : anchor === 'end' ? x - textWidth : x - textWidth / 2;
        return { spot: { dy, anchor }, box: { left: boxLeft, right: boxLeft + textWidth, top: cy + dy - 12, bottom: cy + dy + 3 } };
      };
      // Prefer the side with room, then the other side if the label still fits inside the plot there.
      const first = cx + 12 + textWidth > right;
      const ends = [first, !first].filter((end) => (end ? cx - 12 - textWidth >= left : cx + 12 + textWidth <= right));
      // A name too long for either side sits above or below its dot, held inside the plot.
      const middle = Math.min(right - textWidth / 2, Math.max(left + textWidth / 2, cx));
      const spots = ends.length
        ? [-10, 18, -26, 34, -42, 50].flatMap((dy) => ends.map((end) => spot(dy, end ? cx - 12 : cx + 12, end ? 'end' : 'start')))
        : [-20, 28, -36, 44].map((dy) => spot(dy, middle, 'middle'));
      // A name belongs to the mark it is nearest, so a spot closer to another marked dot costs more than a few covered grey ones.
      const gap = (box: Box, x: number, y: number) => Math.hypot(Math.max(box.left - x, 0, x - box.right), Math.max(box.top - y, 0, y - box.bottom));
      const misread = (box: Box) => marks.some((other) => other !== mark && !other.tone.startsWith('ghost') && gap(box, px(tx(other.x)), py(ty(other.y))) < gap(box, cx, cy));
      const cost = ({ box, spot }: (typeof spots)[number]) => (box.top >= 2 && box.bottom <= bottom ? 0 : 1000) + covers(box, placed) * 100
        + Math.min(3, covers(box, dots)) + (misread(box) ? 12 : 0) + (spot.dy / 10) ** 2;
      const chosen = spots.map((option) => ({ ...option, cost: cost(option) })).reduce((best, next) => (next.cost < best.cost ? next : best));
      // A helper's name with no clean spot is left out: its dot still shows, and two names on one line read as neither.
      // So is a slot's when it would read as its neighbor's: the list beside the chart says whose it is.
      const hidden = (mark.tone === 'known' || mark.tone === 'slot') && (covers(chosen.box, placed) > 0 || (mark.tone === 'slot' && misread(chosen.box)));
      if (!hidden) placed.push(chosen.box);
      result[index] = { ...chosen.spot, hidden };
    }
    return result;
  };

  // Each label's place for every frame size, written as container rules; the browser applies the one that fits.
  // Each label gets its most common place unconditionally, then a rule for each block of sizes where it differs.
  const layoutKey = JSON.stringify([marks, background.length, guideX, guideY, beatX, beatY, unknown, xTicks.length, yTicks.length, x0?.value, x1?.value, y0?.value, y1?.value]);
  const labelRules = useMemo(() => {
    if (!labelled.length) return '';
    const declareFor = (mark: ChartMark, index: number, spot: Spot, narrow: boolean) => {
      const t = tx(mark.x), u = ty(mark.y);
      const half = round3(textWidthOf(mark, narrow) / 2);
      const x = spot.anchor === 'start' ? `calc(${cq(t, 'w')} + 12px)` : spot.anchor === 'end' ? `calc(${cq(t, 'w')} - 12px)`
        : `min(calc(100cqw - ${half}px),max(${half}px,${cq(t, 'w')}))`;
      return `.${scope} [data-label="${index}"]{transform:translate(${x},calc(${cq(u, 'h')} + ${spot.dy}px));text-anchor:${spot.anchor};display:${spot.hidden ? 'none' : 'inline'}}`;
    };
    // On the client, solve once for the exact measured frame size instead of scanning thousands of breakpoints.
    if (measured) {
      const narrow = frame(measured.width, measured.height).narrow;
      const spots = placeAt(measured.width, measured.height);
      return labelled.map((mark, index) => declareFor(mark, index, spots[index], narrow)).join('');
    }
    const heights: number[] = [], widths: number[] = [];
    for (let height = HEIGHTS.min; height <= HEIGHTS.max; height += HEIGHTS.step) heights.push(height);
    for (let width = WIDTHS.min; width <= WIDTHS.max; width += WIDTHS.step) widths.push(width);
    const grid = heights.map((height) => widths.map((width) => placeAt(width, height)));
    return labelled.map((mark, index) => {
      const keyOf = (spot: Spot, narrow: boolean) => `${spot.anchor}:${spot.dy}:${spot.hidden ? 'hidden' : ''}:${spot.anchor === 'middle' ? narrow : ''}`;
      const declare = (spot: Spot, narrow: boolean) => declareFor(mark, index, spot, narrow);
      // Runs of equal place along each sampled height, then heights with the same runs merged into bands.
      const bands: Array<{ from: number; signature: string; runs: Array<{ from: number; key: string; spot: Spot; narrow: boolean }> }> = [];
      heights.forEach((height, row) => {
        const runs: Array<{ from: number; key: string; spot: Spot; narrow: boolean }> = [];
        widths.forEach((width, column) => {
          const spot = grid[row][column][index], narrow = frame(width, height).narrow, key = keyOf(spot, narrow);
          if (runs.at(-1)?.key !== key) runs.push({ from: width, key, spot, narrow });
        });
        const signature = runs.map((run) => run.from + run.key).join('|');
        if (bands.at(-1)?.signature !== signature) bands.push({ from: height, signature, runs });
      });
      const counts = new Map<string, number>();
      grid.forEach((row) => row.forEach((spots, column) => { const key = keyOf(spots[index], widths[column] < 560); counts.set(key, (counts.get(key) ?? 0) + 1); }));
      const common = [...counts].sort((a, b) => b[1] - a[1])[0][0];
      const base = bands.flatMap((band) => band.runs).find((run) => run.key === common)!;
      return declare(base.spot, base.narrow) + bands.flatMap((band, bandIndex) => band.runs.map((run, runIndex) => {
        if (run.key === common) return '';
        const conditions = [
          bandIndex ? `(min-height:${band.from}px)` : '', bands[bandIndex + 1] ? `(max-height:${bands[bandIndex + 1].from - .02}px)` : '',
          runIndex ? `(min-width:${run.from}px)` : '', band.runs[runIndex + 1] ? `(max-width:${band.runs[runIndex + 1].from - .02}px)` : '',
        ].filter(Boolean);
        return `@container play ${conditions.join(' and ')}{${declare(run.spot, run.narrow)}}`;
      })).join('');
    }).join('');
    // The layout depends only on what layoutKey lists (and the measured client box size).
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

/** Text widths are estimated, as before, so the layout is the same on the server and in every browser. */
function textWidthOf(mark: ChartMark, narrow: boolean) {
  const text = (narrow ? mark.shortLabel : undefined) ?? mark.label ?? '';
  // The answer's label is bold, so it runs wider.
  return text.length * ((narrow ? 6.2 : 6.8) + (mark.tone === 'answer' ? 0.6 : 0)) + 4;
}
