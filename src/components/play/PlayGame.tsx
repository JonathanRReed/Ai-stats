import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { dataForDay, releasePool } from '../../lib/daily-deals';
import { utcDayIndex, type GameData } from '../../lib/daily-game';
import { timelineFor } from '../../lib/daily-month';
import { DAILY_IDS, DAILY_NAMES, PLACE_ROUNDS, SET_FIRST, SET_THIRD, todayShareText, type DailyId } from '../../lib/daily-set';
import { friendHash, type FriendPicks } from '../../lib/friend-picks';
import { streakLine, type SetStreak } from '../../lib/daily-streak';
import { parseBest } from '../../lib/higher-lower';
import BudgetGame, { BudgetFrame } from './BudgetGame';
import DailyPairsGame from './DailyPairsGame';
import DotsGame, { DotsFrame } from './DotsGame';
import GuessGame, { GuessFrame } from './GuessGame';
import HigherLowerGame from './HigherLowerGame';
import { LineupFrame } from './LineupBoard';
import LineupGame from './LineupGame';
import MonthGame from './MonthGame';
import PlaceGame from './PlaceGame';
import PlaceRound from './PlaceRound';
import TodaySet, { type Mode } from './TodaySet';
import type { NextDaily, SetEnd } from './ResultActions';
import { availableDailies, countDay, gameOn, gamesOn, loadStreak, openFriendLink, readStatuses, type DayStatuses } from './day-state';
import { readStore, STORE_EVENT, writeStore } from './play-utils';
import { todayPicture } from './share-picture';

import '../../styles/play.css';
import '../../styles/play-budget.css';

type Props = { data: GameData; url: string };

/** Stored as `mode`, or a link's hash, which may carry more after the game's name. "higher" is what the endless game was called when it was the only Higher or lower. */
const modeFrom = (value: string | null): Mode | null =>
  value === 'higher' || value === 'endless' || value?.startsWith('endless-') ? 'endless' : DAILY_IDS.find((id) => value === id || value?.startsWith(`${id}-`)) ?? null;
/** What a round in a blank frame can be asked to do: nothing. */
const nothing = () => {};
const INERT = { locked: null, fresh: false, takeFocus: false, onLock: nothing, onward: { label: '', go: nothing } };
/** The last game opened, and the day it was opened on. A new day starts on the first game of its set. */
const MODE_KEY = 'mode', MODE_DAY_KEY = 'mode-day';
const lastMode = (today: number): string | null => (Number(readStore(MODE_DAY_KEY) ?? NaN) === today ? readStore(MODE_KEY) : null);
const hashOf = (mode: Mode): string => (mode === 'pairs' ? '' : `#${mode}`);

/** The /play island. Everything random or dated renders only after mount, so server HTML never disagrees with the client. */
export default function PlayGame({ data, url }: Props) {
  const [today, setToday] = useState<number | null>(null);
  /** The archive day on screen; null while today is. */
  const [past, setPast] = useState<number | null>(null);
  const [newDay, setNewDay] = useState<number | null>(null);
  /** The picks a friend's link brought, for one game of one day. Kept only while the page is open. */
  const [friend, setFriend] = useState<FriendPicks | null>(null);
  const [notice, setNotice] = useState('');
  /** Today as this page has it, for a link opened later. */
  const loaded = useRef<number | null>(null);
  /** Counts days loaded while the page stays open, to deal the games afresh. */
  const [loads, setLoads] = useState(0);
  const [mode, setMode] = useState<Mode>('pairs');
  // A mode stays mounted once opened, so switching keeps a run in progress.
  const [opened, setOpened] = useState<Mode[]>([]);
  const [statuses, setStatuses] = useState<DayStatuses | null>(null);
  const [streak, setStreak] = useState<SetStreak | null>(null);
  const [endlessBest, setEndlessBest] = useState(0);
  const dailies = useMemo(() => availableDailies(data), [data]);
  const day = past ?? today;
  /** The archive day on screen, for a link that names a game but no day. */
  const shownPast = useRef(past);
  shownPast.current = past;
  const archive = past !== null;
  /** The day's three and its extras. Until the browser knows the day, every game that could be the third stands in both rows and play.css shows the right one. */
  const games = useMemo(() => {
    if (day !== null) return gamesOn(data, day, archive);
    const thirds = SET_THIRD.filter((id) => dailies.includes(id));
    return { set: [...SET_FIRST.filter((id) => dailies.includes(id)), ...thirds], more: thirds };
  }, [data, dailies, day, archive]);
  /** What the day's games are played on. The endless game reads today's data. */
  const dayData = day === null ? data : dataForDay(data, day);

  /** Opens a game, or what stands in for it on a day that does not hold it. */
  const show = useCallback((next: Mode, on: number, current: number): Mode => {
    const usable = next === 'endless' ? next : gameOn(gamesOn(data, on, on !== current), next);
    setMode(usable);
    setOpened((open) => (open.includes(usable) ? open : [...open, usable]));
    return usable;
  }, [data]);

  useEffect(() => {
    const now = loaded.current = utcDayIndex(new Date());
    setToday(now);
    // A link's hash wins; otherwise the game played last today opens again.
    const fromHash = () => {
      const current = loaded.current ?? now, visit = openFriendLink(data, window.location.hash, current);
      setFriend(visit?.friend ?? null);
      setNotice(visit?.notice ?? '');
      if (visit) setPast(visit.day === current ? null : visit.day);
      const wanted = modeFrom(window.location.hash.slice(1) || lastMode(current)) ?? 'pairs';
      show(wanted, visit?.day ?? shownPast.current ?? current, current);
    };
    fromHash();
    window.addEventListener('hashchange', fromHash);
    return () => window.removeEventListener('hashchange', fromHash);
  }, [data, show]);

  useEffect(() => {
    if (today === null || day === null) return;
    let current = loadStreak(today);
    const check = () => {
      const next = readStatuses(data, day, archive);
      setStatuses(next);
      setEndlessBest(parseBest(readStore('stats:streak')));
      // Only a daily finished on today's page counts; an archive play never does.
      if (!archive && DAILY_IDS.some((id) => next[id].state === 'done')) current = countDay(current, today);
      setStreak(current);
    };
    check();
    window.addEventListener(STORE_EVENT, check);
    return () => window.removeEventListener(STORE_EVENT, check);
  }, [data, today, day, archive]);

  // A page left open past midnight offers the new set; it never swaps a game out from under the player.
  useEffect(() => {
    if (today === null) return;
    const check = () => { const now = utcDayIndex(new Date()); if (now > today) setNewDay(now); };
    const timer = window.setInterval(check, 15_000);
    document.addEventListener('visibilitychange', check);
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', check); };
  }, [today]);

  const friendIn = (game: Mode, on: number | null): FriendPicks | null => (friend && friend.game === game && friend.day === on ? friend : null);
  /** The address names what is on screen, a friend's picks included, so a reload opens the same thing. */
  const address = (next: Mode, on: number | null) => {
    const theirs = friendIn(next, on);
    try { window.history.replaceState(null, '', (theirs ? friendHash(theirs) : hashOf(next)) || window.location.pathname + window.location.search); } catch { /* history unavailable */ }
  };
  const choose = (next: Mode, on = day) => {
    if (on === null || today === null) return;
    const opening = show(next, on, today);
    setNotice('');
    writeStore(MODE_KEY, opening === 'endless' ? 'higher' : opening, false);
    writeStore(MODE_DAY_KEY, String(today));
    address(opening, on);
  };
  const setDone = Boolean(statuses) && games.set.every((id) => statuses![id].state === 'done');
  /** What a finished game offers: the next of the set, then, once that is done, an extra nobody has to play. */
  const nextAfter = (id: DailyId): NextDaily => {
    const next = [...games.set, ...(setDone ? games.more : [])].find((other) => other !== id && statuses?.[other].state !== 'done');
    return next ? { id: next, label: DAILY_NAMES[next], extra: setDone, go: () => { choose(next); window.scrollTo({ top: 0 }); } } : null;
  };
  const showDay = (value: number) => {
    setStatuses(null);
    setPast(value === today ? null : value);
    setNotice('');
    // The endless game belongs to no day, so picking one goes to that day's first game. A game the day does not hold gives way to one it does.
    const stays = mode === 'endless' ? value === today : gameOn(gamesOn(data, value, value !== today), mode) === mode;
    if (!stays) choose(mode === 'endless' ? 'pairs' : mode, value);
    else if (friend) address(mode, value);
  };
  const loadNewDay = () => {
    if (newDay === null) return;
    setStatuses(null);
    setPast(null);
    loaded.current = newDay;
    setToday(newDay);
    setNewDay(null);
    setNotice('');
    setOpened([]);
    address(show('pairs', newDay, newDay), newDay);
    setLoads((count) => count + 1);
  };

  const daily = (id: DailyId) => day !== null && opened.includes(id);
  const theirs = (game: DailyId) => friendIn(game, day)?.picks ?? null;
  const finished = [...games.set, ...games.more];
  const share = today !== null && !archive && statuses ? todayShareText(today, statuses, url, finished) : null;
  const end: SetEnd = streak?.current && !archive && share ? { line: streakLine(streak, setDone), share: setDone ? share : null, picture: setDone ? todayPicture(today!, statuses!, finished) : null } : null;

  // A finished game carries the day's copy button itself, so the header leaves its own out there.
  const carried = setDone && mode !== 'endless' && statuses![mode].state === 'done';

  return <div className="play-root" data-ready={today !== null || undefined} data-loaded={streak !== null || undefined}>
    <TodaySet games={games} mode={mode} onMode={choose} today={today} day={day} onDay={showDay} statuses={statuses ?? {}} streak={streak}
      endlessBest={endlessBest} share={carried ? null : share} newDay={newDay} onLoadNewDay={loadNewDay} />
    <p className="sr-only" role="status">{notice}</p>
    {notice ? <p className="play-notice" aria-hidden="true">{notice}</p> : null}

    {/* The first daily is in the server HTML, so its boxes are reserved before the browser deals it. */}
    <div className="play-panel" hidden={mode !== 'pairs'} data-frame={today === null ? 'pairs' : undefined}>
      <DailyPairsGame key={past ?? `today-${loads}`} data={dayData} day={day} archive={archive} url={url} active={mode === 'pairs'} friend={theirs('pairs')} next={nextAfter('pairs')} end={end} onEndless={() => choose('endless')} />
    </div>
    {/* Until the browser knows the day, the HTML holds a blank frame for every other game too. The
        pre-paint script's data-play-hash says which one shows, so a link opens in its final shape. */}
    {today === null ? <>
      {dailies.includes('dots') ? <div className="play-panel" data-frame="dots"><div className="play-anchor"><DotsFrame data={data} /></div></div> : null}
      {dailies.includes('name') ? <div className="play-panel" data-frame="name"><div className="play-anchor"><GuessFrame data={data} /></div></div> : null}
      {dailies.includes('place') ? <div className="play-panel" data-frame="place"><div className="play-anchor">
        <PlaceRound {...INERT} data={data} target={null} hinted={false} onHint={nothing} title={`Release 1 of ${PLACE_ROUNDS}`}
          progress={{ marks: Array.from({ length: PLACE_ROUNDS }, () => null), current: 0 }} />
      </div></div> : null}
      {dailies.includes('lineup') ? <div className="play-panel" data-frame="lineup"><div className="play-anchor"><LineupFrame span={timelineFor(releasePool(data))} /></div></div> : null}
      {dailies.includes('budget') ? <div className="play-panel" data-frame="budget"><BudgetFrame /></div> : null}
      <div className="play-panel" data-frame="endless"><HigherLowerGame data={data} url={url} active={false} frame /></div>
      <div className="play-frames-end" hidden />
    </> : null}
    {daily('dots') ? <div className="play-panel" hidden={mode !== 'dots'}><DotsGame key={day} data={dayData} day={day!} archive={archive} url={url} active={mode === 'dots'} next={nextAfter('dots')} end={end} /></div> : null}
    {daily('name') ? <div className="play-panel" hidden={mode !== 'name'}><GuessGame key={day} data={dayData} day={day!} archive={archive} url={url} next={nextAfter('name')} end={end} /></div> : null}
    {daily('place') ? <div className="play-panel" hidden={mode !== 'place'}><PlaceGame key={day} data={dayData} day={day!} archive={archive} url={url} next={nextAfter('place')} end={end} /></div> : null}
    {daily('month') ? <div className="play-panel" hidden={mode !== 'month'}><MonthGame key={day} data={dayData} day={day!} archive={archive} url={url} next={nextAfter('month')} end={end} /></div> : null}
    {daily('lineup') ? <div className="play-panel" hidden={mode !== 'lineup'}><LineupGame key={`${day}${theirs('lineup') ? '-friend' : ''}`} data={dayData} day={day!} archive={archive} url={url} active={mode === 'lineup'} friend={theirs('lineup')} next={nextAfter('lineup')} end={end} /></div> : null}
    {daily('budget') ? <div className="play-panel" hidden={mode !== 'budget'}><BudgetGame key={day} data={dayData} day={day!} archive={archive} url={url} active={mode === 'budget'} next={nextAfter('budget')} end={end} /></div> : null}
    {opened.includes('endless') ? <div className="play-panel" hidden={mode !== 'endless'}><HigherLowerGame data={data} url={url} active={mode === 'endless'} /></div> : null}
  </div>;
}
