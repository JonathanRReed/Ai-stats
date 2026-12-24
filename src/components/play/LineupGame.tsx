import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { releasePool } from '../../lib/daily-deals';
import { puzzleNumber, type BlockMark, type GameData } from '../../lib/daily-game';
import {
  currentStreak, elapsed, endlessCard, gapSentence, isLineupBest, isLineupRun, judge, lineOf, LINEUP_LIVES, lineupFact, livesLeft, longestStreak, newLineupRun,
  placedRight, tieSentence, tightestCall, verdict, type LineupBest, type LineupRun,
} from '../../lib/daily-lineup';
import { challengeText, friendLine, friendOnCard, versusLine } from '../../lib/friend-picks';
import { timelineFor, type Release } from '../../lib/daily-month';
import { dailyResultText, emptyPairsStats, isPairsStats, lineupStatus, recordPairsDay, totalMoment, type LineupPlay, type PairsStats } from '../../lib/daily-set';
import Blocks from './Blocks';
import LineupBoard, { type Landing } from './LineupBoard';
import ResultActions, { CopyResult, type NextDaily, type SetEnd } from './ResultActions';
import { askedNames, endlessReleases, loadLineup } from './day-state';
import { feel } from './juice';
import SharePicture from './SharePicture';
import Versus from './Versus';
import { dailyPicture, PLAY_ADDRESS } from './share-picture';
import { announceStore, daySlot, formatIndex, formatMoney, labStyle, readDay, readJson, readStore, writeStore } from './play-utils';
import { prefersReducedMotion } from './use-play';

/** The last card lands, and slides home if it must, before the score takes the hand's place. */
const END_MS = { hit: 700, missed: 1150 };
const STATS_KEY = 'stats:lineup', BEST_KEY = 'stats:lineup-endless', RUN_KEY = 'lineup:run', VIEW_KEY = 'lineup:view';
const FORMAT = { index: formatIndex, price: formatMoney };

/** Every card dealt so far, and where the game stands with it. */
function useLine(pool: Release[], keys: string[], marks: BlockMark[]) {
  const byKey = useMemo(() => new Map(pool.map((item) => [item.key, item])), [pool]);
  return useMemo(() => {
    // A release that has left the data since a finished game has nothing to draw.
    const dealt = keys.map((key) => byKey.get(key));
    const placed = dealt.slice(0, marks.length + 1).filter((item): item is Release => Boolean(item));
    return {
      byKey, line: lineOf(placed), card: dealt[marks.length + 1] ?? null,
      markOf: new Map(marks.map((mark, step) => [keys[step + 1], mark])), last: marks.length ? dealt[marks.length] ?? null : null,
    };
  }, [byKey, keys, marks]);
}

/** A tie says it was one; otherwise the card's distance from its neighbours. */
const landed = (line: Release[], last: Release, off: number | null): string => (off ? null : tieSentence(line, last)) ?? gapSentence(line, last);

/** What the last card taught. Before the first, the question itself. */
function Note({ pool, line, last, off, card, asked, friend }: { pool: Release[]; line: Release[]; last: Release | null; off: number | null; card: Release | null; asked: string[]; friend?: { off: number | null } | null }) {
  if (!last) return card && line.length ? <><p className="lu-ask">Did <b style={labStyle(card.name, card.lab)}>{card.name}</b> come out before or after <b style={labStyle(line[0].name, line[0].lab)}>{line[0].name}</b>?</p>{friend ? <p><span>You’ll see your friend’s pick after each of yours.</span></p> : null}</> : null;
  return <p>
    {off !== null ? <strong className={off ? 'is-miss' : 'is-hit'}>{verdict({ off })}</strong> : null} {landed(line, last, off)}{' '}
    {friend && friend.off !== null && off !== null ? <strong>{friendOnCard(off, friend.off)}</strong> : <span>{lineupFact(pool, last, FORMAT, asked)}</span>}
  </p>;
}

/** How far out the last pick was, worked out again from what was stored. */
const lastOff = (byKey: ReadonlyMap<string, Release>, keys: string[], pick: number | undefined): number | null => {
  const cards = keys.map((key) => byKey.get(key));
  const card = cards.pop();
  return pick === undefined || !card || cards.some((item) => !item) ? null : judge(lineOf(cards as Release[]), card, pick).off;
};

type Props = { data: GameData; day: number; archive: boolean; url: string; active: boolean;
  /** A friend's gap for each card. Each shows only once this player has placed the same card. */
  friend: number[] | null; next: NextDaily; end: SetEnd };

/** Eight releases to put in order a day, then an endless line with three lives. */
export default function LineupGame(props: Props) {
  // This component only renders in the browser once the day is known, so storage is safe to read here.
  const [endless, setEndless] = useState(() => !props.archive && !props.friend && readStore(VIEW_KEY) === 'endless');
  const [moved, setMoved] = useState(false);
  const show = (value: boolean) => { writeStore(VIEW_KEY, value ? 'endless' : 'daily', false); setEndless(value); setMoved(true); };
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (moved) (root.current?.querySelector<HTMLElement>('.lu-hand') ?? root.current?.querySelector('h2'))?.focus({ preventScroll: true });
  }, [endless, moved]);
  return <div ref={root} className="play-anchor">
    {endless ? <Endless {...props} onDaily={() => show(false)} /> : <Daily {...props} onEndless={() => show(true)} />}
  </div>;
}

function Daily({ data, day, archive, url, active, friend, next, end, onEndless }: Props & { onEndless: () => void }) {
  const pool = releasePool(data);
  const span = useMemo(() => timelineFor(pool), [pool]);
  const [play, setPlay] = useState<LineupPlay>(() => loadLineup(data, day, archive));
  const [stats, setStats] = useState<PairsStats | null>(() => readJson<PairsStats | null>(STATS_KEY, null, isPairsStats));
  const [bestBefore] = useState(() => stats?.best ?? 0);
  const asked = useMemo(() => askedNames(data, day, archive), [data, day, archive]);
  const total = play.keys.length - 1;
  const done = play.marks.length >= total;
  /** False while the last card is still landing. */
  const [ended, setEnded] = useState(done);
  const [finishedHere, setFinishedHere] = useState(false);
  const score = useRef<HTMLHeadingElement>(null);
  const { byKey, line, card, markOf, last } = useLine(pool, play.keys, play.marks);
  const latest = useRef(play);

  // Pins the day's cards for this browser, so a rebuild cannot swap one in mid-game.
  const [dealt] = useState(play);
  useEffect(() => {
    if (readDay('lineup', day, archive) === null) writeStore(daySlot('lineup', day, archive), JSON.stringify(dealt), false);
  }, [day, archive, dealt]);

  const place = (gap: number): (() => Landing) | null => {
    const now = latest.current;
    // The card on screen must be the one the saved game is waiting for.
    if (!card || now.keys[now.marks.length + 1] !== card.key) return null;
    const { mark } = judge(line, card, gap);
    const nextPlay: LineupPlay = { ...now, picks: [...now.picks, gap], marks: [...now.marks, mark] };
    latest.current = nextPlay;
    writeStore(daySlot('lineup', day, archive), JSON.stringify(nextPlay), false);
    const over = nextPlay.marks.length >= total;
    if (over && !archive) {
      const record = recordPairsDay(readJson(STATS_KEY, emptyPairsStats(), isPairsStats), day, placedRight(nextPlay.marks));
      writeStore(STATS_KEY, JSON.stringify(record), false);
      setStats(record);
    }
    return () => {
      setPlay(nextPlay);
      const rest = prefersReducedMotion() ? 0 : mark === 'hit' ? END_MS.hit : END_MS.missed;
      if (over) window.setTimeout(() => { setEnded(true); setFinishedHere(true); }, rest);
      // The squares turn once the card has landed.
      window.setTimeout(announceStore, over ? rest : 0);
      return { key: card.key, mark };
    };
  };
  const right = placedRight(play.marks);
  useEffect(() => {
    if (!finishedHere) return;
    score.current?.focus({ preventScroll: true });
    feel(totalMoment(right, total), score.current);
  }, [finishedHere, right, total]);

  if (total < 1) return <p className="play-empty">No line to build: too few releases have a recorded date.</p>;

  const status = lineupStatus(play);
  // A friend's picks only open on the day's saved cards, so every one of them is known here.
  const theirs = friend ? friendLine(play.keys.map((key) => byKey.get(key)!), friend).slice(0, play.marks.length) : null;
  const friendMarks = theirs?.map((placed) => placed.mark) ?? null;
  const latestOff = theirs?.at(-1)?.off ?? null;
  const challenge = ended ? challengeText({ game: 'lineup', day, cards: play.keys, picks: play.picks, dealt: data.dealt?.lineup }, url) : null;
  const tight = ended ? tightestCall(play.keys.flatMap((key) => byKey.get(key) ?? []), play.keys.every((key) => byKey.has(key)) ? play.marks : []) : null;
  const off = done && ended && !finishedHere ? null : lastOff(byKey, play.keys.slice(0, play.marks.length + 1), play.picks.at(-1));
  const later = play.keys.slice(play.marks.length + 1).flatMap((key) => byKey.get(key)?.name ?? []);
  const note = <Note pool={pool} line={line} last={last} off={off} card={card} asked={[...asked, ...later]} friend={friend && { off: latestOff }} />;
  return <>
    <Live line={line} last={last} off={off} fresh={play.marks.length > dealt.marks.length} friend={latestOff} />
    <LineupBoard span={span} line={line} marks={markOf} card={card}
      friend={friendMarks && { marks: new Map(friendMarks.map((mark, step) => [play.keys[step + 1], mark])), last: last && latestOff ? { key: last.key, gap: friend![play.marks.length - 1] } : null }} onPlace={place} active={active} finished={finishedHere} note={done && ended && !finishedHere ? null : note}
      head={<>
        <h2 tabIndex={-1} className={ended ? 'play-game-name' : undefined} data-game="lineup">{ended ? (archive ? `Archive line #${puzzleNumber(day)}` : `Line #${puzzleNumber(day)}`) : `${archive ? 'Archive card' : 'Card'} ${Math.min(play.marks.length + (card ? 1 : 0), total)} of ${total}`}</h2>
        {friendMarks ? <Versus mine={status.marks} theirs={friendMarks} current={ended ? undefined : play.marks.length}>You{play.marks.length ? <> <b>{right}</b><span className="sr-only"> right</span></> : null}</Versus>
          : <Blocks marks={status.marks} current={ended ? undefined : play.marks.length} size="lg" />}
        {ended || archive || friend ? null : <button type="button" className="play-text-button" onClick={onEndless}>Endless line</button>}
      </>}
      result={ended ? <>
        <section className="lu-score">
          <h3 ref={score} tabIndex={-1} className={`play-total${right >= total ? ' is-perfect' : ''}`}><span className="play-num">{right}</span> <small>of {total}</small></h3>
          {!archive && bestBefore > 0 && right > bestBefore ? <p className="play-new-best">New best day</p> : null}
          {friendMarks ? <p className={`play-set-line${right > placedRight(friendMarks) ? '' : ' is-behind'}`}>{versusLine(right, placedRight(friendMarks))}</p> : end ? <p className="play-set-line">{end.line}</p> : null}
          {tight ? <p className="lu-tight">Tightest call: <b style={labStyle(tight.card.name, tight.card.lab)}>{tight.card.name}</b>, {elapsed(tight.days)} from {tight.neighbour.name}.</p> : null}
        </section>
        <ResultActions result={archive ? null : dailyResultText('lineup', day, status, url)} picture={archive ? null : dailyPicture('lineup', day, status)} next={next} end={end}>
          {challenge ? <CopyResult result={challenge} label={friend ? 'Send yours back' : 'Challenge a friend'} /> : null}
          {archive ? null : <button type="button" className={`eco-btn ${next || end?.share ? 'eco-btn-secondary' : 'eco-btn-primary'}`} onClick={onEndless}>Endless line</button>}
        </ResultActions>
        {!archive && stats?.played ? <Stats rows={[['Days played', String(stats.played)], ['Average', (stats.right / stats.played).toFixed(1)], ['Best day', String(stats.best)]]} /> : null}
      </> : null} />
  </>;
}

const Stats = ({ rows }: { rows: Array<[string, ReactNode]> }) =>
  <dl className="play-stats-inline">{rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>;

/** Reads out the answer just given. The next card takes the focus and says its own name. Quiet when a saved game opens. */
function Live({ line, last, off, fresh, friend = null }: { line: Release[]; last: Release | null; off: number | null; fresh: boolean; friend?: number | null }) {
  return <p className="sr-only" role="status" aria-live="polite">
    {fresh && last && off !== null ? `${verdict({ off })} ${landed(line, last, off)}${friend === null ? '' : ` ${friendOnCard(off, friend)}`}` : ''}
  </p>;
}

const freshRun = (pool: Release[]): LineupRun | null => newLineupRun(pool, Math.floor(Math.random() * 0x7fffffff));

function Endless({ data, day, archive, url, active, onDaily }: Props & { onDaily: () => void }) {
  const pool = releasePool(data);
  const span = useMemo(() => timelineFor(pool), [pool]);
  const asked = useMemo(() => askedNames(data, day, archive), [data, day, archive]);
  const open = useMemo(() => endlessReleases(data, day, archive), [data, day, archive]);
  // A run in progress is kept across visits, down to the card in hand.
  const [run, setRun] = useState<LineupRun | null>(() => {
    const known = new Set(pool.map((item) => item.key));
    return readJson<LineupRun | null>(RUN_KEY, null, (value): value is LineupRun => isLineupRun(value, (key) => known.has(key))) ?? freshRun(open);
  });
  const [best, setBest] = useState<LineupBest>(() => readJson(BEST_KEY, { placed: 0, streak: 0 }, isLineupBest));
  const [bestBefore, setBestBefore] = useState(best.placed);
  const [pick, setPick] = useState<number | null>(null);
  const [ended, setEnded] = useState(false);
  const latest = useRef(run);
  const score = useRef<HTMLHeadingElement>(null);
  const { byKey, line, card, markOf, last } = useLine(pool, run?.keys ?? [], run?.marks ?? []);
  useEffect(() => { if (run && !run.marks.length) writeStore(RUN_KEY, JSON.stringify(run), false); }, [run]);

  const place = (gap: number): (() => Landing) | null => {
    const now = latest.current;
    if (!now || !card || now.keys[now.marks.length + 1] !== card.key) return null;
    const { mark } = judge(line, card, gap);
    const marks = [...now.marks, mark];
    const alive = livesLeft(marks) > 0;
    const following = alive ? endlessCard(open, now.seed, lineOf([...line, card]), card) : null;
    const nextRun: LineupRun = { seed: now.seed, marks, keys: following ? [...now.keys, following.key] : now.keys };
    latest.current = nextRun;
    // A finished run is not kept: coming back deals a new one.
    writeStore(RUN_KEY, following ? JSON.stringify(nextRun) : '', false);
    const record = { placed: Math.max(best.placed, placedRight(marks)), streak: Math.max(best.streak, longestStreak(marks)) };
    writeStore(BEST_KEY, JSON.stringify(record), false);
    return () => {
      setRun(nextRun); setBest(record); setPick(gap);
      if (!following) window.setTimeout(() => setEnded(true), prefersReducedMotion() ? 0 : mark === 'hit' ? END_MS.hit : END_MS.missed);
      return { key: card.key, mark };
    };
  };
  useEffect(() => { if (ended) score.current?.focus({ preventScroll: true }); }, [ended]);
  const again = () => {
    const dealt = freshRun(open);
    latest.current = dealt;
    setRun(dealt); setEnded(false); setPick(null); setBestBefore(best.placed);
  };

  if (!run) return <p className="play-empty">No line to build: too few releases have a recorded date.</p>;
  const placed = placedRight(run.marks), lives = livesLeft(run.marks);
  const words = [`AI Stats Line up · endless · ${placed} placed`, url].join('\n');
  const off = pick === null ? null : lastOff(byKey, run.keys.slice(0, run.marks.length + 1), pick);
  return <>
    <Live line={line} last={last} off={off} fresh={pick !== null} />
    <LineupBoard key={run.seed} span={span} line={line} marks={markOf} card={card} onPlace={place} active={active} finished={ended}
      note={<Note pool={pool} line={line} last={last} off={off} card={card} asked={card ? [...asked, card.name] : asked} />}
      head={<>
        <h2 tabIndex={-1}>Endless line</h2>
        <dl className="lu-tally">
          <div><dt>Lives</dt><dd><span className="lu-lives" aria-hidden="true">{Array.from({ length: LINEUP_LIVES }, (_, index) => <i key={index} className={index < lives ? 'is-left' : undefined} />)}</span><span className="sr-only">{lives} of {LINEUP_LIVES}</span></dd></div>
          <div><dt>Placed</dt><dd>{placed}</dd></div>
          <div><dt>Streak</dt><dd>{currentStreak(run.marks)}</dd></div>
          <div><dt>Best</dt><dd>{best.placed}</dd></div>
        </dl>
        <button type="button" className="play-text-button" onClick={onDaily}>Daily</button>
      </>}
      result={ended ? <>
        <section className="lu-score">
          <h3 ref={score} tabIndex={-1} className="play-total"><span className="play-num">{placed}</span> <small>placed</small></h3>
          {bestBefore > 0 && placed > bestBefore ? <p className="play-new-best">New best</p> : null}
        </section>
        <div className="play-result-actions">
          <button type="button" className="eco-btn eco-btn-primary" onClick={again}>Play again</button>
          <CopyResult result={words} />
          {placed ? <SharePicture text={words}
            picture={{ rows: [{ name: 'Endless line up', accent: '--play-game-lineup', score: String(placed), marks: run.marks.slice(-20) }], address: PLAY_ADDRESS, file: `ai-stats-line-up-${placed}` }} /> : null}
        </div>
        <Stats rows={[['Best', best.placed], ['Streak this run', longestStreak(run.marks)], ['Best streak', best.streak]]} />
      </> : null} />
  </>;
}
