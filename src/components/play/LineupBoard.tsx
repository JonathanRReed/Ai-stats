/**
 * The table for "Line up": the line of dated cards, the ruler they hang from and the card in hand.
 * The daily and the endless game both use it.
 *
 * Every place on the table is the same size, so positions are shares of its length: CSS draws them
 * and one division finds the gap under a finger, on a phone's vertical line and a desktop's
 * horizontal one alike.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type MouseEvent, type PointerEvent, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import type { BlockMark } from '../../lib/daily-game';
import { gapAt, LINEUP_CARDS, shareOfSpan } from '../../lib/daily-lineup';
import type { Release, Timeline } from '../../lib/daily-month';
import Blocks from './Blocks';
import LabMark from './LabMark';
import { feel } from './juice';
import { formatDay, formatMoney, labStyle } from './play-utils';
import { prefersReducedMotion } from './use-play';

import '../../styles/play-lineup.css';

/** Places on the table before it has to grow: the day's nine cards. A day's table never changes size. */
const PLACES = LINEUP_CARDS + 1;
/** Matches the breakpoint in play-lineup.css: a horizontal line from here up, a vertical one below. */
const ACROSS = '(min-width: 1024px)';
const FLY_MS = 190;
const DROP_MS = 110;
const SETTLE_MS = 240;
/** A wrong card rests where it was put, then slides home. */
const REST_MS = 260;
const HOME_MS = 460;
/** After a card lands, a doubled tap or a held key can't place the next one. */
const GUARD_MS = 320;
/** A press that moves this far is a drag. */
const DRAG_PX = 6;
/** Two taps closer than this are one clumsy tap, so the second does not place the card. */
const DOUBLE_TAP_MS = 280;
const EDGE_PX = 64;

const across = () => window.matchMedia(ACROSS).matches;
/** A carried card grows a little on a desktop. On a phone it shrinks, so the dates either side of the gap stay readable. */
const heldScale = () => (across() ? 1.03 : 0.76);

/** What happened to the card that landed last, so its landing can be played. */
export type Landing = { key: string; mark: BlockMark };

type Props = {
  span: Timeline;
  /** In date order. */
  line: Release[];
  marks: ReadonlyMap<string, BlockMark>;
  /** The card in hand. Null once there is nothing left to place. */
  card: Release | null;
  /** Saves the answer at once and returns the step that shows it, so a reload in mid-flight counts the card exactly once. */
  onPlace: (gap: number) => (() => Landing) | null;
  head: ReactNode;
  note: ReactNode;
  /** Takes the hand's place when the game is over. */
  result: ReactNode;
  /** The game ended on this screen, so the finished line takes a bow. */
  finished: boolean;
  active: boolean;
  /** How a friend placed the cards already on the line, and where they put the last one when it was wrong. */
  friend?: { marks: ReadonlyMap<string, BlockMark>; last: { key: string; gap: number } | null } | null;
};

const dateParts = (date: string): [day: string, year: string] => {
  const [day, year] = formatDay(date)!.split(', ');
  return [day, year];
};

function Card({ release, mark, theirs, fresh, index, shift, link }: { release: Release; mark: BlockMark | null; theirs: BlockMark | null; fresh: BlockMark | null; index: number; shift: number; link: boolean }) {
  const [day, year] = dateParts(release.date);
  return <li data-key={release.key} className={`lu-card${mark && mark !== 'hit' ? ' is-missed' : ''}${fresh ? ` is-fresh is-${fresh === 'hit' ? 'locked' : 'sent-home'}` : ''}`}
    style={{ ...labStyle(release.name, release.lab), '--i': index, '--shift': shift } as CSSProperties}>
    <div className="lu-face">
      <LabMark lab={release.lab} name={release.name} className="lu-mark" />
      <p className="lu-name">{link && release.path ? <a href={release.path}>{release.name}</a> : release.name}</p>
      {release.price !== null ? <p className="lu-price">{formatMoney(release.price)}<small> /1M</small></p> : null}
      <p className="lu-date"><span><b>{day}</b> <i>{year}</i></span></p>
      {mark ? <><Blocks marks={theirs ? [mark, theirs] : [mark]} /><span className="sr-only">{mark === 'hit' ? 'Placed right.' : 'Placed wrong.'}{theirs ? ` Your friend had it ${theirs === 'hit' ? 'right' : 'wrong'}.` : ''}</span></> : null}
    </div>
  </li>;
}

/** Each card's thread to its true date, and the stretch of time the open gap covers. */
function Ruler({ span, line, places, gap, fresh }: { span: Timeline; line: Release[]; places: number; gap: number | null; fresh?: string }) {
  const start = (places - line.length - 1) / 2;
  const cardAt = (index: number) => ((start + index + 1 + (gap === null ? 0 : index < gap ? -0.5 : 0.5)) / places) * 100;
  const dateAt = (date: string) => shareOfSpan(date, span) * 100;
  const years = Array.from({ length: Math.floor(span.last / 12) - Math.floor(span.first / 12) + 1 }, (_, index) => Math.floor(span.first / 12) + index);
  const from = gap ? dateAt(line[gap - 1].date) : 0, to = gap === null || gap === line.length ? 100 : dateAt(line[gap].date);
  const threads = (down: boolean) => <svg className={down ? 'lu-threads is-down' : 'lu-threads is-across'} viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
    {line.map((item, index) => {
      const a = cardAt(index).toFixed(2), b = dateAt(item.date).toFixed(2);
      return <path key={item.key} className={item.key === fresh ? 'is-fresh' : undefined} style={{ ...labStyle(item.name, item.lab), '--i': index } as CSSProperties} d={down ? `M100 ${a}C45 ${a} 55 ${b} 0 ${b}` : `M${a} 0C${a} 55 ${b} 45 ${b} 100`} />;
    })}
  </svg>;
  return <div className="lu-ruler" aria-hidden="true">
    {threads(true)}{threads(false)}
    <div className="lu-scale">
      {gap !== null ? <i className="lu-claim" style={{ '--from': `${from}%`, '--to': `${100 - to}%` } as CSSProperties} /> : null}
      {years.map((year) => {
        const at = shareOfSpan(`${year}-01-01`, span) * 100;
        // A year with only a sliver left on the ruler goes unnamed.
        const room = (year === years[years.length - 1] ? 100 : shareOfSpan(`${year + 1}-01-01`, span) * 100) - at;
        return <span key={year} style={{ '--at': `${at}%` } as CSSProperties}>{room > 8 ? year : ''}</span>;
      })}
      {line.map((item) => <i key={item.key} className="lu-tick" style={{ ...labStyle(item.name, item.lab), '--at': `${dateAt(item.date)}%` } as CSSProperties} />)}
    </div>
  </div>;
}

/** How far a card runs past the part of the line on screen. */
const beyond = (start: number, end: number, low: number, high: number) => start < low ? start - low - 12 : end > high ? end - high + 12 : 0;

export default function LineupBoard({ span, line, marks, card, onPlace, head, note, result, finished, active, friend = null }: Props) {
  const [gap, setGap] = useState<number | null>(null);
  const [dragging, setDragging] = useState(false);
  const [landing, setLanding] = useState<Landing | null>(null);
  /** Read out after a press with no place chosen. */
  const [nudge, setNudge] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const table = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLOListElement>(null);
  const slot = useRef<HTMLDivElement>(null);
  const tray = useRef<HTMLDivElement>(null);
  const seat = useRef<HTMLDivElement>(null);
  const hand = useRef<HTMLDivElement>(null);
  /** The gap as of now, for handlers that outlive a render. */
  const open = useRef<number | null>(null);
  const openedAt = useRef(0);
  /** Set from the drop until the next card has arrived. One drop, one answer. */
  const busy = useRef(false);
  const before = useRef<{ cards: Map<string, DOMRect>; slot: DOMRect | null } | null>(null);
  const drag = useRef<{ id: number; x: number; y: number; grabX: number; grabY: number; atX: number; atY: number; moving: boolean; left: boolean; frame: number } | null>(null);
  const timers = useRef<number[]>([]);
  useEffect(() => () => { timers.current.forEach((timer) => window.clearTimeout(timer)); if (drag.current) cancelAnimationFrame(drag.current.frame); }, []);
  const wait = (run: () => void, ms: number) => { timers.current.push(window.setTimeout(run, ms)); };

  // One place more than there are cards while a gap can still open; none to spare once the line is finished.
  const places = Math.max(PLACES, line.length + (card ? 1 : 0));
  const choose = useCallback((next: number | null) => {
    if (open.current === next) return;
    open.current = next;
    openedAt.current = performance.now();
    setNudge(false);
    setGap(next);
  }, []);

  /* Landing --------------------------------------------------------------- */
  const commit = (carried = false) => {
    const target = open.current;
    if (busy.current || !card) return;
    // Nothing chosen yet: the line answers, so the press is not met with silence.
    if (target === null) { feel('small', list.current); setNudge(true); return; }
    const show = onPlace(target);
    if (!show) return;
    busy.current = true;
    const face = hand.current, still = prefersReducedMotion();
    const hadFocus = root.current?.contains(document.activeElement);
    const land = () => {
      before.current = still ? null : {
        cards: new Map([...list.current!.children].map((item) => [(item as HTMLElement).dataset.key!, item.getBoundingClientRect()])),
        slot: slot.current?.getBoundingClientRect() ?? null,
      };
      open.current = null;
      let landed: Landing | null = null;
      flushSync(() => { landed = show(); setLanding(landed); setGap(null); setDragging(false); });
      if (hadFocus) hand.current?.focus({ preventScroll: true });
      wait(() => { busy.current = false; }, GUARD_MS);
    };
    if (still || !face || !slot.current) { land(); return; }
    // The card leaves the hand for the gap that opened, from wherever the finger let go.
    const from = face.getBoundingClientRect(), to = slot.current.getBoundingClientRect();
    const current = new DOMMatrix(getComputedStyle(face).transform);
    const x = current.e + (to.left + to.width / 2) - (from.left + from.width / 2), y = current.f + (to.top + to.height / 2) - (from.top + from.height / 2);
    const ms = carried ? DROP_MS : FLY_MS;
    face.animate([{ transform: `translate(${current.e}px, ${current.f}px) scale(${carried ? heldScale() : 1})` },
      { transform: `translate(${x}px, ${y}px) scale(${Math.min(1, to.width / face.offsetWidth, to.height / face.offsetHeight)})` }], { duration: ms, easing: 'cubic-bezier(0.3, 0.7, 0.3, 1)', fill: 'forwards' });
    // A timer, because an animation's own end never comes in a background tab.
    wait(land, ms);
  };

  /** Everything that moved slides from where it was. The new card rests in its gap first when that was wrong. */
  useLayoutEffect(() => {
    const was = before.current;
    before.current = null;
    if (!landing || !list.current) return;
    const item = [...list.current.children].find((child) => (child as HTMLElement).dataset.key === landing.key) as HTMLElement | undefined;
    const hit = landing.mark === 'hit';
    // Where it will rest, read before it is moved back to where it was dropped.
    const rest = item?.getBoundingClientRect();
    if (was) for (const child of list.current.children) {
      const element = child as HTMLElement, now = element.getBoundingClientRect();
      const old = element === item ? was.slot : was.cards.get(element.dataset.key!);
      if (!old) continue;
      const x = old.left + old.width / 2 - now.left - now.width / 2, y = old.top + old.height / 2 - now.top - now.height / 2;
      const away = `translate(${x}px, ${y}px)`;
      if (element === item && !hit) {
        element.animate([{ transform: away }, { transform: away, offset: REST_MS / (REST_MS + HOME_MS), easing: 'cubic-bezier(0.45, 0, 0.15, 1)' }, { transform: 'none' }], { duration: REST_MS + HOME_MS });
      } else if (x || y) {
        element.animate([{ transform: away }, { transform: 'none' }], hit ? { duration: SETTLE_MS, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' }
          : { duration: HOME_MS, delay: REST_MS, fill: 'backwards', easing: 'cubic-bezier(0.45, 0, 0.15, 1)' });
      }
    }
    if (item && rest) {
      feel(hit ? 'medium' : 'miss', hit ? item.querySelector('.lu-face') : null);
      const follow = () => {
        const behavior = prefersReducedMotion() ? 'auto' : 'smooth', box = root.current!.querySelector('.lu-scroll')!, edge = box.getBoundingClientRect();
        if (across()) box.scrollBy({ left: beyond(rest.left, rest.right, edge.left, edge.right), behavior });
        else window.scrollBy({ top: beyond(rest.top, rest.bottom, 72, Math.min(innerHeight, tray.current!.getBoundingClientRect().top)), behavior });
      };
      // A wrong card rests first, so the line follows it when it leaves.
      if (was && !hit) wait(follow, REST_MS); else follow();
    }
  }, [landing]);

  /* Pointing -------------------------------------------------------------- */
  /** The gap under a point, or null when it is off the table. */
  const gapUnder = (x: number, y: number, slack = 0): number | null => {
    const box = table.current!.getBoundingClientRect(), wide = across();
    const outside = wide ? y < box.top - slack || y > box.bottom + slack : x < box.left - slack || x > box.right + slack;
    if (outside) return null;
    const length = wide ? box.width : box.height, place = length / places;
    const offset = (wide ? x - box.left : y - box.top) - ((places - line.length - 1) / 2) * place;
    return gapAt(offset, place * (line.length + 1), line.length);
  };
  const click = (event: MouseEvent<HTMLDivElement>) => {
    if (!card || busy.current) return;
    const under = gapUnder(event.clientX, event.clientY);
    if (under === null) return;
    const touch = (event.nativeEvent as globalThis.PointerEvent).pointerType !== 'mouse';
    // The first tap opens the gap, so a stray touch costs nothing. A mouse has already opened it on the way there.
    if (open.current === under) { if (!touch || performance.now() - openedAt.current > DOUBLE_TAP_MS) commit(); }
    else choose(under);
  };
  const hover = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerType === 'mouse' && card && !busy.current && !drag.current) choose(gapUnder(event.clientX, event.clientY));
  };

  /* Dragging -------------------------------------------------------------- */
  const carry = () => {
    const held = drag.current;
    if (!held?.moving || !seat.current || !hand.current) return;
    const home = seat.current.getBoundingClientRect(), wide = across();
    hand.current.style.transform = `translate(${held.atX - held.grabX - home.left}px, ${held.atY - held.grabY - home.top}px) scale(${heldScale()})`;
    const centreX = held.atX - held.grabX + home.width / 2, centreY = held.atY - held.grabY + home.height / 2;
    const trayTop = tray.current!.getBoundingClientRect().top;
    if (centreY < trayTop - 8) held.left = true;
    // Let go over the hand and the card goes back to it.
    choose(centreY > trayTop + 8 && !wide ? null : gapUnder(centreX, centreY, 48));
    // Near an edge the line scrolls under the card.
    const box = root.current!.querySelector('.lu-scroll')!;
    const pull = (at: number, low: number, high: number) => (at < low + EDGE_PX ? at - low - EDGE_PX : at > high - EDGE_PX ? at - high + EDGE_PX : 0) / 5;
    if (wide) { const edge = box.getBoundingClientRect(); box.scrollLeft += pull(held.atX, edge.left, edge.right); }
    else if (held.left && centreY < trayTop) {
      const by = pull(centreY, 56, trayTop), at = table.current!.getBoundingClientRect();
      if ((by < 0 && at.top < 64) || (by > 0 && at.bottom > trayTop)) window.scrollBy({ top: by, behavior: 'instant' });
    }
    held.frame = requestAnimationFrame(carry);
  };
  const press = (event: PointerEvent<HTMLDivElement>) => {
    if (!card || busy.current || drag.current || event.button > 0) return;
    const home = seat.current!.getBoundingClientRect();
    drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, grabX: event.clientX - home.left, grabY: event.clientY - home.top, atX: event.clientX, atY: event.clientY, moving: false, left: false, frame: 0 };
    try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* the taps and keys still work */ }
  };
  const move = (event: PointerEvent<HTMLDivElement>) => {
    const held = drag.current;
    if (!held || held.id !== event.pointerId) return;
    held.atX = event.clientX; held.atY = event.clientY;
    if (held.moving || Math.hypot(held.atX - held.x, held.atY - held.y) < DRAG_PX) return;
    held.moving = true;
    setDragging(true);
    carry();
  };
  const drop = (event: PointerEvent<HTMLDivElement>, keep: boolean) => {
    const held = drag.current;
    if (!held || held.id !== event.pointerId) return;
    cancelAnimationFrame(held.frame);
    if (held.moving && keep) carry();
    cancelAnimationFrame(held.frame);
    drag.current = null;
    if (!held.moving) return;
    setDragging(false);
    if (keep && open.current !== null) { commit(true); return; }
    choose(null);
    const face = hand.current!;
    const from = face.style.transform;
    face.style.transform = '';
    if (!prefersReducedMotion()) face.animate([{ transform: from }, { transform: 'none' }], { duration: 200, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' });
  };

  /* Keys ------------------------------------------------------------------ */
  const key = (name: string): boolean => {
    if (!card || busy.current) return false;
    const last = line.length, now = open.current;
    const next = name === 'ArrowLeft' || name === 'ArrowUp' ? (now === null ? Math.floor(last / 2) : Math.max(0, now - 1))
      : name === 'ArrowRight' || name === 'ArrowDown' ? (now === null ? Math.ceil(last / 2) : Math.min(last, now + 1))
      : name === 'Home' ? 0 : name === 'End' ? last : null;
    if (next === null) return false;
    choose(next);
    return true;
  };
  const pressed = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); if (!event.repeat) commit(); }
    else if (event.key === 'Escape') choose(null);
    else if (key(event.key)) event.preventDefault();
  };
  // Left and right work from anywhere on the page that has no use for them; the card then takes the focus.
  useEffect(() => {
    if (!active || !card) return;
    const listen = (event: globalThis.KeyboardEvent) => {
      const target = event.target instanceof HTMLElement ? event.target : null;
      if (event.metaKey || event.ctrlKey || event.altKey || (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight')) return;
      if (target?.closest('input, textarea, select, [role="slider"], [contenteditable="true"], header, .lu-scroll') || document.querySelector('dialog[open], [aria-modal="true"]')) return;
      const box = table.current?.getBoundingClientRect();
      if (!box || box.bottom <= 0 || box.top >= window.innerHeight || !key(event.key)) return;
      event.preventDefault();
      hand.current?.focus({ preventScroll: true });
    };
    window.addEventListener('keydown', listen);
    return () => window.removeEventListener('keydown', listen);
  });
  // A gap chosen by key may be off screen on a long line.
  useEffect(() => { if (gap !== null && !drag.current) slot.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }, [gap]);

  // On a long line the score lands below the fold, so it is brought up. In a day's line it is already in view.
  useEffect(() => {
    if (finished) tray.current?.firstElementChild?.nextElementSibling?.scrollIntoView({ block: 'nearest', behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
  }, [finished]);

  // Where the friend put the last card, between the cards as they now stand. It steps aside once the next gap opens.
  const friendAt = (() => {
    const at = friend?.last;
    const home = at ? line.findIndex((item) => item.key === at.key) : -1;
    if (!at || home < 0 || gap !== null || finished) return null;
    return (((places - line.length) / 2 + (at.gap > home ? at.gap + 1 : at.gap)) / places) * 100;
  })();
  const spoken = gap === null ? 'Not placed yet'
    : [gap ? `after ${line[gap - 1].name}, ${formatDay(line[gap - 1].date)}` : '', gap < line.length ? `before ${line[gap].name}, ${formatDay(line[gap].date)}` : ''].filter(Boolean).join(' and ');

  return <div ref={root} className={`lu${dragging ? ' is-dragging' : ''}${card ? '' : ' is-over'}${finished ? ' is-finished' : ''}${gap === null && landing && landing.mark !== 'hit' ? ' is-correcting' : ''}`} style={{ '--places': places, '--cards': line.length } as CSSProperties}>
    <div className="lu-head">{head}</div>
    <div className="lu-scroll">
      <div ref={table} className={`lu-table${card ? ' is-open' : ''}`} onClick={click} onPointerMove={hover}>
        <Ruler span={span} line={line} places={places} gap={gap} fresh={landing?.key} />
        {card && line.length === 1 && gap === null ? <><span className="lu-hint is-before" aria-hidden="true">Before</span><span className="lu-hint is-after" aria-hidden="true">After</span></> : null}
        <ol ref={list} className={`lu-line${gap === null ? '' : ' is-parted'}`} aria-label="The line, oldest first">
          {line.map((item, index) => <Card key={item.key} release={item} index={index} mark={marks.get(item.key) ?? null} theirs={friend?.marks.get(item.key) ?? null} link={!card}
            fresh={landing?.key === item.key ? landing.mark : null} shift={gap === null ? 0 : index < gap ? -0.5 : 0.5} />)}
        </ol>
        {friendAt !== null ? <div key={friend!.last!.key} className={`lu-friend${landing && landing.mark !== 'hit' ? ' is-late' : ''}`} style={{ '--at': `${friendAt}%` } as CSSProperties} aria-hidden="true"><span>Friend</span></div> : null}
        {card && gap !== null ? <div ref={slot} className="lu-slot" style={{ ...labStyle(card.name, card.lab), '--g': gap } as CSSProperties} aria-hidden="true"><span>{card.name}</span></div> : null}
      </div>
    </div>
    <p className="sr-only" role="status">{nudge ? 'Choose a place first, with the arrow keys.' : ''}</p>
    {card ? <div ref={tray} className="lu-tray">
      <div className="lu-note">{note}</div>
      <div ref={seat} className="lu-seat">
        <div key={card.key} ref={hand} className={`lu-hand${landing ? ` is-dealt${landing.mark === 'hit' ? '' : ' is-late'}` : ''}`} style={labStyle(card.name, card.lab)}
          role="slider" tabIndex={0} aria-label={`${card.name}, ${card.lab}. Where it goes on the line`} aria-valuemin={0} aria-valuemax={line.length} aria-valuenow={gap ?? 0} aria-valuetext={spoken}
          onPointerDown={press} onPointerMove={move} onPointerUp={(event) => drop(event, true)} onPointerCancel={(event) => drop(event, false)} onKeyDown={pressed}>
          <LabMark lab={card.lab} name={card.name} className="lu-mark" />
          <p className="lu-name">{card.name}</p>
          <p className="lu-lab"><span>{card.lab}</span>{card.price !== null ? <span className="play-num">{formatMoney(card.price)} <small>/1M<span> tokens</span></small></span> : null}</p>
          <p className="lu-date" aria-hidden="true"><b>?</b></p>
        </div>
      </div>
      <button type="button" className="eco-btn eco-btn-primary lu-place" aria-disabled={gap === null} onClick={() => commit()}>Place it</button>
    </div> : <div ref={tray} className="lu-result"><div className="lu-note">{note}</div>{result}</div>}
  </div>;
}

/** The table before the browser knows the day: the same boxes, empty. */
export function LineupFrame({ span }: { span: Timeline }) {
  return <div className="lu" style={{ '--places': PLACES, '--cards': 0 } as CSSProperties}>
    <div className="lu-head"><h2>Card 1 of {LINEUP_CARDS}</h2><Blocks marks={Array.from({ length: LINEUP_CARDS }, () => null)} current={0} size="lg" /><span /></div>
    <div className="lu-scroll"><div className="lu-table"><Ruler span={span} line={[]} places={PLACES} gap={null} /></div></div>
    <div className="lu-tray"><div className="lu-note" /><div className="lu-seat"><div className="lu-hand" /></div><span className="eco-btn eco-btn-primary lu-place" aria-disabled="true">Place it</span></div>
  </div>;
}
