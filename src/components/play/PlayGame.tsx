import { useEffect, useState } from 'react';
import { MAX_GUESSES, utcDayIndex, type GameData } from '../../lib/daily-game';
import GuessGame from './GuessGame';
import HigherLowerGame from './HigherLowerGame';
import PlaceGame from './PlaceGame';
import { dailyDone, readStore, STORE_EVENT, writeStore } from './play-utils';

import '../../styles/play.css';

type Mode = 'higher' | 'name' | 'place';
type Props = { data: GameData; url: string };

const HASH: Record<Mode, string> = { higher: '', name: '#name', place: '#place' };
const LABEL: Record<Mode, string> = { higher: 'Higher or lower', name: 'Name the dot', place: 'Place the release' };

/** The /play island. Everything random or dated renders only after mount, so server HTML never disagrees with the client. */
export default function PlayGame({ data, url }: Props) {
  const [day, setDay] = useState<number | null>(null);
  const [mode, setMode] = useState<Mode>('higher');
  // A mode stays mounted once opened, so switching tabs keeps a run in progress.
  const [opened, setOpened] = useState<Mode[]>(['higher']);
  const [done, setDone] = useState({ name: false, place: false });
  const placeAvailable = data.placeable.length > 0;
  const modes: Mode[] = placeAvailable ? ['higher', 'name', 'place'] : ['higher', 'name'];

  const show = (next: Mode) => {
    setMode(next);
    setOpened((current) => (current.includes(next) ? current : [...current, next]));
  };

  useEffect(() => {
    setDay(utcDayIndex(new Date()));
    // A link's hash wins; otherwise the game played last opens again.
    const fromHash = () => {
      const hash = window.location.hash || (readStore('mode') === 'name' ? '#name' : readStore('mode') === 'place' ? '#place' : '');
      show(hash === '#name' ? 'name' : hash === '#place' && placeAvailable ? 'place' : 'higher');
    };
    fromHash();
    window.addEventListener('hashchange', fromHash);
    return () => window.removeEventListener('hashchange', fromHash);
  }, [placeAvailable]);

  useEffect(() => {
    if (day === null) return;
    const check = () => setDone(dailyDone(day, MAX_GUESSES));
    check();
    window.addEventListener(STORE_EVENT, check);
    return () => window.removeEventListener(STORE_EVENT, check);
  }, [day]);

  const choose = (next: Mode) => {
    show(next);
    writeStore('mode', next);
    try { window.history.replaceState(null, '', HASH[next] || window.location.pathname + window.location.search); } catch { /* history unavailable */ }
  };

  return <div className="play-root" data-ready={day !== null || undefined}>
    <div className="play-modes" role="group" aria-label="Game">
      {modes.map((item) => {
        const finished = item !== 'higher' && done[item];
        return <button key={item} type="button" aria-pressed={mode === item} onClick={() => choose(item)}>
          {LABEL[item]}{finished ? <span className="play-mode-done"><span aria-hidden="true">✓</span><span className="sr-only">, done today</span></span> : null}
        </button>;
      })}
    </div>

    <div className="play-panel" hidden={mode !== 'higher'}>
      <HigherLowerGame data={data} url={url} active={mode === 'higher'} />
    </div>
    {day !== null && opened.includes('name') ? <div className="play-panel" hidden={mode !== 'name'}><GuessGame data={data} day={day} url={url} /></div> : null}
    {day !== null && opened.includes('place') ? <div className="play-panel" hidden={mode !== 'place'}><PlaceGame data={data} day={day} url={url} /></div> : null}
  </div>;
}
