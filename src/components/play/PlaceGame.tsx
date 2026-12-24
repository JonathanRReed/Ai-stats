import { useEffect, useMemo, useRef, useState } from 'react';
import { candidatesByKey, placePool } from '../../lib/daily-deals';
import { placementError, placementScore, PLACE_MAX, puzzleNumber, type GameCandidate, type GameData } from '../../lib/daily-game';
import {
  dailyResultText, emptyPlaceStats, formatScore, isPlaceStats, placeStatus, recordPlaceDay, totalMoment, totalScore, type PlacePlay, type PlaceStats,
} from '../../lib/daily-set';
import { practiceTarget } from '../../lib/practice-game';
import Blocks from './Blocks';
import FactLine from './FactLine';
import PlaceRound, { PlaceChart } from './PlaceRound';
import ResultActions, { type NextDaily, type SetEnd } from './ResultActions';
import { loadPlace } from './day-state';
import { announceStore, daySlot, formatIndex, labStyle, readDay, readJson, readStore, writeStore } from './play-utils';
import { feel } from './juice';
import { dailyPicture } from './share-picture';
import { prefersReducedMotion, REVEAL_MS, showRound, useCountUp } from './use-play';

type Practice = { number: number; target: GameCandidate; pick: number | null; hinted: boolean };
type Props = { data: GameData; day: number; archive: boolean; url: string; next: NextDaily; end: SetEnd };

/** The day's total, counted up once when the fifth release is behind you. */
function Total({ score, fresh }: { score: number; fresh: boolean }) {
  const shown = useCountUp(score, fresh);
  return <span className="play-num">{formatScore(Math.round(shown))}</span>;
}

/** The day's five releases, then as many practice releases as the player wants. */
export default function PlaceGame({ data, day, archive, url, next, end }: Props) {
  const pool = useMemo(() => placePool(data), [data]);
  const byKey = useMemo(() => candidatesByKey(data), [data]);
  // This component only renders in the browser once the day is known, so storage is safe to read here.
  const [play, setPlay] = useState<PlacePlay>(() => loadPlace(data, day, archive));
  /** The release whose score is on screen, until the player moves on. */
  const [showing, setShowing] = useState<number | null>(null);
  const [chosen, setChosen] = useState(0);
  const [practice, setPractice] = useState<Practice | null>(null);
  const [stats, setStats] = useState<PlaceStats | null>(() => readJson<PlaceStats | null>('stats:place', null, isPlaceStats));
  // On a first-ever release the lab's earlier models come marked, free, to show what there is to go on.
  const [newcomer] = useState(() => !stats?.played);
  const [moved, setMoved] = useState(false);
  const recent = useRef<string[]>([]);
  const root = useRef<HTMLDivElement>(null);
  const total = useRef<HTMLHeadingElement>(null);

  const index = showing ?? play.picks.length;
  const done = index >= play.keys.length;

  // Pins the day's five for this browser, so a rebuild cannot swap a release mid-game.
  const [dealt] = useState(play);
  useEffect(() => {
    if (readDay('place5', day, archive) === null) writeStore(daySlot('place5', day, archive), JSON.stringify(dealt), false);
    if (!archive && dealt.keys[0] && readStore(`answer:place:${day}`) === null) writeStore(`answer:place:${day}`, dealt.keys[0], false);
  }, [day, archive, dealt]);

  const save = (nextPlay: PlacePlay, announce: boolean) => {
    writeStore(daySlot('place5', day, archive), JSON.stringify(nextPlay), announce);
    setPlay(nextPlay);
  };

  const lock = (value: number) => {
    const step = play.picks.length;
    const target = byKey.get(play.keys[step])!;
    const nextPlay: PlacePlay = { ...play, picks: [...play.picks, value], scores: [...play.scores, placementScore(placementError(value, target.index))] };
    save(nextPlay, false);
    setShowing(step);
    const finished = nextPlay.picks.length >= nextPlay.keys.length;
    if (finished && !archive) {
      const errors = nextPlay.picks.flatMap((pick, position) => { const model = byKey.get(nextPlay.keys[position]); return model ? [placementError(pick, model.index)] : []; });
      const record = recordPlaceDay(readJson('stats:place', emptyPlaceStats(), isPlaceStats), day, errors, totalScore(nextPlay.scores));
      writeStore('stats:place', JSON.stringify(record), false);
      setStats(record);
    }
    // The squares turn once the number has landed.
    window.setTimeout(announceStore, prefersReducedMotion() ? 0 : REVEAL_MS);
  };

  const finishedNow = useRef(false);
  /** True when the fifth release was placed on this visit, so the total counts up. */
  const [finishedHere, setFinishedHere] = useState(false);
  const moveOn = () => {
    finishedNow.current = (showing ?? -1) + 1 >= play.keys.length;
    if (finishedNow.current) setFinishedHere(true);
    setShowing(null);
    setMoved(true);
    showRound(root.current);
  };
  useEffect(() => {
    if (!done || !finishedNow.current) return;
    finishedNow.current = false;
    total.current?.focus({ preventScroll: true });
    feel(totalMoment(totalScore(play.scores), PLACE_MAX * play.keys.length), total.current);
  }, [done, play]);

  const another = () => {
    const target = practiceTarget(pool, Math.floor(Math.random() * 0x7fffffff), [...play.keys, ...recent.current]);
    if (!target) return;
    recent.current = [...recent.current, target.key].slice(-20);
    setPractice({ number: (practice?.number ?? 0) + 1, target, pick: null, hinted: false });
    setMoved(true);
    showRound(root.current);
  };

  if (!play.keys.length) return <p className="play-empty">No placement round: too few models have a recorded release date.</p>;

  if (practice) {
    return <div ref={root} className="play-anchor">
      <PlaceRound key={`practice-${practice.number}`} data={data} target={practice.target} title={`Practice release ${practice.number}`}
        aside={<button type="button" className="play-text-button" onClick={() => setPractice(null)}>Back to the daily</button>}
        locked={practice.pick} hinted={practice.hinted} fresh={practice.pick !== null} takeFocus={moved}
        onLock={(value) => setPractice({ ...practice, pick: value })} onHint={() => setPractice({ ...practice, hinted: true })}
        onward={{ label: 'Next round', go: another }} />
    </div>;
  }

  if (!done) {
    const target = byKey.get(play.keys[index])!;
    return <div ref={root} className="play-anchor">
      <PlaceRound key={`${day}-${index}`} data={data} target={target} title={`${archive ? 'Archive release' : 'Release'} ${index + 1} of ${play.keys.length}`}
        progress={{ marks: placeStatus({ ...play, scores: showing === null ? play.scores : play.scores.slice(0, showing + 1) }).marks, current: index }}
        locked={showing === null ? null : play.picks[showing]} hinted={play.hinted.includes(index) || (newcomer && !archive && index === 0)} fresh={showing !== null} takeFocus={moved}
        onLock={lock} onHint={() => save({ ...play, hinted: [...play.hinted, index] }, true)}
        onward={{ label: index + 1 >= play.keys.length ? 'See your total' : 'Next release', go: moveOn }} />
    </div>;
  }

  const status = placeStatus(play);
  // A release that has left the data since keeps its score but has nothing to draw.
  const rows = play.keys.map((key, position) => ({ model: byKey.get(key), position })).filter((row): row is { model: GameCandidate; position: number } => Boolean(row.model));
  const selected = rows.find((row) => row.position === chosen) ?? rows[0];
  return <div ref={root} className="play-anchor">
    <div className="play-game is-place is-total">
      <div className="play-stage">
        {selected ? <PlaceChart data={data} target={selected.model} locked={play.picks[selected.position]}
          others={rows.filter((row) => row !== selected).map((row) => ({ target: row.model, pick: play.picks[row.position] }))} /> : null}
        <p className="play-chart-note">Hollow dots are your picks. Copper dots are where they landed.</p>
      </div>
      <div className="play-side">
        <div className="play-round-head">
          <h2 className="play-game-name" data-game="place">{archive ? 'Archive releases' : `Releases #${puzzleNumber(day)}`}</h2>
          <Blocks marks={status.marks} size="lg" />
        </div>
        <section className="play-brief">
          <h3 ref={total} tabIndex={-1} className="play-total"><Total score={totalScore(play.scores)} fresh={finishedHere} /> <small>of {formatScore(PLACE_MAX * play.keys.length)}</small></h3>
          {end ? <p className="play-set-line">{end.line}</p> : null}
        </section>
        <ResultActions result={archive ? null : dailyResultText('place', day, status, url)} picture={archive ? null : dailyPicture('place', day, status, play.scores.map((score) => score / PLACE_MAX))} next={next} end={end}>
          <button type="button" className={`eco-btn ${next || end?.share ? 'eco-btn-secondary' : 'eco-btn-primary'}`} onClick={another}>Practice</button>
        </ResultActions>
        <ol className="play-rounds" aria-label="Your five releases">
          {rows.map(({ model, position }) => <li key={model.key}>
            <button type="button" aria-pressed={position === selected?.position} onClick={() => setChosen(position)}>
              <Blocks marks={[status.marks[position]]} />
              <span className="play-lab-name" style={labStyle(model.family, model.provider)}>{model.family}</span>
              <small>you {formatIndex(play.picks[position])}, was {formatIndex(model.index)}</small>
              <b>{formatScore(play.scores[position])}</b>
            </button>
          </li>)}
        </ol>
        {selected ? <FactLine data={data} model={selected.model} /> : null}
        {!archive && stats && stats.played ? <dl className="play-stats-inline">
          <div><dt>Releases placed</dt><dd>{stats.played}</dd></div>
          <div><dt>Average miss</dt><dd>{(stats.totalError / stats.played).toFixed(1)}</dd></div>
          {stats.bestTotal ? <div><dt>Best day</dt><dd>{formatScore(stats.bestTotal)}</dd></div> : null}
        </dl> : null}
      </div>
    </div>
  </div>;
}
